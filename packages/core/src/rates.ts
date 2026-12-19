/** Turns a quoted exchange rate (home currency per 1 unit of the foreign currency) into integer micros. Null if unusable. */
export function rateToMicros(rate: number): number | null {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const micros = Math.round(rate * 1_000_000);
  return Number.isSafeInteger(micros) && micros >= 1 ? micros : null;
}
