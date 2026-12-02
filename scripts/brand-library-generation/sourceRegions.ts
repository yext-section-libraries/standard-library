import type { JSHandle, Locator, Page, Route } from "playwright";

const headerLandmarks =
  'header, [role=banner], #header, #site-header, #global-header, .site-header, .global-header, .cmp-header, [data-testid="header" i], [class~="header" i]';
const headerSelector = `:is(${headerLandmarks}):not(article *, footer *, :is(${headerLandmarks}) *)`;
const navigationSelector =
  'nav, [role=navigation], [id*="global-nav" i], [class~="global-nav" i]';

const menuLabel =
  /^(?:(?:open|toggle|main|mobile|header) )*(?:menu|navigation)(?: open menu)?$/i;

type Rect = { x: number; y: number; width: number; height: number };
type Item = {
  tag: string;
  href?: string;
  src?: string;
  label?: string;
  text?: string;
  bounds: number[];
  style?: Record<string, string>;
  open?: boolean;
  controls?: string;
  input?: { type: string; name: string; action?: string; method?: string };
  svgReference?: string;
  children?: Item[];
};

async function readRegion(region: Locator): Promise<Item | undefined> {
  return region.evaluateAll(([root]) => {
    if (!root) return;
    let remaining = 300;
    // Method syntax keeps browser-serialized callbacks free of tsx's name helper.
    const tree = {
      publicUrl(url?: string) {
        return url && /^(https?:|mailto:|tel:)/i.test(url) ? url : undefined;
      },
      read(element: Element): Item[] {
        const style = getComputedStyle(element);
        if (
          !remaining ||
          element.matches("script, style, template") ||
          (style.display !== "contents" &&
            !element.checkVisibility({
              opacityProperty: true,
              visibilityProperty: true,
            }))
        )
          return [];
        remaining--;

        const tag = element.tagName.toLowerCase();
        const rect = element.getBoundingClientRect();
        if (
          element !== root &&
          !rect.width &&
          !rect.height &&
          !element.children.length
        )
          return [];
        const href =
          element instanceof HTMLAnchorElement
            ? tree.publicUrl(element.href)
            : undefined;
        const lazySrc =
          element instanceof HTMLImageElement ? element.dataset.src : undefined;
        const src = tree.publicUrl(
          element instanceof HTMLImageElement
            ? element.currentSrc ||
                element.src ||
                (lazySrc && URL.canParse(lazySrc, document.baseURI)
                  ? new URL(lazySrc, document.baseURI).href
                  : undefined)
            : undefined
        );
        const svgReference =
          tag === "svg"
            ? (element.querySelector("use")?.getAttribute("href") ??
              element.querySelector("use")?.getAttribute("xlink:href") ??
              undefined)
            : undefined;
        const labelledBy = (element.getAttribute("aria-labelledby") || "")
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent?.trim())
          .filter(Boolean)
          .join(" ");
        const label =
          element.getAttribute("aria-label") ??
          (labelledBy || undefined) ??
          (element instanceof HTMLInputElement
            ? element.labels?.[0]?.textContent
            : undefined) ??
          element.getAttribute("alt") ??
          element.getAttribute("title") ??
          element.getAttribute("placeholder") ??
          element.querySelector("svg title")?.textContent ??
          (tag === "svg"
            ? element.querySelector("title")?.textContent
            : undefined) ??
          undefined;
        const text = (
          element.matches(
            "a, button, summary, h1, h2, h3, h4, h5, h6, [role=heading]"
          )
            ? (element as HTMLElement).innerText
            : Array.from(element.childNodes)
                .filter((node) => node.nodeType === Node.TEXT_NODE)
                .map((node) => node.textContent)
                .join(" ")
        )
          ?.replace(/\s+/g, " ")
          .trim()
          .slice(0, 300);
        const input =
          element instanceof HTMLInputElement && element.type !== "hidden"
            ? {
                type: element.type,
                name: element.name,
                action: tree.publicUrl(element.form?.action),
                method: element.form?.method,
              }
            : undefined;
        const open =
          element instanceof HTMLDetailsElement
            ? element.open
            : element.hasAttribute("aria-expanded")
              ? element.getAttribute("aria-expanded") === "true"
              : undefined;
        const children =
          tag === "svg"
            ? []
            : Array.from(element.children).flatMap((child) => tree.read(child));
        const group =
          element === root ||
          element.matches(
            "nav, section, ul, ol, details, form, [role=navigation]"
          ) ||
          children.length > 1 ||
          (children.length > 0 &&
            (style.position === "sticky" ||
              style.position === "fixed" ||
              style.backgroundColor !== "rgba(0, 0, 0, 0)"));
        const asset =
          tag === "svg" || tag === "img" || style.backgroundImage !== "none";
        if (
          !group &&
          !asset &&
          !href &&
          !label &&
          !text &&
          !input &&
          open === undefined
        )
          return children;
        return [
          {
            tag,
            href,
            src,
            label: label?.trim().slice(0, 160) || undefined,
            text: text || undefined,
            bounds: [
              rect.x + scrollX,
              rect.y + scrollY,
              rect.width,
              rect.height,
            ].map(Math.round),
            input,
            svgReference: svgReference?.slice(0, 240),
            open,
            controls: element.getAttribute("aria-controls") || undefined,
            style: {
              color: style.color,
              backgroundColor: style.backgroundColor,
              ...(style.backgroundImage !== "none" &&
              !style.backgroundImage.includes("data:")
                ? { backgroundImage: style.backgroundImage }
                : {}),
              ...(group
                ? {
                    display: style.display,
                    position: style.position,
                    columns: style.gridTemplateColumns,
                    direction: style.flexDirection,
                    gap: style.gap,
                    padding: style.padding,
                    maxWidth: style.maxWidth,
                  }
                : {}),
              ...(asset ? { objectFit: style.objectFit } : {}),
            },
            children: children.length ? children : undefined,
          },
        ];
      },
    };
    return tree.read(root)[0];
  });
}

