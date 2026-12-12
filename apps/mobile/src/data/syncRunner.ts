import { nextSyncDelayMs } from '@juvaru/core';

export interface SyncRunResult {
  /** Pushes or pulls that failed for a reason that may pass (network, server busy). Skips do not count. */
  readonly transient: number;
}

export interface SyncRunnerDeps {
  readonly run: () => Promise<SyncRunResult>;
  readonly now?: () => number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  readonly rand?: () => number;
}

/**
 * One sync at a time (Design 5): overlapping requests share the run in flight. After failed runs,
 * automatic requests wait with backoff and one timer retries; a forced request ("Sync now") skips the wait.
 */
export function createSyncRunner(deps: SyncRunnerDeps) {
  const now = deps.now ?? Date.now;
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let inFlight: Promise<void> | null = null;
  let failures = 0;
  let notBefore = 0;
  let timer: unknown = null;
  let paused = false;

  const schedule = () => {
    if (paused || timer !== null || failures === 0) return;
    timer = setTimer(() => {
      timer = null;
      void request();
    }, Math.max(0, notBefore - now()));
  };

  const request = (force = false): Promise<void> => {
    if (inFlight) return inFlight;
    if (!force && now() < notBefore) {
      schedule();
      return Promise.resolve();
    }
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    inFlight = deps
      .run()
      .then((r) => r.transient > 0)
      .catch(() => true)
      .then((failed) => {
        failures = failed ? failures + 1 : 0;
        notBefore = failed ? now() + nextSyncDelayMs(failures, deps.rand) : 0;
        schedule();
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };

  return {
    request,
    failures: () => failures,
    /** App went to the background: no timers. */
    pause() {
      paused = true;
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
    /** Back in the foreground: re-arm the retry for whatever wait is left. */
    resume() {
      paused = false;
      schedule();
    },
  };
}
