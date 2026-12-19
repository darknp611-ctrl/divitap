import { describe, expect, it, vi } from 'vitest';
import { fetchRateMicros } from '../fxRates';

const ok = (body: unknown) => vi.fn(async () => ({ ok: true, json: async () => body }) as Response);

describe('fetchRateMicros', () => {
  it('asks only for the two codes and returns integer micros', async () => {
    const f = ok({ rates: { CAD: 1.3712 } });
    expect(await fetchRateMicros('USD', 'CAD', f as unknown as typeof fetch)).toBe(1_371_200);
    expect((f.mock.calls[0] as unknown[])[0]).toBe('https://api.frankfurter.dev/v1/latest?base=USD&symbols=CAD');
  });
  it('returns null for bad codes, same currency, failures and junk', async () => {
    const never = vi.fn();
    expect(await fetchRateMicros('usd', 'CAD', never as unknown as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('USD', 'USD', never as unknown as typeof fetch)).toBeNull();
    expect(never).not.toHaveBeenCalled();
    expect(await fetchRateMicros('USD', 'CAD', (async () => ({ ok: false }) as Response) as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('USD', 'CAD', ok({ rates: { CAD: 'x' } }) as unknown as typeof fetch)).toBeNull();
    expect(await fetchRateMicros('USD', 'CAD', (async () => { throw new Error('offline'); }) as typeof fetch)).toBeNull();
  });
});
