import { lookup } from "node:dns/promises";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { BlockList, isIP } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  captureBrandEvidence,
  generateBrandLibrary,
} from "../scripts/brand-library-generation/cli.ts";
import { defaultModel } from "../scripts/brand-library-generation/gateway.ts";

const maxEvidenceBytes = 32 * 1024 * 1024;
const transferTimeout = 60_000;
const privateAddresses = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  privateAddresses.addSubnet(address, prefix);
}
for (const [address, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  privateAddresses.addSubnet(address, prefix, "ipv6");
}
const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

/** Check the submitted host before the capture processes open it. */
async function validateSource(source: URL): Promise<void> {
  const hostname = source.hostname;
  if (
    !["http:", "https:"].includes(source.protocol) ||
    source.username ||
    source.password ||
    source.port ||
    isIP(hostname) ||
    !hostname.includes(".") ||
    hostname.endsWith(".") ||
    /\.(localhost|local|internal|test|invalid|example)$/i.test(hostname)
  ) {
    throw new Error("Enter a public website URL with a domain name");
  }
  // This check covers only the initial target. The job egress policy also
  // restricts DNS changes, redirects and resources loaded by both browsers.
  const addresses = await lookup(hostname, { all: true });
  if (
    addresses.length === 0 ||
    addresses.some(({ address, family }) =>
      family === 4
        ? privateAddresses.check(address)
        : !globalIpv6.check(address, "ipv6") ||
          privateAddresses.check(address, "ipv6")
    )
  ) {
    throw new Error("The source domain must resolve only to public addresses");
  }
}

function storageUrl(value: string | undefined): URL {
  const url = new URL(value ?? "");
  if (
    url.origin !== "https://storage.googleapis.com" ||
    url.username ||
    url.password
  ) {
    throw new Error("A signed Cloud Storage URL is required");
  }
  return url;
}

/** Upload the JSON artifact without a runtime storage credential. */
async function uploadJson(url: URL, body: string): Promise<void> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(transferTimeout),
  });
  await response.body?.cancel();
  if (!response.ok) {
    throw new Error(
      `Cloud Storage rejected the upload (HTTP ${response.status})`
    );
  }
}

/** Wait for the capture job and copy its evidence into the private job directory. */
async function downloadEvidence(url: URL, path: string): Promise<void> {
  // The coordinator starts both jobs at the same time.
  const deadline = AbortSignal.timeout(8 * 60_000);
  while (!deadline.aborted) {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.any([deadline, AbortSignal.timeout(transferTimeout)]),
    });
    if (response.ok && response.body) {
      const chunks: Uint8Array[] = [];
      const reader = response.body.getReader();
      let bytes = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }
        bytes += value.byteLength;
        if (bytes > maxEvidenceBytes) {
          await reader.cancel();
          throw new Error("Source evidence exceeds the size limit");
        }
        chunks.push(value);
      }
      await writeFile(path, Buffer.concat(chunks));
      return;
    }
    await response.body?.cancel();
    if (response.status !== 404) {
      throw new Error(
        `Cloud Storage rejected the download (HTTP ${response.status})`
      );
    }
    await wait(5_000, undefined, { signal: deadline });
  }
  throw new Error("Capture did not finish within eight minutes");
}

/**
 * 1. Read the job configuration and create a private directory.
 * 2. Capture the source and upload the evidence, or download the evidence and generate.
 * 3. Remove the private job files.
 */
async function runJob(mode: string | undefined): Promise<void> {
  const { JOB_ID, SOURCE_URL, BRAND_SLUG, BRAND_NAME, INPUT_URL, OUTPUT_URL } =
    process.env;
  if (
    !JOB_ID ||
    !SOURCE_URL ||
    !BRAND_SLUG ||
    !BRAND_NAME ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(BRAND_SLUG) ||
    BRAND_SLUG.length > 80
  ) {
    throw new Error(
      "The job needs an ID, a source URL, and a brand name and slug"
    );
  }
  const source = new URL(SOURCE_URL);
  const output = storageUrl(OUTPUT_URL);
  const jobDirectory = await mkdtemp(join(tmpdir(), "services-demo-job-"));
  const evidenceDirectory = join(jobDirectory, "evidence");
  try {
    if (mode === "capture") {
      if (
        process.env.CAPTURE_EGRESS_ENFORCED !== "1" ||
        process.env.OPENAI_API_KEY
      ) {
        throw new Error(
          "Capture requires an isolated network and no OpenAI key"
        );
      }
      await validateSource(source);
      console.info("Capturing the website");
      const path = await captureBrandEvidence(
        source.href,
        BRAND_SLUG,
        evidenceDirectory
      );
      const evidence = await readFile(path, "utf8");
      if (Buffer.byteLength(evidence) > maxEvidenceBytes) {
        throw new Error("Source evidence exceeds the size limit");
      }
      await uploadJson(output, evidence);
      return;
    }
    if (mode !== "generate" || !process.env.OPENAI_API_KEY) {
      throw new Error(
        "Choose a job mode and give the generation job an OpenAI key"
      );
    }
    console.info("Waiting for source evidence");
    await mkdir(evidenceDirectory);
    await downloadEvidence(
      storageUrl(INPUT_URL),
      join(evidenceDirectory, "evidence.json")
    );
    const artifacts = join(jobDirectory, "artifacts");
    console.info("Generating and validating the layout");
    await generateBrandLibrary(
      [
        source.href,
        "--brand",
        BRAND_SLUG,
        "--entity-schema",
        fileURLToPath(new URL("./entity-schema.json", import.meta.url)),
        "--evidence-dir",
        evidenceDirectory,
        "--out",
        artifacts,
        "--log-file",
        join(jobDirectory, "generation.log.txt"),
      ],
      {
        provider: "openai",
        apiKey: process.env.OPENAI_API_KEY,
        model: process.env.OPENAI_BRAND_MODEL ?? defaultModel,
        requireEvidence: true,
        displayName: BRAND_NAME,
        log: (): void => {},
      }
    );
    const [layout, metadata, theme] = await Promise.all(
      ["defaultLayout.json", "metadata.json", `${BRAND_SLUG}-theme.json`].map(
        async (name): Promise<unknown> =>
          JSON.parse(await readFile(join(artifacts, name), "utf8"))
      )
    );
    await uploadJson(output, JSON.stringify({ layout, metadata, theme }));
  } finally {
    await rm(jobDirectory, { recursive: true, force: true });
  }
}

runJob(process.argv[2]).catch((): void => {
  // Underlying errors can contain signed URLs, page data, or API credentials.
  console.error(
    "The demo job failed. Check the last reported stage and job configuration."
  );
  process.exitCode = 1;
});
