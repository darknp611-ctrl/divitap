const AWAY_MS = 60_000;

/** Whether the app asks again after it was left at `leftAtMs` (null: never left). */
export function locksAgain(leftAtMs: number | null, nowMs: number): boolean {
  // A clock set back while away must not keep the app open.
  return leftAtMs !== null && (nowMs - leftAtMs >= AWAY_MS || nowMs < leftAtMs);
}
