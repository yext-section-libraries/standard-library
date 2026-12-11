import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { extname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createDemoIdentity } from "./auth.js";
import {
  createEditorGeneration,
  editorDocument,
  editorManifest,
  entityId,
} from "./editor.js";
import { fixture, fixtureBrand, fixtureId, fixtureUrl } from "./fixture.js";
import { createJobs, DemoJobError } from "./jobs.js";

const dist = fileURLToPath(new URL("./dist/", import.meta.url));
const jobRoute =
  /^\/api\/jobs\/([0-9a-f-]{36})(?:\/editor\/(manifest|document|generate(?:\/(?:context|error|diagnostics))?))?$/;
const pageRoute = /^\/jobs\/[0-9a-f-]{36}(?:\/editor)?$/;
const assetRoute = /^\/assets\/[A-Za-z0-9_.-]+$/;
const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
};
const jobRequest = z.strictObject({ url: z.string(), brandName: z.string() });

function json(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(value));
}

/** Reads one JSON body up to the route limit. */
function readJson(
  request: IncomingMessage,
  maxBytes: number
): Promise<unknown> {
  if (
    !request.headers["content-type"]?.match(/^application\/json(?:\s*;|$)/i)
  ) {
    return Promise.reject(new DemoJobError(415, "Send a JSON request."));
  }
  return new Promise((accept, reject): void => {
    let length = 0;
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer): void => {
      length += chunk.length;
      if (length <= maxBytes) {
        chunks.push(chunk);
      } else {
        chunks.length = 0;
        reject(new DemoJobError(413, "The request is too large."));
      }
    });
    request.on("end", (): void => {
      if (length <= maxBytes) {
        try {
          accept(JSON.parse(Buffer.concat(chunks, length).toString("utf8")));
        } catch {
          reject(new DemoJobError(400, "Send a valid JSON request."));
        }
      }
    });
    request.on("error", reject);
  });
}

async function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  path: string
): Promise<void> {
  const file = await stat(path);
  response.writeHead(200, {
    "content-type": contentTypes[extname(path)] || "application/octet-stream",
    "content-length": file.size,
  });
  if (request.method === "HEAD") {
    response.end();
  } else {
    await pipeline(createReadStream(path), response);
  }
}

/**
 * Serves the hosted demo.
 * 1. Check the signed user identity before any app or job request.
 * 2. Route job requests through the owner's job store.
 * 3. Serve the editor contract for completed jobs and the built web app.
 */
export function createDemoServer(): Server {
  const identity = createDemoIdentity();
  const jobs = createJobs({ fixture });
  const generation = createEditorGeneration();
  const showFixture = process.env.DEMO_ENABLE_FIXTURE === "1";
  const local = process.env.DEMO_MODE === "local";
  const origin = process.env.DEMO_PUBLIC_ORIGIN;
  const fixtureJob = {
    id: fixtureId,
    brandName: fixtureBrand,
    url: fixtureUrl,
    status: "ready",
  };

  async function handle(
    request: IncomingMessage,
    response: ServerResponse
  ): Promise<void> {
    response.setHeader("cache-control", "private, no-store");
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("x-frame-options", "DENY");
    const url = new URL(request.url || "/", "http://demo.invalid");
    const { pathname } = url;
    if (request.method === "GET" && pathname === "/healthz") {
      json(response, 200, { status: "ok" });
      return;
    }
    const owner = await identity(request);
    if (!owner) {
      throw new DemoJobError(401, "Employee sign-in is required.");
    }
    if (
      request.method === "POST" &&
      request.headers.origin &&
      (request.headers["sec-fetch-site"] === "cross-site" ||
        (origin && request.headers.origin !== origin) ||
        (!local && !origin))
    ) {
      throw new DemoJobError(403, "Open the demo to make this request.");
    }
    if (pathname === "/api/jobs" && request.method === "POST") {
      const body = jobRequest.safeParse(await readJson(request, 8192));
      if (!body.success) {
        throw new DemoJobError(
          400,
          "Enter a public website URL and a brand name."
        );
      }
      json(response, 202, await jobs.create(owner, body.data));
      return;
    }
    const route = jobRoute.exec(pathname);
    if (route) {
      const [, id, editorRoute] = route;
      const isFixture = id === fixtureId && showFixture;
      const job = isFixture ? fixtureJob : await jobs.get(owner, id);
      if (job && !editorRoute && request.method === "GET") {
        json(response, 200, job);
        return;
      }
      if (job?.status === "ready" && editorRoute) {
        if (editorRoute === "generate" && request.method === "POST") {
          await generation.generate(
            owner,
            await readJson(request, 2 * 1024 * 1024),
            response
          );
          return;
        }
        if (
          request.method === "POST" &&
          (editorRoute === "generate/error" ||
            editorRoute === "generate/diagnostics")
        ) {
          await readJson(request, 2 * 1024 * 1024);
          response.writeHead(204).end();
          return;
        }
        if (request.method === "GET") {
          if (
            editorRoute === "generate/context" &&
            url.searchParams.get("layoutId") === id
          ) {
            json(response, 200, generation.context());
            return;
          }
          if (
            editorRoute === "manifest" ||
            (editorRoute === "document" &&
              url.searchParams.get("layoutId") === id &&
              url.searchParams.get("entityId") === entityId &&
              url.searchParams.get("locale") === "en")
          ) {
            const result = isFixture ? fixture : await jobs.result(owner, id);
            if (result) {
              json(
                response,
                200,
                editorRoute === "manifest"
                  ? editorManifest(id, job.brandName, result)
                  : editorDocument(job.brandName, result)
              );
              return;
            }
          }
        }
      }
      throw new DemoJobError(404, "This job or editor page is unavailable.");
    }
    if (request.method === "GET" || request.method === "HEAD") {
      if (pathname === "/" || pageRoute.test(pathname)) {
        await sendFile(request, response, join(dist, "index.html"));
        return;
      }
      if (assetRoute.test(pathname)) {
        await sendFile(request, response, join(dist, pathname));
        return;
      }
    }
    throw new DemoJobError(404, "This page is unavailable.");
  }

  return createServer(
    { requestTimeout: 30_000, headersTimeout: 10_000 },
    (request, response): void => {
      void handle(request, response).catch((error: unknown): void => {
        if (response.headersSent || response.destroyed) {
          response.destroy();
        } else if (error instanceof DemoJobError) {
          json(response, error.status, { error: error.message });
        } else if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          json(response, 404, { error: "This page is unavailable." });
        } else {
          console.error("Demo request failed", {
            code: (error as NodeJS.ErrnoException).code ?? "unknown",
          });
          json(response, 502, {
            error: "The demo could not complete this request. Try again.",
          });
        }
      });
    }
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const local = process.env.DEMO_MODE === "local";
  const host = local ? "127.0.0.1" : "0.0.0.0";
  const port = Number(process.env.PORT || "8080");
  createDemoServer().listen(port, host, (): void =>
    console.log(`Demo listening on ${host}:${port}`)
  );
}
