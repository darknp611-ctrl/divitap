import { describe, expect, it } from 'vitest';
import {
  backAction,
  cleanGroupName,
  csvFileName,
  groupExpensesCsv,
  LINK_VISIBLE_MS,
  linkVisible,
  nextGroupPhotoPath,
  dayChoices,
  expenseSide,
  matchesDay,
  matchesSearch,
  groupMark,
  parseGroupLogo,
  openTotals,
  pairwiseOpenDebts,
  recordedId,
  reusableLink,
  searchCurrencies,
  settlementEntries,
  type LedgerEntry,
} from '../index';

const base = { idempotencyKey: 'k', createdBy: 'me', currency: 'CAD', exchangeRateMicros: 1_000_000, splitType: 'equal' as const, version: 1 };
const entry = (id: string, o: Partial<LedgerEntry>): LedgerEntry =>
  ({ ...base, id, kind: 'EXPENSE', description: id, amountMinor: 0, payers: [], splits: [], createdAtMs: 1, ...o }) as LedgerEntry;
/** `from` owes `to` the amount. */
const owes = (id: string, from: string, to: string, amountMinor: number, o: Partial<LedgerEntry> = {}) =>
  entry(id, { amountMinor, payers: [{ participantId: to, paidMinor: amountMinor }], splits: [{ participantId: from, shareMinor: amountMinor }], ...o });

const ME = new Set(['me']);
const SAM = new Set(['friend-sam', 'member-sam']);

describe('pairwiseOpenDebts', () => {
  it('keeps every place and currency apart and leaves out what is even', () => {
    const debts = pairwiseOpenDebts(
      [
        owes('a', 'friend-sam', 'me', 1000),
        owes('b', 'me', 'member-sam', 400, { groupId: 'home' }),
        owes('c', 'friend-sam', 'me', 500, { currency: 'JPY' }),
        owes('d', 'friend-sam', 'me', 70, { groupId: 'trip' }),
        owes('e', 'me', 'friend-sam', 70, { groupId: 'trip' }),
      ],
      ME,
      SAM
    );
    expect(debts).toEqual([
      { groupId: null, currency: 'CAD', theyOweMinor: 1000, myId: 'me', theirId: 'friend-sam' },
      { groupId: 'home', currency: 'CAD', theyOweMinor: -400, myId: 'me', theirId: 'member-sam' },
      { groupId: null, currency: 'JPY', theyOweMinor: 500, myId: 'me', theirId: 'friend-sam' },
    ]);
  });
});

describe('settlementEntries', () => {
  const make = (entries: LedgerEntry[]) => {
    let n = 0;
    return settlementEntries(pairwiseOpenDebts(entries, ME, SAM), { createdBy: 'me', description: 'Settlement', nowMs: 9, newId: () => `s${++n}` });
  };

  it('brings every place to zero, whoever owes', () => {
    const entries = [
      owes('a', 'friend-sam', 'me', 1000, { friendLinkId: 'friend-sam' }),
      owes('b', 'me', 'member-sam', 400, { groupId: 'home' }),
    ];
    const made = make(entries);
    expect(made.map((e) => [e.groupId, e.friendLinkId, e.payers[0].participantId, e.splits[0].participantId, e.amountMinor])).toEqual([
      [null, 'friend-sam', 'friend-sam', 'me', 1000],
      ['home', null, 'me', 'member-sam', 400],
    ]);
    expect(pairwiseOpenDebts([...entries, ...made], ME, SAM)).toEqual([]);
  });

  it('settles yen in yen', () => {
    expect(make([owes('a', 'friend-sam', 'me', 500, { currency: 'JPY' })])[0]).toMatchObject({ kind: 'SETTLEMENT', amountMinor: 500, currency: 'JPY', baseCurrency: 'JPY' });
  });

  it('makes nothing when nothing is owed', () => {
    expect(make([])).toEqual([]);
  });
});