async function readLinks(
  region: Locator,
  {
    hidden = false,
    visual = false,
    previouslyVisible,
    remember = false,
  }: {
    hidden?: boolean;
    visual?: boolean;
    previouslyVisible?: JSHandle<WeakSet<HTMLAnchorElement>>;
    remember?: boolean;
  } = {}
) {
  return region.evaluateAll(
    (roots, { hidden, visual, previouslyVisible, remember }) =>
      Array.from(
        roots[0]?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []
      ).flatMap((link) => {
        const href = link.getAttribute("href")?.trim();
        if (
          !href ||
          href === "#" ||
          !/^(https?:|mailto:|tel:)/i.test(link.href)
        )
          return [];
        const bounds = link.getBoundingClientRect();
        const hiddenAncestor = link.closest('[aria-hidden="true"]');
        let visible =
          link.getClientRects().length > 0 &&
          bounds.right > 0 &&
          bounds.left < innerWidth &&
          link.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }) &&
          !link.closest("[inert]") &&
          (!hiddenAncestor || (visual && hiddenAncestor.contains(roots[0])));
        // Keep links below the fold in normal page flow. A fixed drawer
        // outside the viewport can't be reached by scrolling the document.
        if (visible && (bounds.bottom <= 0 || bounds.top >= innerHeight)) {
          for (
            let parent: Element | null = link;
            parent;
            parent = parent.parentElement
          ) {
            if (getComputedStyle(parent).position !== "fixed") continue;
            visible = false;
            break;
          }
        }
        if (visible === hidden) return [];
        if (remember) {
          previouslyVisible?.add(link);
          return [];
        }
        if (previouslyVisible?.has(link)) return [];
        const label = (
          link.getAttribute("aria-label") ||
          (hidden ? link.textContent : link.innerText) ||
          link.querySelector("img[alt]")?.getAttribute("alt") ||
          link.querySelector("svg title")?.textContent ||
          link.getAttribute("title") ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim();
        const group = link.closest("nav, [role=navigation], section, details");
        const groupLabel =
          group?.getAttribute("aria-label") ??
          group?.querySelector(":scope > :is(h2, h3, h4, summary)")
            ?.textContent;
        return [
          {
            href: link.href,
            label: label.slice(0, 160) || undefined,
            group: groupLabel?.trim().slice(0, 100) || undefined,
          },
        ];
      }),
    { hidden, visual, previouslyVisible, remember }
  );
}

