import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCloud, type CloudStage } from "./cloud.js";

type Job = {
  id: string;
  status: "queued" | "capturing" | "generating" | "ready" | "failed";
  url: string;
  brandName: string;
  error?: string;
};
export type DemoArtifact = {
  layout: unknown;
  metadata: unknown;
  theme: unknown;
};
type JobInput = { url: string; brandName: string };
type Jobs = {
  create(owner: string, input: JobInput): Promise<Job>;
  get(owner: string, id: string): Promise<Job | null>;
  result(owner: string, id: string): Promise<DemoArtifact | null>;
};
type Launch = { requestedAt: number; operation?: string };
type State = Job & { createdAt: number; capture?: Launch; generate?: Launch };
type StoredState = { value: State; generation: string };
type ActiveJob = { id: string; createdAt: number };

const jobIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const jobLifetime = 45 * 60_000;

export class DemoJobError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

function ownerKey(owner: string): string {
  return createHash("sha256").update(owner).digest("hex");
}

/** Checks the form fields and normalizes the source URL for capture. */
function normalize(input: JobInput): JobInput {
  if (typeof input.url !== "string" || input.url.trim().length > 2048) {
    throw new DemoJobError(
      400,
      "Enter a public website URL with at most 2,048 characters."
    );
  }
  let source: URL;
  try {
    source = new URL(input.url.trim());
  } catch {
    throw new DemoJobError(
      400,
      "Enter a website URL that starts with https:// or http://."
    );
  }
  const host = source.hostname;
  if (
    (source.protocol !== "https:" && source.protocol !== "http:") ||
    source.username ||
    source.password ||
    source.port ||
    !host.includes(".") ||
    host.endsWith(".") ||
    isIP(host) ||
    /\.(?:internal|local|localhost|test|invalid|example)$/.test(host)
  ) {
    throw new DemoJobError(
      400,
      "Enter a public website URL without credentials or a custom port."
    );
  }
  source.hash = "";
  if (source.href.length > 2048) {
    throw new DemoJobError(
      400,
      "Enter a public website URL with at most 2,048 characters."
    );
  }
  if (
    typeof input.brandName !== "string" ||
    !input.brandName.trim() ||
    input.brandName.trim().length > 80
  ) {
    throw new DemoJobError(400, "Enter a brand name with 1 to 80 characters.");
  }
  return { url: source.href, brandName: input.brandName.trim() };
}

function publicJob({ id, status, brandName, url, error }: Job): Job {
  return { id, status, brandName, url, ...(error && { error }) };
}

