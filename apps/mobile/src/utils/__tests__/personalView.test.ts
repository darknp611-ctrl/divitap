import { describe, expect, it } from 'vitest';
import { categoryTone, dayHeading, groupByDay, shortMonth, trailingMonthKeys } from '../personalView';

describe('personalView', () => {
  it('lists trailing months across a year boundary', () => {
    expect(trailingMonthKeys('2026-01', 3)).toEqual(['2025-11', '2025-12', '2026-01']);
    expect(trailingMonthKeys('2026-12', 3)).toEqual(['2026-10', '2026-11', '2026-12']);
  });

  it('groups by the day on the phone, newest first', () => {
    const at = (d: string) => Date.parse(d);
    const groups = groupByDay([
      { createdAtMs: at('2026-12-01T10:00:00'), n: 'a' },
      { createdAtMs: at('2026-12-03T09:00:00'), n: 'b' },
      { createdAtMs: at('2026-12-03T18:00:00'), n: 'c' },
    ]);
    expect(groups.map((g) => g.dayKey)).toEqual(['2026-12-03', '2026-12-01']);
    expect(groups[0].items.map((i) => i.n)).toEqual(['c', 'b']);
  });

  it('formats headings and months', () => {
    expect(dayHeading('2026-12-18')).toBe('Fri, Dec 18');
    expect(shortMonth('2026-10')).toBe('Oct');
  });

  it('gives known names their tone and the same colour every time for unknown ones', () => {
    const tones = Object.fromEntries(
      ['home', 'transport', 'food', 'life', 'entertainment', 'utilities', 'uncategorized'].map((k) => [k, { fill: `#${k}` }])
    );
    const extras = { mint: '#mint', indigo: '#indigo', coral: '#coral' };
    expect(categoryTone('Rent', tones, extras)).toBe('#home');
    expect(categoryTone('Shopping', tones, extras)).toBe('#coral');
    expect(categoryTone('Mystery', tones, extras)).toBe(categoryTone('mystery', tones, extras));
  });

  it('gives the demo categories ten different colours', () => {
    const tones = Object.fromEntries(
      ['home', 'transport', 'food', 'life', 'entertainment', 'utilities', 'uncategorized'].map((k) => [k, { fill: `#${k}` }])
    );
    const extras = { mint: '#mint', indigo: '#indigo', coral: '#coral' };
    const names = ['Rent', 'Groceries', 'Dining', 'Health', 'Entertainment', 'Subscriptions', 'Utilities', 'Transport', 'Shopping', 'Work'];
    expect(new Set(names.map((c) => categoryTone(c, tones, extras))).size).toBe(10);
  });
});
