import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  chromium,
  type Browser,
  type Frame,
  type Locator,
  type Page,
  type Route,
} from "playwright";
import {
  captureButtonStates,
  captureFooter,
  captureHeader,
} from "./sourceRegions.ts";
import { captureAboutMaps, captureBodyDisclosures } from "./bodyEvidence.ts";

const exec = promisify(execFile);
const pageScreenshotHeight = 3_000;
const footerLandmarks =
  "footer, [role=contentinfo], #footer, #global-footer, .site-footer, .global-footer, .cmp-footer, [class~='footer' i], [data-testid='footer' i], nav[aria-label*='footer' i]";
const footerSelector = `:is(${footerLandmarks}):not(article *, :is(${footerLandmarks}) *)`;
const { JSDOM } = createRequire(import.meta.url)("jsdom") as {
  JSDOM: new (html: string) => {
    window: { document: Document; close(): void };
  };
};

async function launchBrowser(hosted: boolean): Promise<Browser> {
  if (hosted) {
    return chromium.launch({
      chromiumSandbox: true,
      env: {
        PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
        HOME: process.env.HOME ?? "/tmp",
        LANG: process.env.LANG ?? "C.UTF-8",
        TMPDIR: process.env.TMPDIR ?? "/tmp",
      },
    });
  }
  try {
    return await chromium.launch();
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes("Executable doesn't exist")
    ) {
      throw error;
    }
    return chromium.launch({ channel: "chrome" });
  }
}

class SourceRouteChangedError extends Error {}

async function captureRegions(
  page: Page,
  footer: Locator,
  sourceUrl: string,
  hover: boolean,
  sampleInteractions: boolean
) {
  const routeError = () =>
    new SourceRouteChangedError("The source route changed during capture");
  if (page.url() !== sourceUrl) throw routeError();

  const { promise: routeChanged, reject } = Promise.withResolvers<never>();
  const onNavigation = (frame: Frame) => {
    if (frame === page.mainFrame() && frame.url() !== sourceUrl) {
      reject(routeError());
    }
  };
  page.on("framenavigated", onNavigation);
  try {
    return await Promise.race([
      routeChanged,
      (async () => {
        const header = await captureHeader(page, hover, sampleInteractions);
        const buttonStates =
          hover && sampleInteractions ? await captureButtonStates(page) : [];
        const footerCapture = await captureFooter(
          page,
          footer,
          hover,
          sampleInteractions
        );
        if (page.url() !== sourceUrl) throw routeError();
        return { header, footerCapture, buttonStates };
      })(),
    ]);
  } finally {
    page.off("framenavigated", onNavigation);
  }
}

