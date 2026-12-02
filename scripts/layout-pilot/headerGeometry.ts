type HeaderItem = {
  tag: string;
  href?: string;
  text?: string;
  bounds: number[];
  children?: HeaderItem[];
};

export type HeaderLink = { href: string; text: string; bounds: number[] };

export function sourceHeaderLinkRows(items: HeaderItem[] = []) {
  const links: HeaderLink[] = [];
  function read(item: HeaderItem) {
    if (item.tag === "a" && item.href && item.text && item.bounds[2] > 0)
      links.push({ href: item.href, text: item.text, bounds: item.bounds });
    item.children?.forEach(read);
  }
  items.forEach(read);
  const rows: HeaderLink[][] = [];
  for (const link of links) {
    const [, y, , height] = link.bounds;
    if (height <= 0) continue;
    const center = y + height / 2;
    const row = rows.find(([first]) => {
      const [, firstY, , firstHeight] = first.bounds;
      return (
        Math.abs(firstY + firstHeight / 2 - center) <=
        Math.min(12, firstHeight / 2, height / 2)
      );
    });
    if (row) row.push(link);
    else rows.push([link]);
  }
  return rows.map((row) => row.sort((a, b) => a.bounds[0] - b.bounds[0]));
}

export function matchesHorizontalHeaderRow(
  hrefs: string[],
  rows: HeaderLink[][]
) {
  const known = new Set(rows.flatMap((row) => row.map(({ href }) => href)));
  const shared = new Set(hrefs.filter((href) => known.has(href)));
  if (shared.size < 2 || shared.size * 2 < hrefs.length) return false;
  return rows.some((row) => {
    const matched = row.filter(({ href }) => shared.has(href));
    return (
      new Set(matched.map(({ href }) => href)).size === shared.size &&
      matched.at(-1)!.bounds[0] > matched[0].bounds[0]
    );
  });
}
