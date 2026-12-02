export type FooterGeometry = {
  height: number;
  landmarks: { label: string; x: number; y: number }[];
};

type SourceFooterElement = {
  tag: string;
  label?: string;
  text?: string;
  bounds: number[];
  children?: SourceFooterElement[];
};

export function sourceFooterLayout(footer?: SourceFooterElement) {
  if (!footer) return;
  const [left, top, width, height] = footer.bounds;
  const children = (element: SourceFooterElement) =>
    (element.children ?? []).filter(
      ({ bounds }) => bounds[2] > 0 && bounds[3] > 0
    );
  let rows = children(footer);
  while (rows.length === 1 && children(rows[0]).length)
    rows = children(rows[0]);
  const stacked =
    rows.length > 1 &&
    rows.every(
      (row, index) =>
        !index ||
        row.bounds[1] >=
          rows[index - 1].bounds[1] + rows[index - 1].bounds[3] - 2
    )
      ? rows
      : [footer];
  const labels = (element: SourceFooterElement): string[] => {
    const label = element.label || element.text;
    return [
      ...(label && /^(?:h[1-6]|summary|nav|button)$/.test(element.tag)
        ? [label]
        : []),
      ...children(element).flatMap(labels),
    ];
  };
  return {
    width,
    height,
    rows: stacked.slice(0, 12).map((row) => ({
      x: row.bounds[0] - left,
      y: row.bounds[1] - top,
      width: row.bounds[2],
      height: row.bounds[3],
      labels: [...new Set(labels(row))].slice(0, 20),
    })),
  };
}

export function measureFooter(footer: Element): FooterGeometry {
  const bounds = footer.getBoundingClientRect();
  const landmarks = Array.from(
    footer.querySelectorAll(
      'h1, h2, h3, h4, h5, h6, [role="heading"], summary, nav[aria-label], [role="navigation"][aria-label], small, p'
    )
  ).flatMap((element) => {
    const rect = element.getBoundingClientRect();
    if (
      !rect.width ||
      !rect.height ||
      !element.checkVisibility({
        visibilityProperty: true,
        opacityProperty: true,
      })
    )
      return [];
    const text = (
      element.getAttribute("aria-label") ||
      (element as HTMLElement).innerText ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim();
    if (!text || (element.matches("p, small") && !/©|copyright/i.test(text)))
      return [];
    return [
      {
        label: text.replace(/©.*/, "©").toLowerCase(),
        x: Math.round(rect.x - bounds.x),
        y: Math.round(rect.y - bounds.y),
      },
    ];
  });
  return { height: Math.round(bounds.height), landmarks };
}

export function compareFooterGeometry(
  reference: FooterGeometry,
  candidate: FooterGeometry
) {
  const heightDelta = candidate.height - reference.height;
  const heightTolerance = Math.max(8, Math.round(reference.height * 0.1));
  const remaining = [...candidate.landmarks];
  const rows = reference.landmarks.map((row) => {
    const index = remaining.findIndex(({ label }) => label === row.label);
    const actual = index < 0 ? undefined : remaining.splice(index, 1)[0];
    const tolerance = 24;
    const xDelta = actual && actual.x - row.x;
    const yDelta = actual && actual.y - row.y;
    return {
      label: row.label,
      xDelta,
      yDelta,
      matches:
        xDelta !== undefined &&
        yDelta !== undefined &&
        Math.abs(xDelta) <= tolerance &&
        Math.abs(yDelta) <= tolerance,
    };
  });
  return {
    heightDelta,
    heightMatches: Math.abs(heightDelta) <= heightTolerance,
    rows,
  };
}