async function headerRoots(page: Page) {
  const landmarks = await page
    .locator(headerSelector)
    .filter({ visible: true })
    .all();
  const roots = [];
  let hasSemanticRoot = false;
  for (const landmark of landmarks) {
    const kind = await landmark.evaluate((element) => {
      const kind = element.matches('header, [role="banner"]')
        ? "semantic"
        : "custom";
      const main = element.closest("main, [role=main]");
      if (!main) return kind;
      // Some sites wrap the whole page, including its global header, in main.
      const heading = main.querySelector("h1");
      if (!heading || element.contains(heading)) return;
      const { top, width, height } = element.getBoundingClientRect();
      const precedesHeading =
        element.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING;
      if (
        precedesHeading &&
        top < 160 &&
        width >= innerWidth * 0.8 &&
        height <= 260 &&
        element.querySelectorAll("a[href], button, [role=button]").length > 1
      )
        return kind;
    });
    if (kind) roots.push(landmark);
    if (kind === "semantic") hasSemanticRoot = true;
    if (roots.length === 4) break;
  }
  if (hasSemanticRoot) return roots;
  // Custom headers can split utility and primary navigation into separate rows.
  const navigation = page
    .locator(
      `${navigationSelector}, [id*="header" i], [class*="header" i], [data-testid*="header" i]`
    )
    .or(page.getByRole("button", { name: menuLabel }))
    .filter({ visible: true })
    .locator(
      "xpath=ancestor-or-self::*[self::div or self::section or self::nav]"
    );
  const indices = await navigation.evaluateAll((candidates) => {
    const content =
      document.querySelector(
        'nav[aria-label*="breadcrumb" i], [role="navigation"][aria-label*="breadcrumb" i], h1'
      ) ?? document.querySelector("main, [role=main]");
    const selected: Element[] = [];
    const indices: number[] = [];
    for (const [index, element] of candidates.entries()) {
      const { top, bottom, width, height } = element.getBoundingClientRect();
      if (
        element.closest("footer, [role=contentinfo]") ||
        selected.some((root) => root.contains(element)) ||
        top < -1 ||
        top >= 160 ||
        bottom > 260 ||
        width < innerWidth * 0.8 ||
        height < 20 ||
        (content &&
          (element.contains(content) ||
            !(
              element.compareDocumentPosition(content) &
              Node.DOCUMENT_POSITION_FOLLOWING
            )))
      )
        continue;
      const controls = element.querySelectorAll(
        "a[href], button, [role=button]"
      );
      const visibleControls = [...controls].filter((control) => {
        const rect = control.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.left < innerWidth &&
          control.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          })
        );
      });
      if (visibleControls.length < 2) continue;
      selected.push(element);
      indices.push(index);
      if (indices.length === 4) break;
    }
    return indices;
  });
  return indices.length ? indices.map((index) => navigation.nth(index)) : roots;
}

async function chromeScreenshot(page: Page, roots: Locator[]) {
  const viewport = page.viewportSize()!;
  const boxes = (
    await Promise.all(roots.map((root) => root.boundingBox()))
  ).filter(
    (box): box is Rect =>
      box !== null && box.y < viewport.height && box.y + box.height > 0
  );
  if (!boxes.length) return;
  const y = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.y))));
  const bottom = Math.min(
    viewport.height,
    Math.ceil(Math.max(...boxes.map((box) => box.y + box.height)))
  );
  return page.screenshot({
    type: "jpeg",
    quality: 72,
    animations: "disabled",
    clip: { x: 0, y, width: viewport.width, height: bottom - y },
    timeout: 4_000,
  });
}

