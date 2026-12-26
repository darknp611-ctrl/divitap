import { describe, expect, it, vi } from 'vitest';
import { fetchRateMicros } from '../fxRates';

const ok = (body: unknown) => vi.fn(async () => ({ ok: true, json: async () => body }) as Response);

describe('fetchRateMicros', () => {
  it('asks only for the two codes and returns integer micros', async () => {
    const f = ok([{ base: 'USD', quote: 'CAD', rate: 1.3712 }]);
    expect(await fetchRateMicros('USD', 'CAD', f as unknown as typeof fetch)).toBe(1_371_200);
    expect((f.mock.calls[0] as unknown[])[0]).toBe('https://api.frankfurter.dev/v2/rates?base=USD&quotes=CAD');
  });
  it('returns null for bad codes, same currency, failures and junk', async () => {
    const never = vi.fn();
    expect(await fetchRateMicros('usd', 'CAD', never as unknown as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('USD', 'USD', never as unknown as typeof fetch)).toBeNull();
    expect(never).not.toHaveBeenCalled();
    expect(await fetchRateMicros('USD', 'CAD', (async () => ({ ok: false }) as Response) as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('USD', 'CAD', ok([{ quote: 'CAD', rate: 'x' }]) as unknown as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('USD', 'CAD', (async () => { throw new Error('offline'); }) as typeof fetch)).toBeNull();
  });
  it('does not take the rate of another currency', async () => {
    expect(await fetchRateMicros('AED', 'KWD', ok([{ quote: 'USD', rate: 0.27 }]) as unknown as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('AED', 'KWD', ok([{ quote: 'KWD', rate: 0.0836 }]) as unknown as typeof fetch)).toBe(83_600);
  });
});
