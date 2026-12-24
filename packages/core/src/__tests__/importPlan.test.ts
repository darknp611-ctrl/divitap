import { describe, expect, it } from 'vitest';
import { readImportFile, planImport, suggestSelf, type ImportContext } from '../importPlan';

const ME = 'me-id';
const base: ImportContext = {
  selfId: ME,
  selfColumn: 'Avery',
  homeCurrency: 'CAD',
  friends: [],
  group: null,
  existing: [],
  picks: {},
  keepLikelyRepeats: false,
};
const GROUP_CSV = `Date,Description,Category,Cost,Currency,Avery,Sam,Jo
2025-03-01,Dinner,Food,30.00,CAD,20.00,-10.00,-10.00
2025-03-02,Sam paid Avery,Payment,10.00,CAD,-10.00,10.00,0.00

2025-03-31,Total balance, , ,CAD,10.00,0.00,-10.00`;
const TWO_CSV = `Date,Description,Category,Cost,Currency,Avery,Sam
2025-03-01,Dinner,Food,30.00,CAD,15.00,-15.00`;

function plan(csv: string, over: Partial<ImportContext> = {}) {
  const file = readImportFile(csv, 'CAD');
  return { file, plan: planImport(file, { ...base, ...over }) };
}

describe('import limits', () => {
  it('stops before the server would refuse more than 200 new people', () => {
    const list = (n: number) => 'Name,Balance,Currency\n' + Array.from({ length: n }, (_, i) => `Person ${i},1.00,CAD`).join('\n');
    expect(plan(list(200)).plan.blockers).toEqual([]);
    expect(plan(list(201)).plan.blockers).toEqual([{ code: 'tooManyPeople' }]);
  });
});

describe('readImportFile', () => {
  it('reads expenses, payments as settlements, and keeps the total row out', () => {
    const f = readImportFile(GROUP_CSV, 'CAD');
    expect(f.errors).toEqual([]);
    expect(f.people.map((p) => p.name)).toEqual(['Avery', 'Sam', 'Jo']);
    expect(f.rows.map((r) => [r.kind, r.amountMinor])).toEqual([['EXPENSE', 3000], ['SETTLEMENT', 1000]]);
    expect(f.totalsMatch).toBe(true);
  });
  it('reads "Settle all balances" between two people as a payment, whatever its category', () => {
    const row = (what: string, nets: string) => `Date,Description,Category,Cost,Currency,Avery,Sam,Jo\n2025-03-02,${what},General,10.00,CAD,${nets}`;
    const read = (what: string, nets: string) => readImportFile(row(what, nets), 'CAD').rows.map((r) => [r.kind, r.category, r.amountMinor]);
    expect(read('Settle all balances', '-10.00,10.00,0.00')).toEqual([['SETTLEMENT', null, 1000]]);
    expect(read('Settle all balances', '10.00,-5.00,-5.00')).toEqual([['EXPENSE', 'General', 1000]]);
    expect(read('Lunch', '-10.00,10.00,0.00')).toEqual([['EXPENSE', 'General', 1000]]);
  });
  it('notices when the total row does not match the rows', () => {
    expect(readImportFile(GROUP_CSV.replace('CAD,10.00,0.00,-10.00', 'CAD,99.00,0.00,-99.00'), 'CAD').totalsMatch).toBe(false);
    expect(readImportFile(TWO_CSV, 'CAD').totalsMatch).toBeNull();
  });
  it('reports every bad row by its line in the file', () => {
    const f = readImportFile(
      `Date,Description,Cost,Currency,Avery,Sam
2025-03-01,Good,10.00,CAD,5.00,-5.00
nonsense,Bad date,10.00,CAD,5.00,-5.00
2025-03-01,Bad cost,ten,CAD,5.00,-5.00
2025-03-01,Bad sum,10.00,CAD,5.00,-4.00
2025-03-01,Bad currency,10.00,DOLLARS,5.00,-5.00
2025-03-01,,10.00,CAD,5.00,-5.00`,
      'CAD'
    );
    expect(f.errors.map((e) => [e.line, e.code])).toEqual([
      [3, 'date'], [4, 'amount'], [5, 'sum'], [6, 'currency'], [7, 'description'],
    ]);
  });
  it('counts file lines correctly after a blank line and a quoted line break', () => {
    const f = readImportFile(`Date,Description,Cost,Currency,Avery,Sam\n\n2025-03-01,"two\nlines",1.00,CAD,0.50,-0.50\nx,Bad,1.00,CAD,0.50,-0.50`, 'CAD');
    expect(f.errors).toEqual([{ line: 5, code: 'date' }]);
  });
  it('reads a plain list of balances', () => {
    const f = readImportFile(`Name,Email,Balance,Currency\nSam,sam@example.com,12.50,CAD\nJo,,-3.00,CAD\nZed,,0,CAD`, 'CAD');
    expect(f.shape).toBe('balances');
    expect(f.errors).toEqual([]);
    expect(f.rows.map((r) => [r.person, r.amountMinor, r.net])).toEqual([['Sam', 1250, 1250], ['Jo', 300, -300]]);
  });
  it('refuses a file without the needed columns, an empty one, and one that is too long', () => {
    expect(readImportFile('a,b\n1,2', 'CAD').errors[0].code).toBe('columns');
    expect(readImportFile('', 'CAD').errors[0].code).toBe('columns');
    const long = TWO_CSV + '\n2025-03-01,Dinner,Food,30.00,CAD,15.00,-15.00'.repeat(2000);
    expect(readImportFile(long, 'CAD').errors[0].code).toBe('tooMany');
  });
  it('refuses two people with the same column name', () => {
    expect(readImportFile(TWO_CSV.replace('Avery,Sam', 'Sam,sam'), 'CAD').errors[0].code).toBe('sameName');
  });
});