/** Stores fixture jobs on disk for an explicit local run of the demo. */
function createLocalJobs(directory: string, fixture?: DemoArtifact): Jobs {
  async function read(
    owner: string,
    id: string
  ): Promise<{ job: Job; result: DemoArtifact } | null> {
    if (!jobIdPattern.test(id)) {
      return null;
    }
    try {
      return JSON.parse(
        await readFile(join(directory, ownerKey(owner), `${id}.json`), "utf8")
      ) as {
        job: Job;
        result: DemoArtifact;
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  return {
    async create(owner: string, input: JobInput): Promise<Job> {
      const fields = normalize(input);
      if (!fixture) {
        throw new DemoJobError(503, "The local demo fixture is unavailable.");
      }
      const job: Job = { id: randomUUID(), status: "ready", ...fields };
      const ownerDirectory = join(directory, ownerKey(owner));
      await mkdir(ownerDirectory, { recursive: true, mode: 0o700 });
      await writeFile(
        join(ownerDirectory, `${job.id}.json`),
        JSON.stringify({ job, result: fixture }),
        {
          flag: "wx",
          mode: 0o600,
        }
      );
      return job;
    },
    async get(owner: string, id: string): Promise<Job | null> {
      return (await read(owner, id))?.job ?? null;
    },
    async result(owner: string, id: string): Promise<DemoArtifact | null> {
      return (await read(owner, id))?.result ?? null;
    },
  };
}

/**
 * Coordinates the cloud workers with private job records.
 * 1. Reserve one active job for the signed-in user.
 * 2. Save each launch request before calling Cloud Run.
 * 3. Reconcile the Cloud Run operations and their output on later reads.
 */
function createCloudJobs(
  cloud: ReturnType<typeof createCloud>,
  captureEnabled: boolean
): Jobs {
  async function save(
    prefix: string,
    previous: StoredState,
    value: State
  ): Promise<StoredState> {
    const key = `${prefix}/state.json`;
    await cloud.write(key, value, previous.generation);
    const refreshed = await cloud.read<State>(key);
    if (!refreshed) {
      throw new Error("The demo job record is unavailable.");
    }
    return refreshed;
  }

  /** A storage precondition permits only one request to launch a stage. */
  async function launch(
    prefix: string,
    current: StoredState,
    stage: CloudStage
  ): Promise<StoredState> {
    const state = current.value;
    if (state[stage]) {
      return current;
    }
    const key = `${prefix}/state.json`;
    const request = { requestedAt: Date.now() };
    if (
      await cloud.write(key, { ...state, [stage]: request }, current.generation)
    ) {
      const brandSlug =
        state.brandName
          .normalize("NFKD")
          .replace(/\p{M}/gu, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 48)
          .replace(/^-+|-+$/g, "") || `brand-${state.id.slice(0, 8)}`;
      const env: Record<string, string> = {
        JOB_ID: state.id,
        SOURCE_URL: state.url,
        BRAND_SLUG: brandSlug,
        BRAND_NAME: state.brandName,
        OUTPUT_URL: await cloud.sign(
          `${prefix}/${stage === "capture" ? "evidence" : "result"}.json`,
          "PUT"
        ),
      };
      if (stage === "generate") {
        env.INPUT_URL = await cloud.sign(`${prefix}/evidence.json`, "GET");
      }
      const operation = await cloud.run(stage, env);
      const claimed = await cloud.read<State>(key);
      if (!claimed) {
        throw new Error("The demo job record is unavailable.");
      }
      return save(prefix, claimed, {
        ...claimed.value,
        [stage]: { ...request, operation },
        status: stage === "capture" ? "capturing" : claimed.value.status,
      });
    }
    const refreshed = await cloud.read<State>(key);
    if (!refreshed) {
      throw new Error("The demo job record is unavailable.");
    }
    return refreshed;
  }

  /** Checks a worker and reads its output status even if Cloud Run lost the operation. */
  async function stageStatus(
    prefix: string,
    stage: CloudStage,
    launch: Launch | undefined
  ): Promise<"running" | "succeeded" | "failed"> {
    if (!launch) {
      return "running";
    }
    const status = launch.operation
      ? await cloud.operation(launch.operation)
      : undefined;
    if (status === "running") {
      return status;
    }
    if (
      await cloud.exists(
        `${prefix}/${stage === "capture" ? "evidence" : "result"}.json`
      )
    ) {
      return "succeeded";
    }
    if (
      status ||
      Date.now() - launch.requestedAt >
        (stage === "capture" ? 12 * 60_000 : jobLifetime)
    ) {
      return "failed";
    }
    return "running";
  }

  /** Restarts a launch that never started and updates the displayed job state. */
  async function reconcile(
    prefix: string,
    current: StoredState
  ): Promise<State> {
    let state = current.value;
    if (state.status === "ready" || state.status === "failed") {
      return state;
    }
    const expired = Date.now() - state.createdAt > jobLifetime;
    if (!state.capture && !expired && captureEnabled) {
      current = await launch(prefix, current, "capture");
      state = current.value;
    }
    const capture = await stageStatus(prefix, "capture", state.capture);
    if (
      !state.generate &&
      !expired &&
      captureEnabled &&
      capture !== "failed" &&
      (state.capture?.operation || capture === "succeeded")
    ) {
      current = await launch(prefix, current, "generate");
      state = current.value;
    }
    const generation =
      capture === "failed"
        ? undefined
        : await stageStatus(prefix, "generate", state.generate);
    let status: Job["status"] = state.status;
    let error: string | undefined;
    if (capture === "failed") {
      status = "failed";
      error =
        "The demo could not capture this website. Check the URL and try again.";
    } else if (generation === "failed") {
      status = "failed";
      error = "The demo could not generate the layout. Try again.";
    } else if (generation === "succeeded") {
      status = "ready";
    } else if (expired) {
      status = "failed";
      error = "The demo job timed out. Try again.";
    } else if (capture === "succeeded") {
      status = "generating";
    } else if (state.capture) {
      status = "capturing";
    }
    return status === state.status
      ? state
      : (await save(prefix, current, { ...state, status, error })).value;
  }

  return {
    async create(owner: string, input: JobInput): Promise<Job> {
      const fields = normalize(input);
      if (!captureEnabled) {
        throw new DemoJobError(503, "Website capture is unavailable.");
      }
      const ownerPrefix = `jobs/${ownerKey(owner)}`;
      const activeKey = `${ownerPrefix}/active.json`;
      const id = randomUUID();
      const prefix = `${ownerPrefix}/${id}`;
      const createdAt = Date.now();
      const active = await cloud.read<ActiveJob>(activeKey);
      if (active) {
        const activePrefix = `${ownerPrefix}/${active.value.id}`;
        const current = await cloud.read<State>(`${activePrefix}/state.json`);
        if (current) {
          const state = await reconcile(activePrefix, current);
          if (state.status !== "ready" && state.status !== "failed") {
            throw new DemoJobError(429, "You already have a job in progress.");
          }
        } else if (createdAt - active.value.createdAt < 60_000) {
          throw new DemoJobError(429, "You already have a job in progress.");
        }
      }
      if (
        !(await cloud.write(
          activeKey,
          { id, createdAt },
          active?.generation ?? "0"
        ))
      ) {
        throw new DemoJobError(429, "You already have a job in progress.");
      }

      const stateKey = `${prefix}/state.json`;
      const queued: State = { id, status: "queued", ...fields, createdAt };
      if (!(await cloud.write(stateKey, queued, "0"))) {
        throw new Error("Could not create the demo job record.");
      }
      const stored = await cloud.read<State>(stateKey);
      if (!stored) {
        throw new Error("The demo job record is unavailable.");
      }
      try {
        const capture = await launch(prefix, stored, "capture");
        return publicJob((await launch(prefix, capture, "generate")).value);
      } catch (error) {
        console.error("Demo job launch failed", { id, error });
        const current = await cloud.read<State>(stateKey);
        if (!current) {
          throw new DemoJobError(
            503,
            "Could not start the demo job. Try again."
          );
        }
        return publicJob(
          (
            await save(prefix, current, {
              ...current.value,
              status: "failed",
              error: "Could not start the demo job. Try again.",
            })
          ).value
        );
      }
    },

    async get(owner: string, id: string): Promise<Job | null> {
      if (!jobIdPattern.test(id)) {
        return null;
      }
      const prefix = `jobs/${ownerKey(owner)}/${id}`;
      const current = await cloud.read<State>(`${prefix}/state.json`);
      return current ? publicJob(await reconcile(prefix, current)) : null;
    },

    async result(owner: string, id: string): Promise<DemoArtifact | null> {
      if (!jobIdPattern.test(id)) {
        return null;
      }
      const prefix = `jobs/${ownerKey(owner)}/${id}`;
      const current = await cloud.read<State>(`${prefix}/state.json`);
      return current?.value.status === "ready"
        ? ((
            await cloud.read<DemoArtifact>(
              `${prefix}/result.json`,
              10 * 1024 * 1024
            )
          )?.value ?? null)
        : null;
    },
  };
}

/** Selects the file store only for explicit local use. Missing cloud settings disable capture. */
export function createJobs({ fixture }: { fixture?: DemoArtifact } = {}): Jobs {
  if (process.env.DEMO_MODE === "local") {
    return createLocalJobs(
      process.env.DEMO_LOCAL_DIR || join(tmpdir(), "services-layout-demo"),
      fixture
    );
  }
  const bucket = process.env.DEMO_STORAGE_BUCKET;
  const captureJob = process.env.DEMO_CAPTURE_JOB;
  const generateJob = process.env.DEMO_GENERATE_JOB;
  const signerEmail = process.env.DEMO_SIGNER_EMAIL;
  if (!bucket || !captureJob || !generateJob || !signerEmail) {
    return {
      async create(_owner: string, input: JobInput): Promise<Job> {
        normalize(input);
        throw new DemoJobError(503, "Website capture is unavailable.");
      },
      async get(): Promise<null> {
        return null;
      },
      async result(): Promise<null> {
        return null;
      },
    };
  }
  return createCloudJobs(
    createCloud({
      bucket,
      captureJob,
      generateJob,
      signerEmail,
      containerName: process.env.DEMO_JOB_CONTAINER_NAME,
    }),
    process.env.DEMO_CAPTURE_ISOLATED === "1"
  );
}
