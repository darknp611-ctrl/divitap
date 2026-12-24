import { localDay } from './day';
import type { PayerContribution } from './ledger';
import { currencyExponent, parseMajorToMinorStrict } from './money';
import type { SplitShare } from './splits';

export interface ImportedCsvExpense {
  readonly rowNumber: number;
  readonly dateIso: string;
  readonly description: string;
  readonly category: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly payers: readonly PayerContribution[];
  readonly splits: readonly SplitShare[];
}

export interface CsvImportResult {
  readonly participantNames: readonly string[];
  readonly expenses: readonly ImportedCsvExpense[];
  readonly warnings: readonly string[];
}

export interface CsvRecord {
  /** Line in the file where the record starts, counted from 1. */
  readonly line: number;
  readonly cols: readonly string[];
}

/** Splits CSV text into records, without the blank ones. */
export function readCsvRecords(input: string): CsvRecord[] {
  const clean = input.replace(/^\uFEFF/, '');
  const records: CsvRecord[] = [];
  let line = 1;
  let startLine = 1;
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) records.push({ line: startLine, cols: row });
      row = [];
      field = '';
      line += 1;
      startLine = line;
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) records.push({ line: startLine, cols: row });
  return records;
}

export interface NetShare {
  readonly name: string;
  readonly netMinor: number;
}

/**
 * Turns each person's net (paid minus share; adds up to 0, not all 0) back into who paid and who owes.
 * With several payers the file does not say who paid what, so only what is still owed is kept (`reduced`).
 */
export function contributionsFromNets(
  amountMinor: number,
  nets: readonly NetShare[]
): { amountMinor: number; payers: PayerContribution[]; splits: SplitShare[]; reduced: boolean } {
  // Typical export: one payer has +(cost - their share), everyone else has -(their share).
  const main = nets.reduce((best, n) => (n.netMinor > best.netMinor ? n : best));
  const splits = nets
    .map((n) => ({ participantId: n.name, shareMinor: (n === main ? amountMinor : 0) - n.netMinor }))
    .filter((s) => s.shareMinor !== 0);
  if (splits.every((s) => s.shareMinor > 0)) {
    return { amountMinor, payers: [{ participantId: main.name, paidMinor: amountMinor }], splits, reduced: false };
  }
  const payers = nets.filter((n) => n.netMinor > 0).map((n) => ({ participantId: n.name, paidMinor: n.netMinor }));
  const total = payers.reduce((acc, p) => acc + p.paidMinor, 0);
  return {
    amountMinor: total,
    payers,
    splits: nets.filter((n) => n.netMinor < 0).map((n) => ({ participantId: n.name, shareMinor: -n.netMinor })),
    reduced: total !== amountMinor,
  };
}

/**
 * Parses standard multi-column CSV exports from expense apps (`Date,Description,Category,Cost,Currency,<Names...>`)
 * into zero-sum integer minor-unit payer contributions and split shares.
 */
export function parseExpenseCsv(
  csvText: string,
  fallbackCurrency = 'USD'
): CsvImportResult {
  const rows = readCsvRecords(csvText).map((r) => r.cols);
  if (rows.length < 2) {
    return {
      participantNames: [],
      expenses: [],
      warnings: ['CSV does not contain a header row and at least one data row.'],
    };
  }

  const header = rows[0];
  const findCol = (names: readonly string[]) =>
    header.findIndex((h) => names.includes(h.toLowerCase()));

  const dateIdx = findCol(['date']);
  const descIdx = findCol(['description']);
  const catIdx = findCol(['category']);
  const costIdx = findCol(['cost', 'amount']);
  const currIdx = findCol(['currency']);

  if (descIdx < 0 || costIdx < 0) {
    return {
      participantNames: [],
      expenses: [],
      warnings: ['Missing required Description or Cost header columns.'],
    };
  }

  const fixedIndices = new Set(
    [dateIdx, descIdx, catIdx, costIdx, currIdx].filter((idx) => idx >= 0)
  );
  const participantCols = header
    .map((name, idx) => ({ name: name.trim(), idx }))
    .filter((c) => !fixedIndices.has(c.idx) && c.name.length > 0);

  if (participantCols.length === 0) {
    return {
      participantNames: [],
      expenses: [],
      warnings: ['No participant balance columns found in CSV header.'],
    };
  }

  const expenses: ImportedCsvExpense[] = [];
  const warnings: string[] = [];

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const description = cols[descIdx] ?? '';
    if (!description || description.toLowerCase() === 'total balance') {
      continue;
    }

    const currencyRaw = (currIdx >= 0 ? cols[currIdx] : '') || fallbackCurrency;
    const currency = currencyRaw.trim().toUpperCase().slice(0, 3) || 'USD';
    const exponent = currencyExponent(currency);

    const costRaw = cols[costIdx] ?? '';
    const amountMinor = parseMajorToMinorStrict(costRaw, exponent);
    if (amountMinor === null || amountMinor <= 0) {
      warnings.push(`Row ${r + 1}: invalid positive cost "${costRaw}", skipped.`);
      continue;
    }
    const dateIso = (dateIdx >= 0 ? cols[dateIdx] : '') || localDay(Date.now());
    if (Number.isNaN(Date.parse(dateIso))) {
      warnings.push(`Row ${r + 1}: unreadable date "${dateIso}", skipped. Use YYYY-MM-DD.`);
      continue;
    }
    const category = (catIdx >= 0 ? cols[catIdx] : '') || 'General';

    const netByParticipant: Array<{ name: string; netMinor: number }> = [];
    let invalidColumn = false;
    for (const p of participantCols) {
      const rawVal = cols[p.idx] ?? '0';
      const val = rawVal === '' ? 0 : parseMajorToMinorStrict(rawVal, exponent);
      if (val === null) {
        warnings.push(`Row ${r + 1}: invalid amount "${rawVal}" for ${p.name}, skipped.`);
        invalidColumn = true;
        break;
      }
      netByParticipant.push({ name: p.name, netMinor: val });
    }
    if (invalidColumn) continue;

    const netSum = netByParticipant.reduce((acc, item) => acc + item.netMinor, 0);
    if (netSum !== 0) {
      warnings.push(`Row ${r + 1}: participant columns sum to ${netSum}, expected 0; skipped.`);
      continue;
    }

    if (netByParticipant.every((n) => n.netMinor === 0)) {
      warnings.push(`Row ${r + 1}: all participant columns are 0; skipped.`);
      continue;
    }
    const { reduced, ...money } = contributionsFromNets(amountMinor, netByParticipant);
    if (reduced) {
      warnings.push(`Row ${r + 1}: several people paid, so only what is still owed was imported, not the full cost.`);
    }
    expenses.push({ rowNumber: r + 1, dateIso, description, category, currency, ...money });
  }

  return {
    participantNames: participantCols.map((c) => c.name),
    expenses,
    warnings,
  };
}