async function controlStyle(control: Locator) {
  return control.evaluate((element) => {
    const style = getComputedStyle(element);
    const paint = {
      read(style: CSSStyleDeclaration) {
        return {
          color: style.color,
          backgroundColor: style.backgroundColor,
          backgroundImage:
            style.backgroundImage === "none"
              ? undefined
              : style.backgroundImage.slice(0, 180),
          fontWeight: style.fontWeight,
          textDecoration: style.textDecorationLine,
          ...(style.textDecorationLine !== "none" && {
            decorationStyle: style.textDecorationStyle,
            decorationColor: style.textDecorationColor,
            decorationThickness: style.textDecorationThickness,
            underlineOffset: style.textUnderlineOffset,
          }),
          borders: [
            style.borderTop,
            style.borderRight,
            style.borderBottom,
            style.borderLeft,
          ],
          boxShadow: style.boxShadow === "none" ? undefined : style.boxShadow,
          opacity: style.opacity,
          visibility: style.visibility,
        };
      },
      pseudo(node: Element) {
        return ["::before", "::after"].flatMap((selector) => {
          const computed = getComputedStyle(node, selector);
          return computed.content === "none" || computed.content === "normal"
            ? []
            : [
                {
                  selector,
                  ...paint.read(computed),
                  width: computed.width,
                  height: computed.height,
                  transform: computed.transform,
                },
              ];
        });
      },
    };
    return {
      ...paint.read(style),
      pseudoElements: paint.pseudo(element),
      children: Array.from(element.querySelectorAll("span, strong, em, i"))
        .slice(0, 4)
        .map((node) => ({
          tag: node.tagName.toLowerCase(),
          ...paint.read(getComputedStyle(node)),
          pseudoElements: paint.pseudo(node),
        })),
      outline: style.outlineStyle === "none" ? "none" : style.outline,
      outlineOffset: style.outlineOffset,
      focusVisible: element.matches(":focus-visible"),
    };
  });
}

async function waitForControlStyles(control: Locator) {
  await control.evaluate(
    async (element) => {
      const transitions = element
        .getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSTransition);
      if (transitions.length)
        await Promise.race([
          Promise.allSettled(transitions.map(({ finished }) => finished)),
          new Promise((resolve) => setTimeout(resolve, 250)),
        ]);
    },
    undefined,
    { timeout: 750 }
  );
}