/** Capture the source page at desktop and mobile widths. */
export async function capturePage(url: URL, scratch: string, hosted = false) {
  const browser = await launchBrowser(hosted);
  try {
    const captures = [];
    const pending = [
      {
        name: "desktop",
        width: 1440,
        height: 1000,
        sampleInteractions: !hosted,
      },
      { name: "mobile", width: 390, height: 844, sampleInteractions: !hosted },
    ];
    while (pending.length) {
      const viewport = pending.shift()!;
      const { name, width, height, sampleInteractions } = viewport;
      const started = performance.now();
      const page = await browser.newPage({
        viewport: { width, height },
        serviceWorkers: hosted ? "block" : undefined,
        acceptDownloads: !hosted,
      });
      try {
        if (hosted) {
          // The job network also restricts redirects and traffic from Designlang.
          await page.context().route("**/*", (route: Route): Promise<void> => {
            const request = route.request();
            const target = new URL(request.url());
            if (
              !["GET", "HEAD"].includes(request.method()) ||
              !["http:", "https:"].includes(target.protocol) ||
              target.port ||
              target.username ||
              target.password
            ) {
              return route.abort();
            }
            return route.continue();
          });
        }
        const response = await page.goto(url.href, {
          waitUntil: "domcontentloaded",
          timeout: 45_000,
        });
        if (!response?.ok()) {
          throw new Error(
            `${name} page navigation returned ${response?.status() ?? "no response"}`
          );
        }
        await page.waitForLoadState("load", { timeout: 5_000 }).catch(() => {});
        try {
          await page.waitForFunction(
            () => {
              const main =
                document.querySelector("main, [role=main]") ?? document.body;
              if (main.getAttribute("aria-busy") === "true") return false;
              const text = new Set<string>();
              for (const block of main.querySelectorAll<HTMLElement>(
                "h1, h2, h3, h4, h5, h6, [role=heading], p, address, a[href^='tel:']"
              )) {
                if (
                  block.closest(
                    "header, nav, footer, [role=status], [role=progressbar], dialog"
                  ) ||
                  !block.checkVisibility({
                    visibilityProperty: true,
                    opacityProperty: true,
                  })
                )
                  continue;
                const value = block.innerText?.trim();
                if (!value || /^(?:loading|please wait)[.!…\s]*$/i.test(value))
                  continue;
                if (block.matches("address, a[href^='tel:']")) return true;
                text.add(value);
                if (text.size >= 2) return true;
              }
              return false;
            },
            undefined,
            { timeout: 40_000, polling: 200 }
          );
        } catch (error) {
          throw new Error(
            `${name} page did not finish loading visible location content`,
            { cause: error }
          );
        }
        const footer = page
          .locator(footerSelector)
          .filter({ visible: true })
          .last();
        // Some sites mount their global footer only when the bottom enters view.
        if (!(await footer.count())) {
          await page.evaluate(() =>
            window.scrollTo({
              top: document.documentElement.scrollHeight,
              behavior: "instant",
            })
          );
          await footer
            .waitFor({ state: "visible", timeout: 3_000 })
            .catch(() => {});
          await page.evaluate(() =>
            window.scrollTo({ top: 0, behavior: "instant" })
          );
        }
        await page.evaluate(() =>
          Promise.race([
            document.fonts.ready,
            new Promise((resolve) => setTimeout(resolve, 2_000)),
          ])
        );
        const sourceUrl = page.url();
        const aboutMaps = await captureAboutMaps(page);
        if (page.url() !== sourceUrl)
          throw new SourceRouteChangedError(
            "The source route changed during About capture"
          );
        const inventory = await page.evaluate((footerSelector) => {
          const linkSamples = new Map<
            string,
            {
              role: string;
              region: string;
              font: Record<string, string>;
              count: number;
              examples: string[];
            }
          >();
          for (const link of document.querySelectorAll<HTMLAnchorElement>(
            "a[href]"
          )) {
            const label = link.innerText.trim();
            if (
              !label ||
              !link.checkVisibility({
                visibilityProperty: true,
                opacityProperty: true,
              }) ||
              link.closest("button, [role=button]") ||
              /(?:^|[\s_-])(?:button|btn|cta)(?:$|[\s_-])/i.test(link.className)
            )
              continue;
            const region = link.closest(footerSelector)
              ? "footer"
              : link.closest("header, [role=banner]")
                ? "header"
                : "body";
            const role =
              region === "header" ||
              link.closest("nav, [role=navigation]") ||
              (region === "footer" && link.closest("li"))
                ? "navigation-link"
                : "link";
            const style = getComputedStyle(link);
            const font = {
              family: style.fontFamily,
              size: style.fontSize,
              weight: style.fontWeight,
              style: style.fontStyle,
              lineHeight: style.lineHeight,
              letterSpacing: style.letterSpacing,
              textTransform: style.textTransform,
            };
            const key = JSON.stringify([region, role, font]);
            const sample = linkSamples.get(key) ?? {
              role,
              region,
              font,
              count: 0,
              examples: [] as string[],
            };
            sample.count++;
            if (sample.examples.length < 3)
              sample.examples.push(label.slice(0, 100));
            linkSamples.set(key, sample);
          }
          const samples = [...linkSamples.values()].sort(
            (a, b) => b.count - a.count
          );
          const entries = [];
          const elements = document.querySelectorAll(
            "header, nav, main, section, article, footer, h1, h2, h3, h4, h5, h6, p, address, li, a[href], button, img, summary, iframe, [role=heading], [role=button], [style*=background]"
          );
          for (const element of elements) {
            const rect = element.getBoundingClientRect();
            if (
              !rect.width ||
              !rect.height ||
              !element.checkVisibility({
                visibilityProperty: true,
                opacityProperty: true,
              })
            )
              continue;

            const tag = element.tagName.toLowerCase();
            const structural = [
              "header",
              "nav",
              "main",
              "section",
              "article",
              "footer",
            ].includes(tag);
            const style = getComputedStyle(element);
            const text = structural
              ? ""
              : ((element as HTMLElement).innerText
                  ?.replace(/\s+/g, " ")
                  .trim() ?? "");
            const href =
              element instanceof HTMLAnchorElement ? element.href : undefined;
            const src =
              element instanceof HTMLImageElement
                ? element.currentSrc || element.src
                : element instanceof HTMLIFrameElement
                  ? element.src
                  : undefined;
            const background = style.backgroundImage.includes("data:")
              ? undefined
              : style.backgroundImage;
            const actionIcon =
              (tag === "a" || tag === "button") &&
              (/\b(?:directions?|phone|call)\b/i.test(text) ||
                href?.startsWith("tel:") ||
                /\/maps(?:[/?]|$)/i.test(href ?? ""))
                ? (() => {
                    const iconSelector =
                      "svg, img, [class*=icon i], [data-icon]";
                    const previous = element.previousElementSibling;
                    const iconContainer =
                      element.querySelector(iconSelector) ??
                      (previous?.matches(iconSelector) ? previous : null);
                    const icon =
                      iconContainer?.querySelector("svg, img") ?? iconContainer;
                    if (!icon?.checkVisibility()) return undefined;
                    const iconBounds = icon.getBoundingClientRect();
                    if (
                      !iconBounds.width ||
                      !iconBounds.height ||
                      iconBounds.width > 64 ||
                      iconBounds.height > 64
                    )
                      return undefined;
                    const iconStyle = getComputedStyle(icon);
                    const badge = [icon, icon.parentElement].flatMap(
                      (candidate) => {
                        if (!candidate || candidate === element) return [];
                        const bounds = candidate.getBoundingClientRect();
                        if (bounds.width > 64 || bounds.height > 64) return [];
                        const { backgroundColor, borderRadius } =
                          getComputedStyle(candidate);
                        return backgroundColor !== "rgba(0, 0, 0, 0)" &&
                          borderRadius !== "0px"
                          ? [{ backgroundColor, borderRadius }]
                          : [];
                      }
                    )[0];
                    const reference =
                      icon.querySelector("use")?.getAttribute("href") ||
                      icon.querySelector("use")?.getAttribute("xlink:href") ||
                      icon.getAttribute("data-icon") ||
                      icon.getAttribute("src");
                    return {
                      label:
                        icon.getAttribute("aria-label") ||
                        icon.getAttribute("alt") ||
                        icon.querySelector("title")?.textContent,
                      reference: reference?.startsWith("data:")
                        ? undefined
                        : reference?.slice(0, 240),
                      className: icon.getAttribute("class")?.slice(0, 180),
                      paint: [
                        iconStyle.color,
                        iconStyle.fill,
                        iconStyle.stroke,
                      ],
                      badge,
                      size: [
                        Math.round(iconBounds.width),
                        Math.round(iconBounds.height),
                      ],
                      path: icon
                        .querySelector("path")
                        ?.getAttribute("d")
                        ?.slice(0, 200),
                      placement: !element.contains(icon)
                        ? "leading sibling"
                        : iconBounds.x < rect.x + rect.width / 2
                          ? "leading"
                          : "trailing",
                    };
                  })()
                : undefined;
            if (
              !structural &&
              !text &&
              !href &&
              !src &&
              (!background || background === "none")
            )
              continue;
            entries.push({
              tag,
              text: text.slice(0, 750) || undefined,
              label: element.getAttribute("aria-label") ?? undefined,
              href,
              src: src?.startsWith("data:") ? undefined : src,
              alt: element.getAttribute("alt") ?? undefined,
              actionIcon,
              bounds: [
                rect.x,
                rect.y + window.scrollY,
                rect.width,
                rect.height,
              ].map(Math.round),
              style: {
                display: style.display,
                position: style.position,
                color: style.color,
                backgroundColor: style.backgroundColor,
                background: background === "none" ? undefined : background,
                font: text
                  ? [
                      style.fontFamily,
                      style.fontSize,
                      style.fontWeight,
                      style.lineHeight,
                    ]
                  : undefined,
                columns:
                  style.gridTemplateColumns === "none"
                    ? undefined
                    : style.gridTemplateColumns,
                gap: style.gap === "normal" ? undefined : style.gap,
                overflowX: style.overflowX,
                ...(tag === "img" ? { objectFit: style.objectFit } : {}),
              },
            });
          }
          return {
            title: document.title,
            count: entries.length,
            entries: entries.slice(0, 350),
            linkTypography: ["header", "body", "footer"].flatMap((region) =>
              samples.filter((sample) => sample.region === region).slice(0, 8)
            ),
          };
        }, footerSelector);
        if (!inventory.entries.length)
          throw new Error(`${name} capture contains no visible page content`);
        const documentHeight = await page.evaluate(
          () => document.documentElement.scrollHeight
        );
        const screenshot = await page.screenshot({
          type: "jpeg",
          quality: 80,
          animations: "disabled",
          fullPage: true,
          clip: {
            x: 0,
            y: 0,
            width,
            height: Math.min(documentHeight, pageScreenshotHeight),
          },
          path: join(scratch, `${name}.jpg`),
        });
        const footerBounds = (await footer.count())
          ? await footer.boundingBox({ timeout: 1_000 }).catch(() => null)
          : null;
        const bodyEnd = Math.min(
          documentHeight,
          footerBounds?.y ?? documentHeight
        );
        const continuationBounds = {
          x: 0,
          y: pageScreenshotHeight,
          width,
          height: Math.min(
            pageScreenshotHeight,
            Math.floor(bodyEnd) - pageScreenshotHeight
          ),
        };
        const bodyContinuation =
          continuationBounds.height > 0
            ? await page
                .screenshot({
                  type: "jpeg",
                  quality: 75,
                  animations: "disabled",
                  fullPage: true,
                  clip: continuationBounds,
                  path: join(scratch, `${name}-body.jpg`),
                  timeout: 4_000,
                })
                .catch(() => undefined)
            : undefined;
        const { header, footerCapture, buttonStates } = await captureRegions(
          page,
          footer,
          sourceUrl,
          name === "desktop",
          sampleInteractions
        );
        const bodyDisclosures = sampleInteractions
          ? await captureBodyDisclosures(page)
          : [];
        if (page.url() !== sourceUrl)
          throw new SourceRouteChangedError(
            "The source route changed during body disclosure capture"
          );
        if (!sampleInteractions && !hosted) {
          header.data.notes.push(
            "The source route changed during capture. Retried without probing controls."
          );
        }
        const {
          screenshot: footerScreenshot,
          tree: footerTree,
          ...footerEvidence
        } = footerCapture;
        const data = {
          name,
          width,
          height,
          finalUrl: sourceUrl,
          ...inventory,
          ...(bodyContinuation
            ? { bodyContinuationBounds: continuationBounds }
            : {}),
          header: header.data,
          bodyDisclosures,
          buttonStates,
          aboutMaps,
          footer: footerTree,
          footerEvidence,
        };
        await writeFile(join(scratch, `${name}.json`), JSON.stringify(data));
        captures.push({
          data,
          screenshot,
          bodyContinuation,
          headerScreenshot: header.screenshot,
          expandedHeaderScreenshot: header.expandedScreenshot,
          footerScreenshot,
          elapsedMs: Math.round(performance.now() - started),
        });
      } catch (error) {
        if (!(error instanceof SourceRouteChangedError) || !sampleInteractions)
          throw error;
        pending.unshift({ ...viewport, sampleInteractions: false });
      } finally {
        await page.close();
      }
    }
    return captures;
  } finally {
    await browser.close();
  }
}

