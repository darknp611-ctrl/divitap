import { rateToMicros } from '@divitap/core';

const RATES_URL = 'https://api.frankfurter.dev/v2/rates';

/**
 * Today's reference rate (home currency per 1 foreign unit) as integer micros, or null when it cannot be had.
 * Only called when the person taps "Get today's rate": the request carries the two currency codes and nothing else.
 */
export async function fetchRateMicros(
  foreign: string,
  home: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000
): Promise<number | null> {
  if (!/^[A-Z]{3}$/.test(foreign) || !/^[A-Z]{3}$/.test(home) || foreign === home) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${RATES_URL}?base=${foreign}&quotes=${home}`, { signal: ctrl.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as readonly { quote?: unknown; rate?: unknown }[];
    const rate = body.find((r) => r.quote === home)?.rate;
    return typeof rate === 'number' ? rateToMicros(rate) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
