import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import entitySchema from "./entity-schema.json";
import { DemoJobError, type DemoArtifact } from "./jobs.js";

export const entityId = "demo-location";

const generationSettings = {
  attemptTimeoutMs: 300_000,
  maxOutputTokens: {
    page: 16_000,
    prepare: 2_048,
    plan: 8_192,
    section: 16_000,
  },
};
const tokenLimits = {
  puck_full_page_update: generationSettings.maxOutputTokens.page,
  puck_generation: generationSettings.maxOutputTokens.page,
  puck_generation_preparation: generationSettings.maxOutputTokens.prepare,
  puck_edit_plan: generationSettings.maxOutputTokens.plan,
  puck_section_edit: generationSettings.maxOutputTokens.section,
};

const promptBundle = z.strictObject({
  contractVersion: z.literal(1),
  prompts: z.strictObject({
    prepare: z.string().min(1),
    create: z.string().min(1),
    fullPageUpdate: z.string().min(1),
    plan: z.string().min(1),
    section: z.string().min(1),
  }),
  context: z.strictObject({
    createLists: z.string(),
    fullPageUpdateLists: z.string(),
    createRecommendations: z.string(),
    fullPageUpdateRecommendations: z.string(),
  }),
});

const generationRequest = z.strictObject({
  model: z.string(),
  stream: z.literal(true),
  max_output_tokens: z.int().positive(),
  instructions: z.string().min(1),
  input: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .min(1)
    .max(40),
  text: z.strictObject({
    format: z.strictObject({
      type: z.literal("json_schema"),
      name: z.enum(Object.keys(tokenLimits) as (keyof typeof tokenLimits)[]),
      strict: z.literal(true),
      schema: z.record(z.string(), z.unknown()),
    }),
  }),
});

const displayNames: Record<keyof typeof entitySchema.fields, string> = {
  id: "Entity ID",
  name: "Name",
  slug: "Slug",
  address: "Address",
  description: "Description",
  hours: "Hours",
  mainPhone: "Main phone",
  services: "Services",
  yextDisplayCoordinate: "Display coordinate",
};

export function editorManifest(
  layoutId: string,
  brandName: string,
  result: DemoArtifact
): object {
  return {
    layouts: [layoutId],
    pageSetTypeByLayout: { [layoutId]: "ENTITY" },
    dataSourceByLayout: { [layoutId]: "fixture" },
    entitiesByLayout: {
      [layoutId]: [{ entityId, displayName: brandName, locales: ["en"] }],
    },
    layoutDefaults: {
      [layoutId]: { entityId, locale: "en", defaultLayoutData: result.layout },
    },
    defaults: { layoutId, entityId, locale: "en" },
    diagnostics: [],
    streamConfigPath: "",
    localDataPath: "",
  };
}

export function editorDocument(
  brandName: string,
  result: DemoArtifact
): object {
  const days = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];
  return {
    document: {
      id: entityId,
      uid: entityId,
      name: brandName,
      slug: entityId,
      description: `Example location for ${brandName}. The address and hours are for demonstration.`,
      address: {
        line1: "100 Example Avenue",
        city: "New York",
        region: "NY",
        postalCode: "10001",
        countryCode: "US",
      },
      hours: Object.fromEntries(
        days.map((day) => [
          day,
          {
            isClosed: false,
            openIntervals: [{ start: "09:00", end: "17:00" }],
          },
        ])
      ),
      mainPhone: "+1-202-555-0113",
      services: [],
      yextDisplayCoordinate: { latitude: 40.75, longitude: -73.99 },
      meta: { locale: "en", entityType: { id: "location" } },
      __: { theme: JSON.stringify(result.theme) },
    },
    entityFields: {
      fields: Object.entries(entitySchema.fields).map(([name, type]) => ({
        name,
        displayName: displayNames[name as keyof typeof displayNames],
        definition: {
          name,
          isList: type.endsWith("[]"),
          typeRegistryId: type.replace(/\[\]$/, ""),
          type: {},
        },
      })),
      displayNames,
    },
    diagnostics: [],
  };
}

/**
 * Sets the editor generation limits and streams Responses API output to the signed-in owner.
 * 1. Validate the request against the editor transport contract.
 * 2. Apply request and concurrency limits.
 * 3. Send the request with the runtime secret and stop it when the browser disconnects.
 */
export function createEditorGeneration(): {
  context: () => object;
  generate: (
    owner: string,
    body: unknown,
    response: ServerResponse<IncomingMessage>
  ) => Promise<void>;
} {
  const model = process.env.OPENAI_EDITOR_MODEL || "gpt-6-luna";
  const requests = new Map<string, number>();
  let windowStart = Date.now();
  let total = 0;
  let active = 0;

  let prompts: z.infer<typeof promptBundle> | undefined;
  const encodedPrompts = process.env.DEMO_GENERATION_PROMPTS;
  if (encodedPrompts) {
    try {
      prompts = promptBundle.parse(
        JSON.parse(
          gunzipSync(Buffer.from(encodedPrompts, "base64"), {
            maxOutputLength: 128 * 1024,
          }).toString("utf8")
        )
      );
    } catch {
      console.error("The demo generation prompt bundle is invalid.");
    }
  }

  return {
    context(): object {
      if (!process.env.OPENAI_API_KEY || !prompts) {
        throw new DemoJobError(503, "Intent generation is unavailable.");
      }
      return {
        model,
        generationSettings,
        locales: ["en"],
        prompts,
      };
    },

    async generate(owner, body, response): Promise<void> {
      const key = process.env.OPENAI_API_KEY;
      if (!key || !prompts) {
        throw new DemoJobError(503, "Intent generation is unavailable.");
      }
      const result = generationRequest.safeParse(body);
      if (
        !result.success ||
        result.data.model !== model ||
        result.data.max_output_tokens >
          tokenLimits[result.data.text.format.name]
      ) {
        throw new DemoJobError(
          400,
          "The intent generation request is invalid."
        );
      }
      if (Date.now() - windowStart >= 60 * 60_000) {
        requests.clear();
        total = 0;
        windowStart = Date.now();
      }
      const count = requests.get(owner) ?? 0;
      if (count >= 24 || total >= 120 || active >= 4) {
        throw new DemoJobError(
          429,
          "The intent generation limit was reached. Try again later."
        );
      }
      requests.set(owner, count + 1);
      total++;
      active++;
      const abort = new AbortController();
      const close = (): void => abort.abort();
      response.once("close", close);
      try {
        const upstream = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            authorization: `Bearer ${key}`,
            "content-type": "application/json",
            accept: "text/event-stream",
          },
          body: JSON.stringify({ ...result.data, store: false }),
          signal: AbortSignal.any([
            abort.signal,
            AbortSignal.timeout(generationSettings.attemptTimeoutMs),
          ]),
          redirect: "error",
        });
        if (
          !upstream.ok ||
          !upstream.body ||
          !upstream.headers.get("content-type")?.startsWith("text/event-stream")
        ) {
          await upstream.body?.cancel();
          console.error("OpenAI editor request failed", {
            status: upstream.status,
          });
          throw new DemoJobError(
            upstream.status === 429 ? 429 : 502,
            "OpenAI could not complete the intent request."
          );
        }
        response.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-store",
          "x-accel-buffering": "no",
        });
        await pipeline(
          Readable.fromWeb(
            upstream.body as unknown as NodeReadableStream<Uint8Array>
          ),
          response
        );
      } finally {
        active--;
        response.off("close", close);
      }
    },
  };
}
