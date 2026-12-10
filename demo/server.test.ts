import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { createDemoServer } from "./server.js";

test("when local mode is enabled then the intake and editor routes use the fixture", async (t): Promise<void> => {
  const directory = await mkdtemp(join(tmpdir(), "services-demo-test-"));
  const oldMode = process.env.DEMO_MODE;
  const oldDirectory = process.env.DEMO_LOCAL_DIR;
  const oldKey = process.env.OPENAI_API_KEY;
  const oldPrompts = process.env.DEMO_GENERATION_PROMPTS;
  process.env.DEMO_GENERATION_PROMPTS = gzipSync(
    JSON.stringify({
      contractVersion: 1,
      prompts: {
        prepare: "Prepare the test input",
        create: "Create the test page",
        fullPageUpdate: "Update the test page",
        plan: "Plan a test edit",
        section: "Edit a test section",
      },
      context: {
        createLists: "",
        fullPageUpdateLists: "",
        createRecommendations: "",
        fullPageUpdateRecommendations: "",
      },
    })
  ).toString("base64");
  process.env.DEMO_MODE = "local";
  process.env.DEMO_LOCAL_DIR = directory;
  delete process.env.OPENAI_API_KEY;
  const server = createDemoServer().listen(0, "127.0.0.1");
  t.after(async (): Promise<void> => {
    await new Promise<void>((done): void => {
      server.close((): void => done());
    });
    await rm(directory, { recursive: true, force: true });
    for (const [key, value] of [
      ["DEMO_MODE", oldMode],
      ["DEMO_LOCAL_DIR", oldDirectory],
      ["OPENAI_API_KEY", oldKey],
      ["DEMO_GENERATION_PROMPTS", oldPrompts],
    ] as const) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const intake = await fetch(`${origin}/api/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: "https://www.chipotle.com",
      brandName: "Chipotle",
    }),
  });
  assert.equal(intake.status, 202);
  const job = (await intake.json()) as { id: string; status: string };
  assert.equal(job.status, "ready");
  const jobUrl = `${origin}/api/jobs/${job.id}`;
  assert.deepEqual(await (await fetch(jobUrl)).json(), job);

  const manifest = (await (
    await fetch(`${jobUrl}/editor/manifest`)
  ).json()) as {
    layouts: string[];
    layoutDefaults: Record<
      string,
      { defaultLayoutData: { root: { props: Record<string, unknown> } } }
    >;
  };
  assert.deepEqual(manifest.layouts, [job.id]);
  assert.equal(
    manifest.layoutDefaults[job.id].defaultLayoutData.root.props
      .brandLayoutRunId,
    "cidev-chipotle-fixture"
  );
  const document = await fetch(
    `${jobUrl}/editor/document?layoutId=${job.id}&entityId=demo-location&locale=en`
  );
  assert.equal(document.status, 200);
  const result = (await document.json()) as {
    document: { name: string; __: { theme: string } };
  };
  assert.equal(result.document.name, "Chipotle");
  assert.ok(JSON.parse(result.document.__.theme).colorPrimary);
  assert.equal(
    (
      await fetch(
        `${jobUrl}/editor/document?layoutId=${job.id}&entityId=another&locale=en`
      )
    ).status,
    404
  );
  assert.equal(
    (await fetch(`${jobUrl}/editor/generate/context?layoutId=${job.id}`))
      .status,
    503
  );
  process.env.OPENAI_API_KEY = "test-key";
  const context = (await (
    await fetch(`${jobUrl}/editor/generate/context?layoutId=${job.id}`)
  ).json()) as { model: string; prompts: { contractVersion: number } };
  assert.equal(context.prompts.contractVersion, 1);
  const badGeneration = await fetch(`${jobUrl}/editor/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ instructions: "Incomplete editor request" }),
  });
  assert.equal(badGeneration.status, 400);
  const fetchFromServer = globalThis.fetch;
  const mockOpenAI = t.mock.method(
    globalThis,
    "fetch",
    (url: string, options: RequestInit): Promise<Response> => {
      if (url !== "https://api.openai.com/v1/responses") {
        return fetchFromServer(url, options);
      }
      assert.equal(
        new Headers(options.headers).get("authorization"),
        "Bearer test-key"
      );
      assert.equal(JSON.parse(String(options.body)).store, false);
      return Promise.resolve(
        new Response("event: response.completed\ndata: {}\n\n", {
          headers: { "content-type": "text/event-stream" },
        })
      );
    }
  );
  const generation = await fetchFromServer(`${jobUrl}/editor/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: context.model,
      stream: true,
      max_output_tokens: 100,
      instructions: "Generate a page",
      input: [{ role: "user", content: "Create an intent page" }],
      text: {
        format: {
          type: "json_schema",
          name: "puck_full_page_update",
          strict: true,
          schema: {},
        },
      },
    }),
  });
  assert.equal(generation.status, 200);
  assert.equal(
    await generation.text(),
    "event: response.completed\ndata: {}\n\n"
  );
  assert.equal(mockOpenAI.mock.callCount(), 1);

  const diagnostic = await fetch(`${jobUrl}/editor/generate/diagnostics`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  assert.equal(diagnostic.status, 204);

  const denied = await fetch(`${origin}/api/jobs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "sec-fetch-site": "cross-site",
      origin: "https://example.com",
    },
    body: "{}",
  });
  assert.equal(denied.status, 403);
  const invalid = await fetch(`${origin}/api/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "http://127.0.0.1", brandName: "Invalid" }),
  });
  assert.equal(invalid.status, 400);
});

test("when hosted requests have no signed identity then only the health route is public", async (t): Promise<void> => {
  const oldMode = process.env.DEMO_MODE;
  delete process.env.DEMO_MODE;
  const server = createDemoServer().listen(0, "127.0.0.1");
  t.after(async (): Promise<void> => {
    await new Promise<void>((done): void => {
      server.close((): void => done());
    });
    if (oldMode !== undefined) {
      process.env.DEMO_MODE = oldMode;
    }
  });
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.equal((await fetch(`${origin}/healthz`)).status, 200);
  assert.equal((await fetch(origin)).status, 401);
  assert.equal(
    (
      await fetch(
        `${origin}/api/jobs/00000000-0000-4000-8000-000000000001/editor/manifest`,
        {
          headers: {
            "x-goog-authenticated-user-email":
              "accounts.google.com:tester@yext.com",
          },
        }
      )
    ).status,
    401
  );
});

test("when hosted requests have an IAP signature then the app checks the signature and audience", async (t): Promise<void> => {
  const mode = process.env.DEMO_MODE;
  const initialAudience = process.env.DEMO_IAP_AUDIENCE;
  const audience = "/projects/123/global/backendServices/456";
  delete process.env.DEMO_MODE;
  process.env.DEMO_IAP_AUDIENCE = audience;
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const originalFetch = globalThis.fetch;
  t.mock.method(
    globalThis,
    "fetch",
    (url: string, options: RequestInit): Promise<Response> => {
      if (url === "https://www.gstatic.com/iap/verify/public_key-jwk") {
        return Promise.resolve(
          Response.json({
            keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test" }],
          })
        );
      }
      return originalFetch(url, options);
    }
  );
  const server = createDemoServer().listen(0, "127.0.0.1");
  t.after(async (): Promise<void> => {
    await new Promise<void>((done): void => {
      server.close((): void => done());
    });
    for (const [name, value] of [
      ["DEMO_MODE", mode],
      ["DEMO_IAP_AUDIENCE", initialAudience],
    ] as const) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  });
  await once(server, "listening");
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/jobs/00000000-0000-4000-8000-000000000002`;
  const now = Math.floor(Date.now() / 1000);
  for (const [aud, invalidSignature, expectedStatus] of [
    [audience, false, 404],
    [audience, true, 401],
    ["/projects/123/global/backendServices/789", false, 401],
  ] as const) {
    const header = Buffer.from(
      JSON.stringify({ alg: "ES256", kid: "test" })
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        aud,
        iss: "https://cloud.google.com/iap",
        iat: now,
        exp: now + 600,
        email: "tester@yext.com",
        sub: "accounts.google.com:123",
      })
    ).toString("base64url");
    const message = `${header}.${payload}`;
    const signature = sign("sha256", Buffer.from(message), {
      key: privateKey,
      dsaEncoding: "ieee-p1363",
    });
    if (invalidSignature) {
      signature[0] ^= 1;
    }
    const response = await originalFetch(url, {
      headers: {
        "x-goog-iap-jwt-assertion": `${message}.${signature.toString("base64url")}`,
      },
    });
    assert.equal(response.status, expectedStatus);
  }
});
