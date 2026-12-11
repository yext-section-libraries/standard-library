import type { StreamDocument } from "@yext/visual-editor";

/** Read the generated theme when the browser has no saved theme for the job. */
export function readJobTheme(
  streamDocument: StreamDocument | undefined
): Record<string, unknown> {
  try {
    const theme = JSON.parse(streamDocument?.__?.theme ?? "{}");
    if (theme && typeof theme === "object" && !Array.isArray(theme)) {
      return theme;
    }
  } catch {
    return {};
  }
  return {};
}