describe('group CSV', () => {
  const names = (id: string) => ({ me: 'You', 'member-sam': 'Sam' })[id] ?? 'Unknown';

  it('lists payer, amount and shares, then balances per currency', () => {
    const csv = groupExpensesCsv(
      [
        entry('Dinner', {
          amountMinor: 3000,
          category: 'Food',
          createdAtMs: Date.UTC(2026, 11, 1, 12),
          payers: [{ participantId: 'me', paidMinor: 3000 }],
          splits: [{ participantId: 'me', shareMinor: 1000 }, { participantId: 'member-sam', shareMinor: 2000 }],
        }),
      ],
      ['me', 'member-sam'],
      names,
      0
    );
    expect(csv).toBe(
      [
        'Date,Type,Description,Category,Paid by,Amount,Currency,You share,Sam share',
        '2026-12-01,Expense,Dinner,Food,You,30.00,CAD,10.00,20.00',
        '',
        'Balances,Person,Status,Amount,Currency',
        ',You,gets back,20.00,CAD',
        ',Sam,owes,20.00,CAD',
      ].join('\r\n')
    );
  });

  it('makes formulas harmless and quotes commas', () => {
    const csv = groupExpensesCsv([owes('=1+1, "x"', 'me', 'member-sam', 100)], ['me', 'member-sam'], names, 0);
    expect(csv).toContain(`"'=1+1, ""x"""`);
  });

  it('shows someone who left and still has a share', () => {
    expect(groupExpensesCsv([owes('a', 'gone', 'me', 100)], ['me'], names, 0)).toContain('Unknown share');
  });

  it('is null without an active expense', () => {
    expect(groupExpensesCsv([], ['me'], names, 0)).toBeNull();
    const deleted = [owes('a', 'me', 'member-sam', 100), entry('d', { kind: 'DELETE', targetEntryId: 'a' })];
    expect(groupExpensesCsv(deleted, ['me'], names, 0)).toBeNull();
  });

  it('names the file from the group and the local day', () => {
    const day = new Date(2026, 11, 3, 23, 30);
    expect(csvFileName('  Été & Home / 2026! ', day)).toBe('ete-home-2026-expenses-2026-12-03.csv');
    expect(csvFileName('घर', day)).toBe('घर-expenses-2026-12-03.csv');
    expect(csvFileName('../..', day)).toBe('group-expenses-2026-12-03.csv');
  });
});

describe('balance link', () => {
  const day = 86_400_000;
  const link = (id: string, o = {}) => ({ id, groupId: 'home', revokedAtMs: null, createdAtMs: 0, ...o });

  it('reuses the newest link that still works on the server', () => {
    const links = [link('old', { createdAtMs: day }), link('new', { createdAtMs: 2 * day }), link('off', { createdAtMs: 3 * day, revokedAtMs: 1 }), link('other', { groupId: 'trip', createdAtMs: 4 * day })];
    expect(reusableLink(links, 'home', 5 * day)?.id).toBe('new');
    expect(reusableLink([link('a')], 'home', 30 * day)).toBeNull();
  });

  it('is shown for five minutes', () => {
    expect(linkVisible(1000, 1000 + LINK_VISIBLE_MS - 1)).toBe(true);
    expect(linkVisible(1000, 1000 + LINK_VISIBLE_MS)).toBe(false);
    expect(linkVisible(null, 1000)).toBe(false);
  });
});

describe('group name and icon', () => {
  it('trims the name and refuses an empty or long one', () => {
    expect(cleanGroupName('  Our   house ')).toBe('Our house');
    expect(cleanGroupName('   ')).toBeNull();
    expect(cleanGroupName('x'.repeat(81))).toBeNull();
  });

  it('accepts an app icon or this group’s own photo, nothing else', () => {
    expect(parseGroupLogo('g1', 'icon:3')).toEqual({ kind: 'icon', index: 3 });
    expect(parseGroupLogo('g1', 'g1/g2.jpg')).toEqual({ kind: 'photo', path: 'g1/g2.jpg' });
    for (const bad of [null, '', 'home', 'icon:999', 'g2/g2.jpg', 'g1/../x.jpg', 'https://x.test/a.jpg']) {
      expect(parseGroupLogo('g1', bad)).toBeNull();
    }
  });

  it('tells whether an expense brings me money back or I borrowed', () => {
    const me = new Set(['me', 'member-me']);
    const side = (paid: [string, number][], shares: [string, number][]) =>
      expenseSide({ payers: paid.map(([participantId, paidMinor]) => ({ participantId, paidMinor })), splits: shares.map(([participantId, shareMinor]) => ({ participantId, shareMinor })) }, me);
    expect(side([['me', 1000]], [['me', 500], ['sam', 500]])).toBe('lent');
    expect(side([['member-me', 1000]], [['sam', 1000]])).toBe('lent');
    expect(side([['sam', 1000]], [['me', 500], ['sam', 500]])).toBe('borrowed');
    expect(side([['me', 200], ['sam', 800]], [['me', 500], ['sam', 500]])).toBe('borrowed');
    expect(side([['me', 1000]], [['me', 1000]])).toBe('lent');
    expect(side([['sam', 1000]], [['sam', 500], ['kim', 500]])).toBeNull();
  });

  it('keeps the chosen colour with the icon or the letter', () => {
    expect(groupMark(3, 7)).toBe('icon:3:7');
    expect(groupMark(null, 7)).toBe('letter:7');
    expect(parseGroupLogo('g1', 'icon:3:7')).toEqual({ kind: 'icon', index: 3, color: 7 });
    expect(parseGroupLogo('g1', 'letter:7')).toEqual({ kind: 'letter', color: 7 });
    for (const bad of ['letter:10', 'letter:', 'icon:3:', 'icon:3:12', 'icon:12:1']) expect(parseGroupLogo('g1', bad)).toBeNull();
  });

  it('gives each new photo another name, so no phone keeps the old picture', () => {
    expect(nextGroupPhotoPath('g1', null)).toBe('g1/g0.jpg');
    expect(nextGroupPhotoPath('g1', 'g1/g9.jpg')).toBe('g1/g0.jpg');
    expect(nextGroupPhotoPath('g1', 'g1/g4.jpg')).toBe('g1/g5.jpg');
  });
});

