// Wires the existing vendor-neutral error sink (src/observability.ts) to Sentry, when a DSN
// is configured. With no DSN this is a no-op: Sentry.init is never called and no network
// request happens. Only the already-redacted { name, message, stack, context } report leaves
// the device; raw notification text, emails and amounts never reach this file (see AGENTS.md).
import * as Sentry from '@sentry/react-native';
import { setErrorSink } from './observability';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

export function installSentry(): void {
  if (!dsn) return;
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    enableAutoSessionTracking: false,
    // The defaults add their own crash handlers and breadcrumbs, which would send unredacted text.
    enableNative: false,
    defaultIntegrations: false,
    beforeBreadcrumb: () => null,
  });
  setErrorSink((report) => {
    const err = new Error(report.message);
    err.name = report.name;
    if (report.stack) err.stack = report.stack;
    Sentry.captureException(err, { tags: { context: report.context } });
  });
}
