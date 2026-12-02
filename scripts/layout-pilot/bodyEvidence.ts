import type { Page, Route } from "playwright";

const aboutHeadings = /^(?:about\b|who we are\b)/i;
const mapSelector = [
  "iframe[src*='map' i]",
  "iframe[data-src*='map' i]",
  "img[src*='staticmap' i]",
  "img[src*='maps.googleapis' i]",
  "img[src*='mapbox' i]",
  "img[data-src*='map' i]",
  "img[alt*='map' i]",
  "[id*='map' i]",
  "[class*='map' i]",
  "[data-testid*='map' i]",
  "[aria-label*='map' i]",
].join(", ");

export async function captureAboutMaps(page: Page) {
  const headings = page
    .locator("h2, h3, [role=heading]")
    .filter({ hasText: aboutHeadings, visible: true });
  const results = [];
  for (const heading of (await headings.all()).slice(0, 3)) {
    await heading.scrollIntoViewIfNeeded({ timeout: 1_000 }).catch(() => {});
    const read = () =>
      heading.evaluate(
        (heading, selector) => {
          const headline = (heading as HTMLElement).innerText.trim();
          const rect = heading.getBoundingClientRect();
          const region = heading.closest("section, article") ?? document.body;
          const nearby = Array.from(region.querySelectorAll(selector)).flatMap(
            (element) => {
              if (element.matches("a, button, label")) return [];
              const asset =
                element.getAttribute("src") ??
                element.getAttribute("data-src") ??
                "";
              const identity = [
                element.id,
                element.getAttribute("class"),
                element.getAttribute("data-testid"),
                element.getAttribute("aria-label"),
                element.getAttribute("alt"),
                element.getAttribute("title"),
              ]
                .filter(Boolean)
                .join(" ");
              const provider = asset.match(
                /mapbox|google[^/]*\/maps|googleapis|openstreetmap|bing[^/]*\/maps/i
              )?.[0];
              if (
                !provider &&
                !/(?:^|[^a-z])(?:maps?|mapbox(?:gl)?|maplibregl|leaflet|staticmap)(?:[^a-z]|$)/i.test(
                  identity
                )
              )
                return [];
              const box = element.getBoundingClientRect();
              if (
                box.width < 120 ||
                (box.height < 80 && !element.matches("img, iframe")) ||
                box.bottom < rect.top - 260 ||
                box.top > rect.bottom + 600
              )
                return [];
              const image =
                element instanceof HTMLImageElement
                  ? element
                  : element.querySelector("img");
              const kind = element.tagName.toLowerCase();
              return [
                {
                  kind,
                  provider,
                  label: (
                    element.getAttribute("aria-label") ||
                    element.getAttribute("alt") ||
                    element.id ||
                    element.getAttribute("class")
                  )?.slice(0, 140),
                  bounds: [
                    box.x + scrollX,
                    box.y + scrollY,
                    box.width,
                    box.height,
                  ].map(Math.round),
                  status: image
                    ? image.complete
                      ? image.naturalWidth
                        ? "image loaded"
                        : "image unavailable"
                      : "image pending"
                    : element.querySelector("iframe, canvas") ||
                        kind === "iframe"
                      ? "embedded surface"
                      : "container",
                },
              ];
            }
          );
          return { heading: headline, candidates: nearby.slice(0, 8) };
        },
        mapSelector,
        { timeout: 1_000 }
      );
    try {
      // The map may mount or request its tiles only when this region scrolls into view.
      await page.waitForTimeout(550);
      const initial = await read();
      if (
        !initial.candidates.length ||
        initial.candidates.some(
          ({ status }) => status === "image pending" || status === "container"
        )
      ) {
        await page.waitForTimeout(550);
        results.push(await read());
      } else {
        results.push(initial);
      }
    } catch {
      // A region that disappears during hydration provides no map evidence.
    }
  }
  if (await headings.count())
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  return results;
}

