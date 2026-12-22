/** Turns a quoted exchange rate (home currency per 1 unit of the foreign currency) into integer micros. Null if unusable. */
export function rateToMicros(rate: number): number | null {
  if (!Number.isFinite(rate) || rate <= 0) return null;
  const micros = Math.round(rate * 1_000_000);
  return Number.isSafeInteger(micros) && micros >= 1 ? micros : null;
}

/** Reads a typed rate such as "1.5" or "1,085" into integer micros, without floats. Null if unusable. */
export function parseRateToMicros(text: string): number | null {
  const m = /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(text.trim());
  if (!m) return null;
  const micros = Number(m[1]) * 1_000_000 + Number((m[2] ?? '').padEnd(6, '0'));
  return micros > 0 ? micros : null;
}

/** 1_085_000 -> "1.085" */
export function formatRateMicros(micros: number): string {
  const fraction = String(micros % 1_000_000).padStart(6, '0').replace(/0+$/, '');
  return `${Math.floor(micros / 1_000_000)}${fraction ? `.${fraction}` : ''}`;
}