describe('suggestSelf', () => {
  it('preselects on a name match, "you", or the first name, and otherwise asks', () => {
    const f = readImportFile(GROUP_CSV, 'CAD');
    expect(suggestSelf(f, 'avery')).toBe('Avery');
    expect(suggestSelf(f, 'Avery Lee')).toBe('Avery');
    expect(suggestSelf(f, 'Robin')).toBeNull();
  });
});

describe('planImport', () => {
  it('puts three or more people in a new group with placeholders, and every entry adds up', () => {
    const { plan: p } = plan(GROUP_CSV);
    expect(p.blockers).toEqual([]);
    expect(p.newGroup).toBe(true);
    expect(p.newPeople).toEqual(['Sam', 'Jo']);
    expect(p.entries).toHaveLength(2);
    for (const e of p.entries) {
      expect(e.payers.reduce((a, x) => a + x.paidMinor, 0)).toBe(e.amountMinor);
      expect(e.splits.reduce((a, x) => a + x.shareMinor, 0)).toBe(e.amountMinor);
      expect(e.scope).toBe('group');
    }
    const settle = p.entries[1];
    expect([settle.kind, settle.payers[0].person, settle.splits[0].person]).toEqual(['SETTLEMENT', 'Sam', 'Avery']);
  });
  it('puts two people on the friend balance, matching the friend by exact name', () => {
    const { plan: p } = plan(TWO_CSV, { friends: [{ id: 'f1', name: ' sam ', email: null }] });
    expect(p.newGroup).toBe(false);
    expect(p.newPeople).toEqual([]);
    expect(p.matched).toEqual({ Sam: 'f1' });
    expect(p.entries[0].scope).toBe('friend');
  });
  it('matches by email before name', () => {
    const csv = `Name,Email,Balance,Currency\nSam,sam@example.com,12.50,CAD`;
    const friends = [{ id: 'f1', name: 'Sam', email: null }, { id: 'f2', name: 'Samuel', email: 'SAM@example.com' }];
    expect(plan(csv, { friends, selfColumn: null }).plan.matched).toEqual({ Sam: 'f2' });
  });
  it('asks when two friends share the name, then follows the pick', () => {
    const friends = [{ id: 'f1', name: 'Sam', email: null }, { id: 'f2', name: 'Sam', email: null }];
    expect(plan(TWO_CSV, { friends }).plan.blockers).toEqual([{ code: 'pickPerson', person: 'Sam', options: ['f1', 'f2'] }]);
    expect(plan(TWO_CSV, { friends, picks: { Sam: 'f2' } }).plan.matched).toEqual({ Sam: 'f2' });
    expect(plan(TWO_CSV, { friends, picks: { Sam: 'new' } }).plan.newPeople).toEqual(['Sam']);
  });
  it('blocks until the own column is chosen, and when any row is bad', () => {
    expect(plan(TWO_CSV, { selfColumn: null }).plan.blockers).toEqual([{ code: 'pickSelf' }]);
    const bad = plan(TWO_CSV + '\nx,Bad,Food,1.00,CAD,0.50,-0.50').plan;
    expect(bad.blockers).toEqual([{ code: 'badRows' }]);
    expect(bad.entries).toEqual([]);
  });
  it('turns balances into one opening entry each, in the right direction', () => {
    const { plan: p } = plan(`Name,Balance,Currency\nSam,12.50,CAD\nJo,-3.00,CAD`, { selfColumn: null });
    expect(p.entries.map((e) => [e.payers[0].person, e.splits[0].person, e.amountMinor])).toEqual([[null, 'Sam', 1250], ['Jo', null, 300]]);
  });
  it('skips exact repeats, and importing the same file again adds nothing', () => {
    const friends = [{ id: 'f1', name: 'Sam', email: null }];
    const first = plan(TWO_CSV, { friends }).plan;
    const existing = first.entries.map((e) => ({ key: e.key, date: e.dateIso, amountMinor: e.amountMinor, description: e.description, currency: e.currency }));
    const again = plan(TWO_CSV, { friends, existing }).plan;
    expect([again.entries.length, again.exactRepeats]).toEqual([0, 1]);
    expect(again.blockers).toEqual([{ code: 'nothingNew' }]);
  });
  it('keeps two equal rows of one file apart', () => {
    const { plan: p } = plan(TWO_CSV + '\n2025-03-01,Dinner,Food,30.00,CAD,15.00,-15.00');
    expect(new Set(p.entries.map((e) => e.key)).size).toBe(2);
  });
  it('leaves likely repeats out unless asked to keep them', () => {
    const existing = [{ key: 'typed-by-hand', date: '2025-03-01', amountMinor: 3000, description: 'dinner', currency: 'CAD' }];
    const out = plan(TWO_CSV, { existing }).plan;
    expect([out.entries.length, out.likelyRepeats]).toEqual([0, 1]);
    expect(plan(TWO_CSV, { existing, keepLikelyRepeats: true }).plan.entries).toHaveLength(1);
  });
  it('marks other currencies as not converted', () => {
    const { plan: p } = plan(TWO_CSV.replace('CAD', 'EUR'));
    expect(p.entries[0].baseCurrency).toBeNull();
    expect(p.foreignRows).toBe(1);
  });
  it('matches members of a chosen group and adds only the missing people', () => {
    const existingGroup = { id: 'g1', members: [{ id: ME, name: 'Avery' }, { id: 'm1', name: 'Sam' }], currency: 'CAD' };
    const { plan: p } = plan(GROUP_CSV, { group: existingGroup });
    expect([p.newGroup, p.matched, p.newPeople]).toEqual([false, { Sam: 'm1' }, ['Jo']]);
  });
  it('blocks a group that would pass 50 people', () => {
    const members = Array.from({ length: 49 }, (_, i) => ({ id: `m${i}`, name: `P${i}` }));
    expect(plan(GROUP_CSV, { group: { id: 'g1', currency: 'CAD', members } }).plan.blockers).toEqual([{ code: 'groupFull' }]);
  });
});