/** Extract supported design sections from the Designlang guide. */
export async function extractGuide(
  url: URL,
  brand: string,
  scratch: string,
  hosted = false
): Promise<string> {
  const scratchTemp = join(scratch, "tmp");
  await mkdir(scratchTemp);
  const env = Object.fromEntries(
    [
      "PATH",
      "HOME",
      "SystemRoot",
      "PLAYWRIGHT_BROWSERS_PATH",
      "HTTP_PROXY",
      "HTTPS_PROXY",
      "NO_PROXY",
      "http_proxy",
      "https_proxy",
      "no_proxy",
    ].map((key) => [key, process.env[key]])
  );
  const guidePath = join(scratch, `${brand}.brand.html`);
  await exec(
    hosted ? "designlang" : "npx",
    [
      ...(hosted ? [] : ["--yes", "designlang@13.4.1"]),
      "brand",
      url.href,
      "--out",
      scratch,
      "--name",
      `${brand}.brand`,
      "--format",
      "html",
    ],
    {
      cwd: scratch,
      env: {
        ...env,
        TMPDIR: scratchTemp,
        npm_config_cache: join(scratch, "npm-cache"),
      },
      timeout: 180_000,
      maxBuffer: 1024 * 1024,
    }
  ).catch((error: NodeJS.ErrnoException & { stderr?: string }) => {
    throw new Error(
      `Designlang failed: ${error.stderr?.trim().slice(-1_500) || error.message}`
    );
  });
  let html: string;
  try {
    html = await readFile(guidePath, "utf8");
  } catch (error) {
    throw new Error("Designlang did not produce the expected HTML guide", {
      cause: error,
    });
  }
  const { window } = new JSDOM(html);
  try {
    const { document } = window;
    document
      .querySelectorAll("script, style, svg, nav")
      .forEach((element) => element.remove());
    const designSections = [...document.querySelectorAll("h2")].filter(
      (heading) =>
        /^(colou?r|typography|spacing|shape|components|iconography)$/i.test(
          heading.textContent?.trim() ?? ""
        )
    );
    if (!designSections.length)
      throw new Error(
        "Designlang HTML contains no recognizable design sections"
      );
    return designSections
      .map((heading) =>
        (heading.closest("section") ?? heading.parentElement)?.textContent
          ?.replace(/\s+/g, " ")
          .trim()
          .slice(0, 12_000)
      )
      .filter(Boolean)
      .join("\n");
  } finally {
    window.close();
  }
}
