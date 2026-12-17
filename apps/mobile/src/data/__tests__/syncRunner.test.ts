import { describe, expect, it } from 'vitest';
import { nextSyncDelayMs } from '@divitap/core';
import { createSyncRunner, type SyncRunResult } from '../syncRunner';

function harness(results: SyncRunResult[]) {
  let t = 0;
  let runs = 0;
  const timers: { fn: () => void; at: number }[] = [];
  let release: (() => void) | null = null;
  const runner = createSyncRunner({
    run: () => {
      runs += 1;
      const r = results.shift() ?? { transient: 0 };
      return new Promise((resolve) => {
        release = () => resolve(r);
      });
    },
    now: () => t,
    setTimer: (fn, ms) => timers.push({ fn, at: t + ms }),
    clearTimer: () => timers.splice(0),
    rand: () => 0.5,
  });
  const finish = async (p: Promise<void>) => {
    release?.();
    await p;
  };
  return { runner, runs: () => runs, timers, finish, advance: (ms: number) => (t += ms) };
}

describe('sync backoff', () => {
  it('grows, caps at 30 minutes, and stays within the jitter', () => {
    expect(nextSyncDelayMs(0)).toBe(0);
    expect(nextSyncDelayMs(1, () => 0.5)).toBe(30_000);
    expect(nextSyncDelayMs(2, () => 0.5)).toBe(60_000);
    expect(nextSyncDelayMs(20, () => 0.5)).toBe(30 * 60_000);
    expect(nextSyncDelayMs(20, () => 1)).toBeLessThanOrEqual(36 * 60_000);
    expect(nextSyncDelayMs(1, () => 0)).toBeGreaterThanOrEqual(24_000);
  });
});

describe('sync runner', () => {
  it('never overlaps runs, and folds requests made during a run into one follow-up', async () => {
    const h = harness([{ transient: 0 }, { transient: 0 }]);
    const a = h.runner.request();
    const b = h.runner.request(true);
    const c = h.runner.request();
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(h.runs()).toBe(1);
    await h.finish(a);
    // The follow-up started on its own once the first run ended: one more, not two.
    expect(h.runs()).toBe(2);
    await h.finish(Promise.resolve());
    expect(h.runs()).toBe(2);
  });

  it('counts only transient failures, and a success resets the count', async () => {
    const h = harness([{ transient: 0 }, { transient: 2 }, { transient: 0 }]);
    await h.finish(h.runner.request());
    expect(h.runner.failures()).toBe(0);
    await h.finish(h.runner.request());
    expect(h.runner.failures()).toBe(1);
    expect(h.timers).toHaveLength(1);
    // Within the wait an automatic request does not run; "Sync now" does.
    await h.runner.request();
    expect(h.runs()).toBe(2);
    await h.finish(h.runner.request(true));
    expect(h.runs()).toBe(3);
    expect(h.runner.failures()).toBe(0);
  });

  it('drops the retry timer in the background and re-arms it in the foreground', async () => {
    const h = harness([{ transient: 1 }]);
    await h.finish(h.runner.request());
    expect(h.timers).toHaveLength(1);
    h.runner.pause();
    expect(h.timers).toHaveLength(0);
    h.runner.resume();
    expect(h.timers).toHaveLength(1);
  });
});
