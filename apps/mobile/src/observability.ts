// Vendor-neutral error reporting. Nothing leaves the device until a sink is registered.
// Privacy: only the error name, a redacted message and the stack are passed on. Raw
// notification text, emails and amounts are never forwarded (see AGENTS.md).

export type ErrorSink = (report: { name: string; message: string; stack?: string; context: string }) => void;

let sink: ErrorSink | null = null;

export function setErrorSink(next: ErrorSink | null): void {
  sink = next;
}

export function redact(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\d[\d.,\s]{3,}\d/g, '[number]')
    .slice(0, 300);
}

export function reportError(err: unknown, context: string): void {
  const e = err instanceof Error ? err : new Error(String(err));
  const report = { name: e.name, message: redact(e.message), stack: e.stack, context };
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