async function sampleLinks(
  page: Page,
  roots: Locator[],
  hover: boolean,
  limit: number,
  perRow = false
) {
  const samples = [];
  for (const root of roots) {
    const links = root.locator("a[href]").filter({ visible: true });
    const candidates = await links.all();
    const rows = await links.evaluateAll((elements) => {
      const centers: number[] = [];
      return elements.flatMap((element, index) => {
        const link = element as HTMLAnchorElement;
        if (!link.innerText.trim() || !/^https?:/.test(link.href)) return [];
        const rect = element.getBoundingClientRect();
        if (
          rect.bottom <= 0 ||
          rect.top >= innerHeight ||
          rect.right <= 0 ||
          rect.left >= innerWidth
        )
          return [];
        const center = rect.y + rect.height / 2;
        let row = centers.findIndex((value) => Math.abs(value - center) <= 12);
        if (row < 0) row = centers.push(center) - 1;
        return [{ index, row, rowY: Math.round(centers[row]) }];
      });
    });
    const counts = new Map<number, number>();
    const selected = perRow
      ? rows.flatMap(({ index, row, rowY }) => {
          const count = counts.get(row) ?? 0;
          counts.set(row, count + 1);
          return count < 2 ? [{ link: candidates[index], rowY }] : [];
        })
      : candidates.slice(0, 12).map((link) => ({ link, rowY: undefined }));
    for (const { link, rowY } of selected) {
      const identity = await link.evaluate((element: HTMLAnchorElement) => ({
        href: element.href,
        label: (
          element.innerText.trim() ||
          element.getAttribute("aria-label") ||
          ""
        ).slice(0, 100),
      }));
      if (!identity.label || !/^https?:/.test(identity.href)) continue;
      const sample: {
        label: string;
        href: string;
        rowY?: number;
        rest: Awaited<ReturnType<typeof controlStyle>>;
        hover?: Awaited<ReturnType<typeof controlStyle>>;
        focus?: Awaited<ReturnType<typeof controlStyle>>;
        unavailable: string[];
      } = {
        ...identity,
        rowY,
        rest: await controlStyle(link),
        unavailable: [],
      };
      try {
        if (hover) {
          await link.hover({ timeout: 750 });
          await waitForControlStyles(link);
          sample.hover = await controlStyle(link);
        } else {
          await link.hover({ trial: true, timeout: 750 });
        }
      } catch {
        sample.unavailable.push(
          hover ? "hover obstructed or link moved" : "link obstructed or moved"
        );
      }
      await page.mouse.move(0, 0);
      if (!sample.unavailable.length) {
        // Keyboard input establishes the focus-visible modality without activating a link.
        await page.keyboard.press("Tab");
        await link.focus({ timeout: 750 }).catch(() => {});
        await waitForControlStyles(link).catch(() => {});
        const focus = await controlStyle(link);
        if (focus.focusVisible) sample.focus = focus;
        else sample.unavailable.push("keyboard focus could not be observed");
        await link.evaluate((element: HTMLElement) => element.blur());
      } else {
        sample.unavailable.push(
          "keyboard focus not sampled on obstructed link"
        );
      }
      samples.push(sample);
      if (samples.length >= limit) return samples;
    }
  }
  return samples;
}

export async function captureButtonStates(page: Page) {
  const buttons = page
    .locator(
      ':is(a[href], button, [role="button"], input:is([type="button"], [type="submit"], [type="reset"])):not(a *, :disabled, [aria-disabled="true"], [inert] *)'
    )
    .filter({ visible: true });
  const candidates = await buttons.evaluateAll(
    (elements, headerLandmarks) =>
      elements.flatMap((element, index) => {
        const bounds = element.getBoundingClientRect();
        if (
          bounds.right <= 0 ||
          bounds.left >= innerWidth ||
          bounds.bottom <= 0 ||
          bounds.top >= innerHeight * 2
        )
          return [];
        const tag = element.tagName.toLowerCase();
        if (tag === "a" && element.getAttribute("role") !== "button") {
          const className = (element.getAttribute("class") ?? "").replace(
            /([a-z0-9])([A-Z])/g,
            "$1-$2"
          );
          const namedButton =
            /(?:^|[\s_-])(?:button|btn|cta)(?:$|[\s_-])/i.test(className);
          const style = getComputedStyle(element);
          const hasPadding =
            parseFloat(style.paddingTop) + parseFloat(style.paddingBottom) >
              0 &&
            parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) > 0;
          const hasSurface =
            style.backgroundColor !== "rgba(0, 0, 0, 0)" ||
            style.backgroundImage !== "none" ||
            [style.borderTopWidth, style.borderBottomWidth].every(
              (width) => parseFloat(width) > 0
            );
          if (!namedButton && !(hasPadding && hasSurface)) return [];
        }
        const label = (
          element.getAttribute("aria-label") ||
          (element instanceof HTMLInputElement
            ? element.value
            : (element as HTMLElement).innerText) ||
          element.getAttribute("title") ||
          ""
        )
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 100);
        if (!label) return [];
        const region = element.closest(headerLandmarks)
          ? "header"
          : element.closest('footer, [role="contentinfo"]')
            ? "footer"
            : "body";
        return [
          {
            index,
            label,
            region,
            tag,
            bounds: [
              bounds.x + scrollX,
              bounds.y + scrollY,
              bounds.width,
              bounds.height,
            ].map(Math.round),
          },
        ];
      }),
    headerLandmarks
  );
  const labelsByRegionAndKind = new Map<string, Set<string>>();
  const samples = [];
  for (const { index, ...identity } of candidates) {
    const group = `${identity.region}:${identity.tag === "a" ? "link" : "control"}`;
    const labels = labelsByRegionAndKind.get(group) ?? new Set();
    const label = identity.label.toLowerCase();
    if (labels.has(label) || labels.size >= 6) continue;
    labels.add(label);
    labelsByRegionAndKind.set(group, labels);
    const button = buttons.nth(index);
    try {
      await page.mouse.move(0, 0);
      const rest = await controlStyle(button);
      await button.hover({ timeout: 750 });
      await waitForControlStyles(button);
      samples.push({ ...identity, rest, hover: await controlStyle(button) });
    } catch {
      samples.push({
        ...identity,
        unavailable: "hover obstructed or button moved",
      });
    }
  }
  if (samples.length) {
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  }
  return samples;
}

