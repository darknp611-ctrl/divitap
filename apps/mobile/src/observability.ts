// Vendor-neutral error reporting. Nothing leaves the device until a sink is registered.
// Privacy: only the error name, a redacted message and the stack are passed on. Raw
// notification text, emails and amounts are never forwarded (see AGENTS.md).

export type ErrorSink = (report: { name: string; message: string; stack?: string; context: string }) => void;

import { makeErrorId } from '@divitap/core';

let sink: ErrorSink | null = null;
const recent: string[] = [];
let lastErrorId: string | null = null;

/** Keeps the last few non-sensitive lines for the bug report. Callers pass context labels, never user data. */
export function recordLog(line: string): void {
  recent.push(line.slice(0, 200));
  if (recent.length > 20) recent.shift();
}

export function getRecentLogs(): readonly string[] {
  return recent;
}

export function getLastErrorId(): string | null {
  return lastErrorId;
}

export function setErrorSink(next: ErrorSink | null): void {
  sink = next;
}

export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\d[\d.,\s]*\d/g, '[number]')
    .slice(0, 300);
}

export function reportError(err: unknown, context: string): void {
  const e = err instanceof Error ? err : new Error(String(err));
  lastErrorId = makeErrorId(new Date());
  recordLog(`${context}: ${e.name} ${lastErrorId}`);
  // Keep the frames only: the first lines of a stack repeat the raw message.
  const stack = e.stack?.split('\n').filter((l) => /^\s*at /.test(l)).join('\n');
  const report = { name: e.name, message: redact(e.message), stack, context };
  if (__DEV__) console.error(`[DiviTap] ${context}:`, e);
  try {
    sink?.(report);
  } catch {
    // A broken reporter must never crash the app.
  }
}

export function installGlobalErrorHandler(): void {
  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: Error, fatal?: boolean) => void; setGlobalHandler(h: (e: Error, fatal?: boolean) => void): void } }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => {
    reportError(e, fatal ? 'fatal' : 'uncaught');
    previous(e, fatal);
  });
}