export async function captureBodyDisclosures(page: Page) {
  const selector =
    "summary, button[aria-expanded], [role=button][aria-expanded]";
  const controls = page
    .locator(
      `:is(${selector}):not(header *, footer *, nav *, [role=banner] *, [role=contentinfo] *, form *, a[href])`
    )
    .filter({ visible: true });
  const disclosures = [];
  const stopNavigation = (route: Route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ status: 204 })
      : route.fallback();
  await page.route("**/*", stopNavigation);
  try {
    for (const control of (await controls.all()).slice(0, 30)) {
      const state = await control
        .evaluate((element) => {
          const details = element.matches("summary")
            ? element.closest("details")
            : null;
          const question = (
            (element as HTMLElement).innerText ||
            element.getAttribute("aria-label") ||
            ""
          ).trim();
          const section = element.closest(
            "section, article, [class*=faq i], [id*=faq i]"
          );
          const heading = section?.querySelector("h2, h3, [role=heading]");
          const faq = /faq|frequently asked questions/i.test(
            `${section?.id} ${section?.className} ${heading?.textContent}`
          );
          return {
            question,
            eligible: question.length > 3 && (faq || question.endsWith("?")),
            native: Boolean(details),
            initiallyOpen:
              details?.open ?? element.getAttribute("aria-expanded") === "true",
            controls: element
              .getAttribute("aria-controls")
              ?.trim()
              .split(/\s+/)[0],
            adjacent: Boolean(element.nextElementSibling),
          };
        })
        .catch(() => undefined);
      if (
        !state?.eligible ||
        (!state.native && !state.controls && !state.adjacent)
      )
        continue;
      const panel = state.native
        ? control.locator("..")
        : state.controls
          ? page.locator(`[id=${JSON.stringify(state.controls)}]`).first()
          : control.locator("xpath=following-sibling::*[1]");
      const expanded = state.native
        ? panel.and(page.locator("details[open]"))
        : control.and(page.locator('[aria-expanded="true"]'));
      let clicked = false;
      try {
        if (!state.initiallyOpen) {
          await control.click({ timeout: 750, noWaitAfter: true });
          clicked = true;
        }
        await expanded.waitFor({ state: "visible", timeout: 600 });
        await panel.waitFor({ state: "visible", timeout: 600 });
        const answer = await panel.evaluate(
          (element) => {
            const answerText = {
              read(node: Element): string {
                if (node.matches("summary, [hidden]")) return "";
                const { display, visibility } = getComputedStyle(node);
                if (
                  display !== "contents" &&
                  !node.checkVisibility({ opacityProperty: true })
                )
                  return "";
                if (node.matches("br")) return " ";
                const text = Array.from(node.childNodes)
                  .map((child) => {
                    if (child instanceof Element) return answerText.read(child);
                    return child.nodeType === Node.TEXT_NODE &&
                      visibility === "visible"
                      ? child.textContent
                      : "";
                  })
                  .join("");
                return display === "contents" || display.startsWith("inline")
                  ? text
                  : ` ${text} `;
              },
              readNormalized(node: Element) {
                return answerText.read(node).replace(/\s+/g, " ").trim();
              },
            };
            const text = answerText.readNormalized(element);
            const links = Array.from(
              element.querySelectorAll<HTMLAnchorElement>("a[href]")
            )
              .filter(
                (link) =>
                  !link.closest("summary, [hidden]") &&
                  link.checkVisibility({ opacityProperty: true })
              )
              .map((link) => ({
                text: answerText.readNormalized(link),
                href: link.href,
              }))
              .filter((link) => link.text && /^https?:/.test(link.href))
              .slice(0, 10);
            return { text: text.slice(0, 2_000), links };
          },
          undefined,
          { timeout: 750 }
        );
        disclosures.push({ question: state.question, ...answer });
      } catch {
        disclosures.push({ question: state.question, unavailable: true });
      } finally {
        if (clicked && (await expanded.isVisible()))
          await control
            .click({ timeout: 500, noWaitAfter: true })
            .catch(() => {});
      }
      if (disclosures.length >= 12) break;
    }
    return disclosures;
  } finally {
    await page.unroute("**/*", stopNavigation);
  }
}
