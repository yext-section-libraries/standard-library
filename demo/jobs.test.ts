import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createJobs, DemoJobError } from "./jobs.js";

function setEnv(
  testContext: TestContext,
  values: Record<string, string | undefined>
): void {
  for (const [key, value] of Object.entries(values)) {
    const oldValue = process.env[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
    testContext.after((): void => {
      if (oldValue === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = oldValue;
      }
    });
  }
}

test("when the same user submits concurrently, both workers start exactly once and the result survives a restart", async (t): Promise<void> => {
  setEnv(t, {
    DEMO_MODE: undefined,
    DEMO_STORAGE_BUCKET: "demo-bucket",
    DEMO_CAPTURE_JOB: "projects/demo/locations/us-east1/jobs/capture",
    DEMO_GENERATE_JOB: "projects/demo/locations/us-east1/jobs/generate",
    DEMO_SIGNER_EMAIL: "web@demo.iam.gserviceaccount.com",
    DEMO_CAPTURE_ISOLATED: "1",
  });

  const objects = new Map<string, { body: string; generation: string }>();
  const runs: Array<{
    path: string;
    output: URL;
    input?: URL;
    status: "running" | "done" | "failed";
  }> = [];
  const signedPayloads: string[] = [];
  let generation = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: URL | RequestInfo, init?: RequestInit): Promise<Response> => {
      const url = new URL(input.toString());
      if (url.hostname === "metadata.google.internal") {
        assert.equal(
          new Headers(init?.headers).get("Metadata-Flavor"),
          "Google"
        );
        return Response.json({ access_token: "test-token", expires_in: 300 });
      }
      assert.equal(
        new Headers(init?.headers).get("Authorization"),
        "Bearer test-token"
      );
      if (url.hostname === "storage.googleapis.com") {
        const previous = objects.get(url.pathname);
        if (init?.method === "PUT") {
          if (
            new Headers(init.headers).get("x-goog-if-generation-match") !==
            (previous?.generation ?? "0")
          ) {
            return new Response(null, { status: 412 });
          }
          objects.set(url.pathname, {
            body: String(init.body),
            generation: String(++generation),
          });
          return new Response();
        }
        if (!previous) {
          return new Response(null, { status: 404 });
        }
        return new Response(init?.method === "HEAD" ? null : previous.body, {
          headers: { "x-goog-generation": previous.generation },
        });
      }
      if (url.hostname === "iamcredentials.googleapis.com") {
        const { payload } = JSON.parse(String(init?.body)) as {
          payload: string;
        };
        signedPayloads.push(Buffer.from(payload, "base64").toString());
        return Response.json({
          signedBlob: Buffer.from("signed").toString("base64"),
        });
      }
      assert.equal(url.hostname, "run.googleapis.com");
      if (init?.method === "POST") {
        const { overrides } = JSON.parse(String(init.body)) as {
          overrides: {
            containerOverrides: [{ env: { name: string; value: string }[] }];
          };
        };
        const env = Object.fromEntries(
          overrides.containerOverrides[0].env.map(
            ({ name, value }): [string, string] => [name, value]
          )
        );
        const path = `projects/demo/locations/us-east1/operations/operation-${runs.length + 1}`;
        runs.push({
          path,
          output: new URL(env.OUTPUT_URL),
          input: env.INPUT_URL ? new URL(env.INPUT_URL) : undefined,
          status: "running",
        });
        assert.equal(env.SOURCE_URL, "https://www.example.com/branch");
        assert.equal(env.BRAND_SLUG, "example-brand");
        return Response.json({ name: path });
      }
      const run = runs.find(
        ({ path }): boolean => url.pathname === `/v2/${path}`
      );
      assert.ok(run);
      return Response.json({
        done: run.status !== "running",
        ...(run.status === "failed" && { error: { code: 1 } }),
      });
    }
  );

  const jobs = createJobs();
  const input = {
    url: "https://www.example.com/branch#details",
    brandName: " Example Brand ",
  };
  const submissions = await Promise.allSettled([
    jobs.create("tester", input),
    jobs.create("tester", input),
  ]);
  const accepted = submissions.find(
    (submission) => submission.status === "fulfilled"
  );
  const rejected = submissions.find(
    (submission) => submission.status === "rejected"
  );
  assert.equal(rejected?.reason.status, 429);
  assert.ok(accepted);
  const { id } = accepted.value;
  assert.equal(accepted.value.status, "capturing");
  assert.equal(runs.length, 2);
  assert.equal(signedPayloads.length, 3);
  assert.ok(
    signedPayloads.every((payload): boolean =>
      payload.startsWith("GOOG4-RSA-SHA256\n")
    )
  );
  assert.ok(runs[0].output.pathname.endsWith(`/${id}/evidence.json`));
  assert.equal(runs[1].input?.pathname, runs[0].output.pathname);
  assert.ok(runs[1].output.pathname.endsWith(`/${id}/result.json`));

  const restarted = createJobs();
  assert.equal(await restarted.result("tester", id), null);
  assert.equal(await restarted.get("another-tester", id), null);
  runs[0].status = "done";
  objects.set(runs[0].output.pathname, {
    body: "{}",
    generation: String(++generation),
  });
  assert.equal((await restarted.get("tester", id))?.status, "generating");

  const artifact = { layout: { content: [] }, metadata: {}, theme: {} };
  runs[1].status = "done";
  objects.set(runs[1].output.pathname, {
    body: JSON.stringify(artifact),
    generation: String(++generation),
  });
  assert.equal((await restarted.get("tester", id))?.status, "ready");
  assert.deepEqual(await restarted.result("tester", id), artifact);
  assert.equal(await restarted.result("another-tester", id), null);
  assert.equal(runs.length, 2);

  const failed = await restarted.create("tester", input);
  runs[2].status = "failed";
  assert.equal((await restarted.get("tester", failed.id))?.status, "failed");
  assert.equal(await restarted.result("tester", failed.id), null);
});

