import { describe, expect, it } from 'vitest';
import { balanceTone, parseAvatar, PRESET_AVATAR_COUNT, withinLast24h } from '../homeView';

describe('balanceTone', () => {
  it('is positive when you are owed, negative when you owe, neutral at zero', () => {
    expect([1, -1, 0, -0].map(balanceTone)).toEqual(['positive', 'negative', 'neutral', 'neutral']);
  });
});

describe('withinLast24h', () => {
  const now = Date.UTC(2026, 11, 23, 12);
  const h = 3_600_000;
  it('keeps the last 24 hours, including the exact edge, and drops older items', () => {
    const at = [now, now - 23 * h, now - 24 * h, now - 24 * h - 1].map((createdAtMs) => ({ createdAtMs }));
    expect(withinLast24h(at, now)).toEqual(at.slice(0, 3));
  });
  it('keeps an item from a phone whose clock is a few minutes ahead, but not one dated tomorrow', () => {
    const soon = { createdAtMs: now + 5 * 60_000 };
    expect(withinLast24h([soon, { createdAtMs: now + 24 * h }], now)).toEqual([soon]);
  });
});

describe('parseAvatar', () => {
  it('reads a premade picture and an uploaded one', () => {
    expect(parseAvatar('preset:0')).toEqual({ kind: 'preset', index: 0 });
    expect(parseAvatar('9f0c2f2e-0000-4000-8000-000000000001/a1.jpg')).toEqual({
      kind: 'photo',
      path: '9f0c2f2e-0000-4000-8000-000000000001/a1.jpg',
    });
  });
  it('treats anything unknown as no picture', () => {
    const bad = [null, undefined, '', 'preset:', 'preset:x', `preset:${PRESET_AVATAR_COUNT}`, 'https://evil.test/a.jpg', '../a.jpg'];
    expect(bad.map((v) => parseAvatar(v))).toEqual(bad.map(() => null));
  });
});
