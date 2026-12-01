export const semanticTags = [
  "div",
  "section",
  "article",
  "aside",
  "nav",
  "header",
  "footer",
  "address",
  "ul",
  "ol",
  "li",
  "figure",
  "figcaption",
  "blockquote",
] as const;

export type SemanticTag = (typeof semanticTags)[number];

/** Restore the default element for a missing or unsupported saved container tag. */
export const normalizeContainerTag = <Props extends Record<string, unknown>>(
  props: Props,
  fallback: SemanticTag = "div",
  tags: readonly unknown[] = semanticTags
) => (tags.includes(props.as) ? props : { ...props, as: fallback });