test("when capture isolation is unconfirmed, the service declines the job before calling cloud APIs", async (t): Promise<void> => {
  setEnv(t, {
    DEMO_MODE: undefined,
    DEMO_STORAGE_BUCKET: "demo-bucket",
    DEMO_CAPTURE_JOB: "projects/demo/locations/us-east1/jobs/capture",
    DEMO_GENERATE_JOB: "projects/demo/locations/us-east1/jobs/generate",
    DEMO_SIGNER_EMAIL: "web@demo.iam.gserviceaccount.com",
    DEMO_CAPTURE_ISOLATED: undefined,
  });
  const request = t.mock.method(globalThis, "fetch");
  await assert.rejects(
    createJobs().create("tester", {
      url: "https://www.example.com/",
      brandName: "Example",
    }),
    {
      status: 503,
    }
  );
  assert.equal(request.mock.callCount(), 0);
});

test("when the demo runs locally, it saves a fixture result and rejects invalid inputs", async (t): Promise<void> => {
  const directory = await mkdtemp(join(tmpdir(), "services-demo-test-"));
  t.after(async (): Promise<void> =>
    rm(directory, { recursive: true, force: true })
  );
  setEnv(t, { DEMO_MODE: "local", DEMO_LOCAL_DIR: directory });
  const fixture = { layout: {}, metadata: {}, theme: {} };
  const jobs = createJobs({ fixture });
  for (const url of [
    "file:///private/file",
    "http://127.0.0.1/",
    "http://a.localhost/",
    "https://user:pass@www.example.com/",
    "https://www.example.com:3000/",
  ]) {
    await assert.rejects(
      jobs.create("tester", { url, brandName: "Example" }),
      (error): boolean => error instanceof DemoJobError && error.status === 400
    );
  }
  const job = await jobs.create("tester", {
    url: "https://www.example.com/",
    brandName: "Example",
  });
  assert.equal(job.status, "ready");
  assert.deepEqual(await createJobs().get("tester", job.id), job);
  assert.deepEqual(await createJobs().result("tester", job.id), fixture);
  assert.equal(await createJobs().result("another-tester", job.id), null);
});