async function waitForDisclosureLinks(
  read: () => ReturnType<typeof readLinks>
) {
  const deadline = performance.now() + 1_200;
  let links = await read();
  let signature = JSON.stringify(links);
  let stableSince = performance.now();
  while (performance.now() < deadline) {
    if (links.length && performance.now() - stableSince >= 150) break;
    await new Promise((done) => setTimeout(done, 50));
    links = await read();
    const nextSignature = JSON.stringify(links);
    if (nextSignature !== signature) {
      signature = nextSignature;
      stableSince = performance.now();
    }
  }
  return links;
}

async function sampleDisclosures(
  page: Page,
  roots: Locator[],
  region: "header" | "footer",
  hover: boolean
) {
  const samples = [];
  let expandedScreenshot: Buffer | undefined;
  for (const root of roots) {
    const disclosures = root.locator(
      region === "footer"
        ? "details > summary:first-child, button, [role=button], a[aria-expanded]"
        : "details > summary:first-child, :is(button, [role=button], a)[aria-expanded]"
    );
    const controls = (
      region === "header"
        ? disclosures
            .or(root.getByRole("button", { name: menuLabel }))
            .or(
              root
                .locator("button, [role=button]")
                .filter({ hasText: menuLabel })
            )
        : disclosures
    ).filter({ visible: true });
    for (const control of (await controls.all()).slice(
      0,
      region === "header" ? 16 : 14
    )) {
      const state = await control.evaluate((element) => {
        const details = element.matches("summary")
          ? element.closest("details")
          : null;
        const label = (
          element.getAttribute("aria-label") ||
          (element as HTMLElement).innerText ||
          element.getAttribute("title") ||
          element.querySelector("img[alt]")?.getAttribute("alt") ||
          element.querySelector("svg title")?.textContent ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim();
        return {
          label: label.slice(0, 140),
          native: Boolean(details),
          open:
            details?.open ?? element.getAttribute("aria-expanded") === "true",
          controls: element
            .getAttribute("aria-controls")
            ?.trim()
            .split(/\s+/)[0],
          inForm: Boolean(element.closest("form")),
          hasExpanded:
            Boolean(details) || element.hasAttribute("aria-expanded"),
          adjacentLinks: Boolean(
            element.nextElementSibling?.querySelector("a[href]")
          ),
        };
      });
      if (
        state.inForm ||
        /\b(search|cart|bag|sign[ -]?in|log[ -]?in|checkout|order (?:now|online|pickup))\b/i.test(
          region === "header" ? state.label : ""
        ) ||
        (region === "footer" &&
          !state.native &&
          !state.controls &&
          !state.adjacentLinks)
      )
        continue;
      const panel = state.native
        ? control.locator("..")
        : state.controls
          ? page.locator(`[id=${JSON.stringify(state.controls)}]`).first()
          : state.adjacentLinks
            ? control.locator("xpath=following-sibling::*[1]")
            : root;
      const expanded = state.native
        ? panel.and(page.locator("details[open]"))
        : control.and(page.locator('[aria-expanded="true"]'));
      const linkScope =
        panel === root && region === "header" ? page.locator("body") : panel;
      const previouslyVisible = await page.evaluateHandle(
        () => new WeakSet<HTMLAnchorElement>()
      );
      const revealedLinks = () => readLinks(linkScope, { previouslyVisible });
      // A no-content response leaves the source document loaded in Chromium.
      const stopNavigation = (route: Route) =>
        route.request().isNavigationRequest()
          ? route.fulfill({ status: 204 })
          : route.fallback();
      const context = page.context();
      let clicked = false;
      let hovered = false;
      try {
        await readLinks(linkScope, { previouslyVisible, remember: true });
        // Even a button with aria-expanded can have a fallback destination.
        await context.route("**/*", stopNavigation);
        if (!state.open && !state.native && region === "header" && hover) {
          await control.hover({ timeout: 750 });
          hovered = true;
          await expanded
            .waitFor({ state: "visible", timeout: 400 })
            .catch(() => {});
        }
        if (
          !state.open &&
          !(await expanded.isVisible()) &&
          !(await revealedLinks()).length
        ) {
          await control.click({ timeout: 900, noWaitAfter: true });
          clicked = true;
        }
        const links = await waitForDisclosureLinks(
          panel === root && !state.open ? revealedLinks : () => readLinks(panel)
        );
        if (!(await expanded.isVisible()) && !links.length)
          throw new Error("No open panel or newly visible links");
        const content = await readRegion(panel);
        samples.push({
          label: state.label,
          content,
          links,
          ...(links.length
            ? {}
            : {
                unavailable:
                  "No visible navigation links appeared after expansion",
              }),
        });
        if (region === "header" && links.length && !expandedScreenshot) {
          expandedScreenshot =
            (panel === root
              ? undefined
              : await chromeScreenshot(page, [root, panel]).catch(
                  () => undefined
                )) ??
            (await page
              .screenshot({
                type: "jpeg",
                quality: 72,
                animations: "disabled",
                timeout: 4_000,
              })
              .catch(() => undefined));
        }
      } catch {
        samples.push({
          label: state.label,
          unavailable:
            "control obstructed or expanded content did not become observable",
        });
      } finally {
        try {
          if (clicked) {
            await page.keyboard.press("Escape").catch(() => {});
            const close = page
              .getByRole("button", {
                name: /^close (?:mobile )?(?:menu|navigation)$/i,
              })
              .filter({ visible: true })
              .first();
            if (region === "header" && (await close.count()))
              await close
                .click({ timeout: 750, noWaitAfter: true })
                .catch(() => {});
            else if (
              (await expanded.isVisible()) ||
              (!state.hasExpanded &&
                (await revealedLinks().catch(() => [])).length)
            )
              await control
                .click({ timeout: 750, noWaitAfter: true })
                .catch(() => {});
          }
          if (hovered) await page.mouse.move(0, 0);
        } finally {
          await context.unroute("**/*", stopNavigation);
          await previouslyVisible.dispose();
        }
      }
    }
  }
  return { samples, expandedScreenshot };
}

async function headerPositions(roots: Locator[]) {
  return Promise.all(
    roots.map((root) =>
      root
        .evaluate(
          (element) => {
            const pinned = Array.from(element.querySelectorAll("*")).flatMap(
              (child) => {
                const { position } = getComputedStyle(child);
                if (
                  !["sticky", "fixed"].includes(position) ||
                  !child.checkVisibility()
                )
                  return [];
                const { y, height } = child.getBoundingClientRect();
                return [
                  {
                    tag: child.tagName.toLowerCase(),
                    position,
                    y: Math.round(y),
                    height: Math.round(height),
                  },
                ];
              }
            );
            return {
              y: Math.round(element.getBoundingClientRect().y),
              pinned: pinned.slice(0, 8),
            };
          },
          undefined,
          { timeout: 1_000 }
        )
        .catch(() => undefined)
    )
  );
}

async function hasVisibleModal(page: Page) {
  return (
    (await page
      .locator('dialog[open], [role="dialog"][aria-modal="true"]')
      .filter({ visible: true })
      .count()) > 0
  );
}

function isAriaHidden(root: Locator) {
  return root.evaluate((element) =>
    Boolean(element.closest('[aria-hidden="true"]'))
  );
}

export async function captureHeader(
  page: Page,
  hover: boolean,
  sampleInteractions: boolean
) {
  let roots = await headerRoots(page);
  // Location content can render before a separate global navigation hydrates.
  const deadline = Date.now() + 5_000;
  while (!roots.length && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, 250));
    roots = await headerRoots(page);
  }
  const notes: string[] = [];
  if (await hasVisibleModal(page))
    notes.push("A modal overlay was visible during header capture.");
  if (!roots.length) {
    notes.push(
      "No visible global header landmark or top navigation was identified."
    );
    return { data: { notes } };
  }
  const rows = (await Promise.all(roots.map(readRegion))).filter(
    (row) => row !== undefined
  );
  const links = (
    await Promise.all(roots.map((root) => readLinks(root, { visual: true })))
  ).flat();
  if ((await Promise.all(roots.map(isAriaHidden))).some(Boolean))
    notes.push("Visually present header rows were marked aria-hidden.");
  const top = await headerPositions(roots);
  const screenshot = await chromeScreenshot(page, roots).catch(() => undefined);
  if (!screenshot) notes.push("Header screenshot unavailable.");
  const scrolledTo = await page.evaluate(() => {
    window.scrollTo({ top: innerHeight, behavior: "instant" });
    return scrollY;
  });
  const scrolled = await headerPositions(roots);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  const linkStates = sampleInteractions
    ? await sampleLinks(page, roots, hover, 12, true)
    : [];
  const { samples: disclosures, expandedScreenshot } = sampleInteractions
    ? await sampleDisclosures(page, roots, "header", hover)
    : { samples: [], expandedScreenshot: undefined };
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  return {
    data: {
      rows,
      links,
      linkStates,
      disclosures,
      stickySample: {
        scrolledTo,
        top,
        scrolled,
      },
      notes,
    },
    screenshot,
    expandedScreenshot,
  };
}

