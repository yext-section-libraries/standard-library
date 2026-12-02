type Entry = {
  tag: string;
  text?: string;
  bounds: number[];
  style: { font?: string[] };
};

type Capture = {
  entries: Entry[];
  header: { rows?: ({ bounds: number[] } | undefined)[] };
  footer?: { bounds: number[] };
};

const genericAlternatives = new Map([
  ["arial", "Arimo"],
  ["helvetica", "Arimo"],
  ["helvetica neue", "Arimo"],
  ["times new roman", "Tinos"],
  ["courier new", "Cousine"],
  ["serif", "Noto Serif"],
  ["sans-serif", "Source Sans 3"],
  ["system-ui", "Source Sans 3"],
  ["monospace", "IBM Plex Mono"],
]);

function families(stack: string) {
  return stack
    .split(",")
    .map((part) => part.trim().replace(/^['"]|['"]$/g, ""));
}

function representative(entries: Entry[], tags: string[]) {
  const samples = new Map<
    string,
    { stack: string; weight: number; count: number }
  >();
  for (const entry of entries) {
    const font = entry.style.font;
    if (!entry.text || !tags.includes(entry.tag) || !font?.[0]) continue;
    const source = families(font[0])[0].toLowerCase();
    const sample = samples.get(source) ?? {
      stack: font[0],
      weight: Number(font[2]),
      count: 0,
    };
    sample.count++;
    samples.set(source, sample);
  }
  return [...samples.values()].sort((a, b) => b.count - a.count)[0];
}

export function sourceThemeFonts(
  captures: Capture[],
  registeredFonts: string[]
): Record<string, string> {
  const registered = new Map(
    registeredFonts.map((name) => [name.toLowerCase(), name])
  );
  const main = captures.flatMap(({ entries, header, footer }) => {
    const top = Math.max(
      0,
      ...(header.rows ?? []).flatMap((row) =>
        row ? [row.bounds[1] + row.bounds[3]] : []
      )
    );
    return entries.filter(
      ({ bounds }) =>
        bounds[1] >= top && bounds[1] < (footer?.bounds[1] ?? Infinity)
    );
  });
  const prose =
    representative(main, ["p"]) ?? representative(main, ["address"]);
  const body = prose ?? representative(main, ["li"]);
  const headline = representative(main, ["h1"]);
  const bodyPrimary = body && families(body.stack)[0].toLowerCase();
  const displayPrimary = headline && families(headline.stack)[0].toLowerCase();
  const resolve = (stack: string, display = false) => {
    const search = families(stack).map((name) => name.toLowerCase());
    const primary = search[0];
    if (registered.has(primary)) return registered.get(primary);
    if (
      /^proxima nova(?:\s|$)/i.test(primary) &&
      registered.has("nunito sans")
    ) {
      return registered.get("nunito sans");
    }
    const explicit = search.slice(1).find((name) => registered.has(name));
    if (explicit) return registered.get(explicit);
    const hinted = search.find((name) => genericAlternatives.has(name));
    if (
      display &&
      hinted &&
      /arial|helvetica|sans-serif|system-ui/.test(hinted) &&
      registered.has("nunito")
    ) {
      return registered.get("nunito");
    }
    return registered.get(
      (genericAlternatives.get(hinted ?? "") ?? "Source Sans 3").toLowerCase()
    );
  };
  const bodyFamily =
    body &&
    resolve(
      !prose && headline && bodyPrimary === displayPrimary
        ? headline.stack
        : body.stack
    );
  const headlineFamily =
    headline &&
    (displayPrimary === bodyPrimary
      ? bodyFamily
      : resolve(headline.stack, Boolean(body && headline.weight >= 750)));
  const selected: Record<string, string> = {};
  if (bodyFamily) {
    selected.bodyFontFamily = bodyFamily;
    selected.bodySmallFontFamily = bodyFamily;
    selected.bodyLargeFontFamily = bodyFamily;
  }
  if (headlineFamily) selected.headlineFontFamily = headlineFamily;
  return selected;
}
