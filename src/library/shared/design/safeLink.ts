/** Links use browser URL parsing, rejecting executable and unknown protocols. */
export function safeLink(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    Array.from(value).some(
      (character) =>
        character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127
    )
  )
    return undefined;
  try {
    const url = new URL(value, "https://local.invalid");
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol)
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