describe('searchCurrencies', () => {
  const all = [
    { code: 'USD', label: 'US Dollar' },
    { code: 'CHF', label: 'Swiss Franc' },
    { code: 'CAD', label: 'Canadian' },
    { code: 'INR', label: 'Rupee' },
  ];
  it('puts codes that start with the text first, then names', () => {
    expect(searchCurrencies(all, 'c').map((c) => c.code)).toEqual(['CHF', 'CAD']);
    expect(searchCurrencies(all, ' rup ').map((c) => c.code)).toEqual(['INR']);
    expect(searchCurrencies(all, '').map((c) => c.code)).toEqual(['USD', 'CHF', 'CAD', 'INR']);
    expect(searchCurrencies(all, 'zz')).toEqual([]);
  });
});

describe('backAction', () => {
  it('goes back a screen, then out of a group, then Home, then leaves', () => {
    expect(backAction({ depth: 2, tab: null, detailOpen: true })).toBe('pop');
    expect(backAction({ depth: 1, tab: 'groups', detailOpen: true })).toBe('closeDetail');
    expect(backAction({ depth: 1, tab: 'groups', detailOpen: false })).toBe('home');
    expect(backAction({ depth: 1, tab: 'home', detailOpen: false })).toBe('exit');
    expect(backAction({ depth: 1, tab: null, detailOpen: false })).toBe('exit');
  });
});

describe('openTotals', () => {
  const debt = (groupId: string | null, currency: string, theyOweMinor: number) => ({ groupId, currency, theyOweMinor, myId: 'me', theirId: 'sam' });
  it('nets places per currency and drops what cancels out', () => {
    expect(openTotals([debt(null, 'CAD', 500), debt('g', 'CAD', -200), debt('g', 'USD', 300), debt(null, 'USD', -300)])).toEqual([{ currency: 'CAD', theyOweMinor: 300 }]);
    expect(openTotals([])).toEqual([]);
  });
});

describe('recordedId', () => {
  const members = [{ id: 'member-me', userId: 'me' }, { id: 'member-sam', userId: null }];
  it('keeps the id a debt was recorded under, so the settlement cancels it', () => {
    expect(recordedId('me', members, ['member-me', 'member-sam'])).toBe('member-me');
    expect(recordedId('member-sam', members, ['member-me', 'member-sam'])).toBe('member-sam');
  });
  it('falls back to the person\'s usual id', () => {
    expect(recordedId('me', members, [undefined, 'member-sam'])).toBe('me');
    expect(recordedId('me', [], ['someone'])).toBe('me');
  });
});

describe('finding a group expense', () => {
  const days = ['2026-12-24', '2026-12-03', '2026-02-14', '2025-12-24', '2025-12-24'];

  it('filters by year, month and day, together or alone', () => {
    const pick = (year: string | null, month: string | null, day: string | null) => days.filter((d) => matchesDay(d, { year, month, day }));
    expect(pick(null, null, null)).toEqual(days);
    expect(pick('2026', null, null)).toEqual(['2026-12-24', '2026-12-03', '2026-02-14']);
    expect(pick(null, '12', null)).toHaveLength(4);
    expect(pick('2026', '12', '24')).toEqual(['2026-12-24']);
  });

  it('offers only years, months and days that have an expense', () => {
    expect(dayChoices(days, { year: null, month: null, day: null })).toEqual({ years: ['2026', '2025'], months: ['02', '12'], days: [] });
    expect(dayChoices(days, { year: '2026', month: '12', day: '24' })).toEqual({ years: ['2026', '2025'], months: ['02', '12'], days: ['03', '24'] });
    expect(dayChoices(days, { year: '2025', month: null, day: null }).months).toEqual(['12']);
  });

  it('searches every typed word, ignoring case and accents', () => {
    const text = 'Café Lunch Food Sam 2026-12-24 $1,234.56 1234.56';
    for (const q of ['', '  ', 'cafe', 'LUNCH sam', '1234.5', '1,234', '2026-12']) expect(matchesSearch(text, q)).toBe(true);
    for (const q of ['dinner', 'lunch kim']) expect(matchesSearch(text, q)).toBe(false);
  });
});
