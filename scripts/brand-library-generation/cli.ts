import { createHash, randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";
import { capturePage, extractGuide } from "./capture.ts";
import { openRunLog, type Diagnostic } from "./diagnostics.ts";
import { sourceFooterLayout } from "./footerGeometry.ts";
import { sourceHeaderLinkRows } from "./headerGeometry.ts";
import { sourceThemeFonts } from "./sourceTypography.ts";
import {
  applyRepair,
  defaultModel,
  gatewayUrl,
  requestDraft,
} from "./gateway.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const { get: registrableDomain } = createRequire(import.meta.url)("psl") as {
  get(hostname: string): string | null;
};
const usage = `Usage: npm run generate-brand-layout -- <url> [--brand <slug>] [--entity-schema <file>] [--evidence-dir <directory>] [--out <directory>] [--log-file <path>]

Entity schema format: {"fields":{"name":"type.string","address":"type.address"}}
Model override: BRAND_LIBRARY_GENERATION_MODEL. Optional gateway bearer key: BRAND_LIBRARY_GENERATION_API_KEY.
Gateway business override: BRAND_LIBRARY_GENERATION_BUSINESS_ID.
The output defaults to src/library/layouts/{brand}. Use --out to choose another new directory.
The output directory must not already exist.
With --evidence-dir, save source evidence to a new directory or replay its saved evidence.
Each run logs to a new .log.txt file in the OS temp directory by default.
Choose a new --log-file path outside the output directory to keep the log elsewhere.
Use installed Google Chrome, or install browsers with npx playwright install chromium
and npx --yes designlang@13.4.1 install-browser.`;