export async function captureFooter(
  page: Page,
  footer: Locator,
  hover: boolean,
  sampleInteractions: boolean
) {
  if (!(await footer.count())) {
    return {
      notes: ["No visible global footer could be identified after scrolling."],
    };
  }
  try {
    await footer.scrollIntoViewIfNeeded({ timeout: 4_000 });
  } catch {
    return {
      notes: [
        "The footer was identified but moved or was unavailable when scrolled into view.",
      ],
    };
  }
  const tree = await readRegion(footer);
  const [links, hiddenLinks] = await Promise.all([
    readLinks(footer, { visual: true }),
    readLinks(footer, { hidden: true, visual: true }),
  ]);
  const notes: string[] = [];
  if (await hasVisibleModal(page))
    notes.push("A modal overlay was visible during footer capture.");
  if (await isAriaHidden(footer))
    notes.push("The visually present footer was marked aria-hidden.");
  const screenshot = await footer
    .screenshot({
      type: "jpeg",
      quality: 72,
      animations: "disabled",
      timeout: 4_000,
    })
    .catch(() => undefined);
  const linkStates = sampleInteractions
    ? await sampleLinks(page, [footer], hover, 3)
    : [];
  const disclosures = sampleInteractions
    ? (await sampleDisclosures(page, [footer], "footer", hover)).samples
    : [];
  if (!screenshot) notes.push("Footer screenshot unavailable.");
  return {
    tree,
    links,
    hiddenLinks,
    screenshot,
    linkStates,
    disclosures,
    notes,
  };
}
