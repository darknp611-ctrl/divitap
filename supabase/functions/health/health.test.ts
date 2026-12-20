import { describe, expect, it } from 'vitest';
import { handler } from './index';

describe('health function', () => {
  it('answers {ok:true} with 200 and no caching', async () => {
    const res = handler(new Request('https://example.test/health'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