function parseOptions(args: string[]) {
  return parseArgs({
    args,
    allowPositionals: true,
    options: {
      brand: { type: "string" },
      "entity-schema": { type: "string" },
      "evidence-dir": { type: "string" },
      out: { type: "string" },
      "log-file": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
}

function parseSource(source: string, override?: string) {
  const url = new URL(source);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error(
      "Provide an HTTP(S) source URL without embedded credentials"
    );
  }
  // A fragment targets a viewport position, so capture the document from its beginning.
  url.hash = "";
  const brand = override ?? registrableDomain(url.hostname)?.split(".")[0];
  if (
    !brand ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(brand) ||
    brand.length > 80
  ) {
    throw new Error(
      "Use --brand with a lowercase, hyphenated slug of at most 80 characters"
    );
  }
  return { url, brand };
}

async function checkDestination(target: string) {
  try {
    await lstat(target);
    throw new Error(`Output directory already exists: ${target}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function isWithin(directory: string, path: string) {
  const fromDirectory = relative(directory, path);
  return !isAbsolute(fromDirectory) && fromDirectory.split(sep)[0] !== "..";
}

async function writeArtifacts(target: string, files: Record<string, unknown>) {
  await mkdir(dirname(target), { recursive: true });
  const staging = await mkdtemp(
    join(dirname(target), ".brand-library-generation-")
  );
  let reserved = false;
  try {
    for (const [name, value] of Object.entries(files)) {
      await writeFile(
        join(staging, name),
        JSON.stringify(value, null, 2) + "\n"
      );
    }
    await mkdir(target);
    reserved = true;
    await rename(staging, target);
    reserved = false;
  } finally {
    if (reserved) await rmdir(target);
    await rm(staging, { recursive: true, force: true });
  }
}

type Capture = Awaited<ReturnType<typeof capturePage>>[number];
const imageKeys = [
  "screenshot",
  "bodyContinuation",
  "headerScreenshot",
  "expandedHeaderScreenshot",
  "footerScreenshot",
] as const;
type EvidenceSnapshot = {
  version: 1;
  url: string;
  brand: string;
  guide: string;
  captures: (Omit<Capture, (typeof imageKeys)[number]> &
    Partial<Record<(typeof imageKeys)[number], string>> & {
      screenshot: string;
    })[];
};
const evidenceFile = "evidence.json";

/** Save evidence from the isolated capture job for a generation job. */
export async function captureBrandEvidence(
  source: string,
  brandSlug: string,
  directory: string
): Promise<string> {
  const { url, brand } = parseSource(source, brandSlug);
  const scratch = await mkdtemp(join(tmpdir(), "brand-source-capture-"));
  try {
    await sourceEvidence(url, brand, directory, async () => ({
      captures: await capturePage(url, scratch, true),
      guide: await extractGuide(url, brand, scratch, true),
    }));
    return join(directory, evidenceFile);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

async function sourceEvidence(
  url: URL,
  brand: string,
  directory: string | undefined,
  capture: () => Promise<{ captures: Capture[]; guide: string }>
) {
  if (!directory) return { ...(await capture()), snapshot: undefined };
  const file = join(directory, evidenceFile);
  const readSnapshot = () => readFile(file, "utf8");
  let json = await readSnapshot().catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  const replayed = json !== undefined;
  if (!json) {
    await checkDestination(directory);
    const { captures, guide } = await capture();
    await writeArtifacts(directory, {
      [evidenceFile]: {
        version: 1,
        url: url.href,
        brand,
        guide,
        captures: captures.map((item) => ({
          ...item,
          ...Object.fromEntries(
            imageKeys.map((key) => [key, item[key]?.toString("base64")])
          ),
        })),
      },
    });
    json = await readSnapshot();
  }
  const snapshot = JSON.parse(json) as EvidenceSnapshot;
  if (
    !snapshot ||
    snapshot.version !== 1 ||
    snapshot.url !== url.href ||
    snapshot.brand !== brand ||
    typeof snapshot.guide !== "string" ||
    !Array.isArray(snapshot.captures) ||
    snapshot.captures.length !== 2 ||
    snapshot.captures.some(
      (item) => !item || typeof item.screenshot !== "string"
    )
  ) {
    throw new Error("Evidence snapshot does not match this URL and brand");
  }
  const captures = snapshot.captures.map((item): Capture => {
    const decode = (key: (typeof imageKeys)[number]) =>
      typeof item[key] === "string"
        ? Buffer.from(item[key], "base64")
        : undefined;
    return {
      data: item.data,
      elapsedMs: item.elapsedMs,
      screenshot: Buffer.from(item.screenshot, "base64"),
      bodyContinuation: decode("bodyContinuation"),
      headerScreenshot: decode("headerScreenshot"),
      expandedHeaderScreenshot: decode("expandedHeaderScreenshot"),
      footerScreenshot: decode("footerScreenshot"),
    };
  });
  return {
    captures,
    guide: snapshot.guide,
    snapshot: {
      replayed,
      sha256: createHash("sha256").update(json).digest("hex"),
    },
  };
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function runStage<T>(
  record: Diagnostic,
  name: string,
  work: () => T | Promise<T>,
  reportError = false
) {
  const start = performance.now();
  record("stage.started", { stage: name });
  try {
    const result = await work();
    record("stage.completed", {
      stage: name,
      elapsedMs: Math.round(performance.now() - start),
    });
    return result;
  } catch (error) {
    record("stage.failed", {
      stage: name,
      elapsedMs: Math.round(performance.now() - start),
      errorName: error instanceof Error ? error.name : undefined,
      code: (error as NodeJS.ErrnoException | undefined)?.code,
      detail: reportError ? message(error).slice(0, 4_000) : undefined,
    });
    throw new Error(`${name}: ${message(error)}`, { cause: error });
  }
}

/** Generate and validate the layout, metadata, and theme from source evidence. */
export async function generateBrandLibrary(
  args: string[],
  options: {
    endpoint?: string;
    model?: string;
    apiKey?: string;
    provider?: "openai";
    requireEvidence?: boolean;
    displayName?: string;
    log?: (line: string) => void;
  } = {}
): Promise<string | undefined> {
  const log = options.log ?? console.log;
  const { values, positionals } = parseOptions(args);
  if (values.help) {
    log(usage);
    return;
  }
  if (positionals.length !== 1) throw new Error(usage);
  const { url, brand } = parseSource(positionals[0], values.brand);
  const runId = randomUUID();
  const target = resolve(
    values.out ?? join(repository, "src/library/layouts", brand)
  );
  const logPath = resolve(
    values["log-file"] ??
      join(tmpdir(), `brand-library-generation-${brand}-${runId}.log.txt`)
  );
  const evidenceDirectory = values["evidence-dir"]
    ? resolve(values["evidence-dir"])
    : undefined;
  if (options.requireEvidence && !evidenceDirectory) {
    throw new Error("Provide a directory with captured source evidence");
  }
  if (evidenceDirectory && isWithin(target, evidenceDirectory)) {
    throw new Error(
      "Choose an evidence directory outside the artifact directory"
    );
  }
  if (evidenceDirectory && isWithin(evidenceDirectory, logPath)) {
    throw new Error("Choose a log file outside the evidence directory");
  }
  if (isWithin(target, logPath)) {
    throw new Error("Choose a log file outside the artifact directory");
  }
  await mkdir(dirname(logPath), { recursive: true });
  const runLog = openRunLog(logPath);
  const record = runLog.record;
  const stage = <T>(
    name: string,
    work: () => T | Promise<T>,
    reportError = false
  ) => runStage(record, name, work, reportError);
  const start = performance.now();
  let scratch: string | undefined;
  let outcome = "failed";
  try {
    log(`Run log: ${logPath}`);
    record("run.started", {
      runId,
      brand,
      sourceHost: url.hostname,
      outputDirectory: target,
    });
    await stage("Output directory", () => checkDestination(target));
    const scratchPath = await stage("Scratch setup", () =>
      mkdtemp(join(tmpdir(), "brand-library-generation-scratch-"))
    );
    scratch = scratchPath;
    const { captures, guide, snapshot } = await stage("Source evidence", () =>
      sourceEvidence(url, brand, evidenceDirectory, async () => {
        if (options.requireEvidence) {
          throw new Error("The captured source evidence is missing");
        }
        const captures = await stage("Source capture", () => {
          log("Capturing the source page at desktop and mobile widths");
          return capturePage(url, scratchPath);
        });
        const guide = await stage("Brand extraction", () => {
          log("Extracting the Designlang brand guide");
          return extractGuide(url, brand, scratchPath);
        });
        return { captures, guide };
      })
    );
    if (snapshot) record("evidence.snapshot", snapshot);
    for (const {
      data,
      screenshot,
      bodyContinuation,
      headerScreenshot,
      expandedHeaderScreenshot,
      footerScreenshot,
      elapsedMs,
    } of captures) {
      record("capture.ready", {
        viewport: data.name,
        width: data.width,
        height: data.height,
        inventoryEntries: data.count,
        includedEntries: data.entries.length,
        screenshotBytes: screenshot.length,
        bodyContinuationBytes: bodyContinuation?.length,
        headerScreenshotBytes: headerScreenshot?.length,
        expandedHeaderScreenshotBytes: expandedHeaderScreenshot?.length,
        footerScreenshotBytes: footerScreenshot?.length,
        headerNotes: data.header.notes,
        footerNotes: data.footerEvidence.notes,
        unavailableInteractions: [
          ...(data.header.linkStates ?? []),
          ...(data.header.disclosures ?? []),
          ...(data.footerEvidence.linkStates ?? []),
          ...(data.footerEvidence.disclosures ?? []),
        ].flatMap(({ label, unavailable }) =>
          unavailable?.length ? [{ label, reason: unavailable }] : []
        ),
        elapsedMs,
      });
    }
    // Vite loads the source registry's JSX, CSS imports, and section glob.
    const { contractModule, contracts } = await stage(
      "Layout contracts",
      async () => {
        const server = await createServer({
          configFile: false,
          appType: "custom",
          root: repository,
          cacheDir: join(scratchPath, "vite-cache"),
          optimizeDeps: { noDiscovery: true, include: [] },
          server: { middlewareMode: true, hmr: { server: createHttpServer() } },
          define: { __VISUAL_EDITOR_TEST__: "false" },
        });
        try {
          const contractModule = (await server.ssrLoadModule(
            "/scripts/brand-library-generation/contracts.ts"
          )) as typeof import("./contracts.ts");
          return {
            contractModule,
            contracts: await contractModule.loadContracts(
              values["entity-schema"]
            ),
          };
        } finally {
          await server.close();
        }
      }
    );
    const selectedThemeFonts = sourceThemeFonts(
      captures.map(({ data }) => data),
      contracts.prompt.linkFontFamilies
    );
    record("theme.source-fonts", selectedThemeFonts);
    const headerLinkRows = captures.map(({ data }) => ({
      viewport: data.name,
      rows: sourceHeaderLinkRows(data.header.rows),
    }));
    const materialize = (
      draft: Parameters<typeof contractModule.materialize>[0]
    ) =>
      contractModule.materialize(
        draft,
        brand,
        contracts,
        selectedThemeFonts,
        headerLinkRows
      );
    const evidence = {
      url: url.href,
      brand,
      captures,
      guide,
      selectedThemeFonts,
      headerLinkRows,
      footerLayout: captures.map(({ data }) => ({
        viewport: data.name,
        ...sourceFooterLayout(data.footer),
      })),
      contracts: contracts.prompt,
    };
    const gateway = {
      endpoint: options.endpoint ?? gatewayUrl,
      provider: options.provider,
      model:
        options.model ??
        process.env.BRAND_LIBRARY_GENERATION_MODEL ??
        defaultModel,
      apiKey: options.apiKey,
      businessId: process.env.BRAND_LIBRARY_GENERATION_BUSINESS_ID,
      diagnostic: record,
    };
    const modelStage =
      options.provider === "openai" ? "OpenAI" : "Model gateway";
    log(`Generating a layout with ${gateway.model} at high reasoning effort`);
    let draft = await stage(modelStage, () => requestDraft(evidence, gateway));
    let candidate: ReturnType<typeof contractModule.materialize>;
    try {
      candidate = await stage(
        "Static validation",
        () => materialize(draft),
        true
      );
    } catch (error) {
      const failure = error instanceof Error ? (error.cause ?? error) : error;
      if (!(failure instanceof contractModule.LayoutValidationError))
        throw error;
      draft = failure.draft;
      log(
        `Static validation failed: ${failure.message}. Requesting one repair.`
      );
      const repair = await stage(`${modelStage} repair`, () =>
        requestDraft(evidence, gateway, { draft, issues: failure.issues })
      );
      draft = await stage("Applying repair edits", () =>
        applyRepair(draft, repair, failure.issues)
      );
      candidate = await stage(
        "Static validation after repair",
        () => materialize(draft),
        true
      );
    }
    await stage("Writing artifacts", () =>
      writeArtifacts(target, {
        "defaultLayout.json": {
          ...candidate.layout,
          root: {
            props: { ...candidate.layout.root.props, brandLayoutRunId: runId },
          },
        },
        "metadata.json": {
          ...candidate.metadata,
          displayName: options.displayName ?? candidate.metadata.displayName,
        },
        [`${brand}-theme.json`]: candidate.theme,
      })
    );
    log(`Static validation passed. Wrote three JSON files to ${target}`);
    log(
      `Theme fields using registered defaults: ${candidate.defaultedThemeFields.length}`
    );
    for (const omission of draft.omissions) log(`Omitted: ${omission}`);
    for (const substitution of draft.themeSubstitutions)
      log(`Theme substitution: ${substitution}`);
    record("artifacts.ready", {
      fileCount: 3,
      defaultedThemeFields: candidate.defaultedThemeFields.length,
      paletteReplacements: candidate.paletteReplacements,
    });
    outcome = "completed";
    return target;
  } finally {
    const path = scratch;
    let cleanupCompleted = !path;
    try {
      if (path) {
        await stage("Scratch cleanup", () =>
          rm(path, { recursive: true, force: true })
        );
        cleanupCompleted = true;
      }
    } finally {
      try {
        record("run.finished", {
          outcome: cleanupCompleted ? outcome : "failed",
          elapsedMs: Math.round(performance.now() - start),
        });
      } finally {
        runLog.close();
      }
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  generateBrandLibrary(process.argv.slice(2), {
    apiKey: process.env.BRAND_LIBRARY_GENERATION_API_KEY,
  }).catch((error) => {
    console.error(message(error));
    process.exitCode = 1;
  });
}
