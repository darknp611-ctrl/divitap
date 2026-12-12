/** Wait before the next automatic sync after `failures` failed runs in a row (Design 5). */
export function nextSyncDelayMs(failures: number, rand: () => number = Math.random): number {
  if (failures <= 0) return 0;
  const base = Math.min(30_000 * 2 ** (failures - 1), 30 * 60_000);
  return Math.round(base * (0.8 + 0.4 * rand()));
}
