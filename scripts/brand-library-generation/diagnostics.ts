import { closeSync, openSync, writeSync } from "node:fs";

type DiagnosticValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | DiagnosticValue[]
  | { [key: string]: DiagnosticValue };

export type Diagnostic = (
  event: string,
  fields?: Record<string, DiagnosticValue>
) => void;

export function openRunLog(path: string) {
  const fd = openSync(path, "wx", 0o600);
  const record: Diagnostic = (event, fields) => {
    const details = fields && JSON.stringify(fields);
    writeSync(
      fd,
      `${new Date().toISOString()} ${event}${details ? " " + details : ""}\n`
    );
  };
  return { record, close: () => closeSync(fd) };
}
