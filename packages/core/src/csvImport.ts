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

function parseCsvRows(input: string): string[][] {
  const clean = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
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
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

/**
 * Parses standard multi-column CSV exports from expense apps (`Date,Description,Category,Cost,Currency,<Names...>`)
 * into zero-sum integer minor-unit payer contributions and split shares.
 */
export function parseExpenseCsv(
  csvText: string,
  fallbackCurrency = 'USD'
): CsvImportResult {
  const rows = parseCsvRows(csvText);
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
    const dateIso = (dateIdx >= 0 ? cols[dateIdx] : '') || new Date().toISOString().slice(0, 10);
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

    // Reconstruct positive payer contributions + non-negative shares preserving every net balance:
    // If netSum == 0, let payers contribute `cost` proportionally to positive net creditors,
    // and assign shares so `paid - share == netMinor`.
    const positives = netByParticipant.filter((n) => n.netMinor > 0);
    const negatives = netByParticipant.filter((n) => n.netMinor < 0);
    const totalPositive = positives.reduce((acc, p) => acc + p.netMinor, 0);

    if (totalPositive === 0) {
      warnings.push(`Row ${r + 1}: all participant columns are 0; skipped.`);
      continue;
    }

    // Choose primary payer = person with largest positive net balance, or allocate across positives.
    // Typical expense-app export: single payer has +(cost - theirShare), debtors have -(theirShare).
    const primaryPayer = positives.slice().sort((a, b) => b.netMinor - a.netMinor)[0];
    const payers: PayerContribution[] = [{ participantId: primaryPayer.name, paidMinor: amountMinor }];
    const splits: SplitShare[] = netByParticipant
      .map((n) => {
        const paid = n.name === primaryPayer.name ? amountMinor : 0;
        const shareMinor = paid - n.netMinor;
        return { participantId: n.name, shareMinor };
      })
      .filter((s) => s.shareMinor !== 0);

    const shareSum = splits.reduce((acc, s) => acc + s.shareMinor, 0);
    if (shareSum !== amountMinor || splits.some((s) => s.shareMinor < 0) || negatives.length === 0) {
      // Fallback for multi-payer rows where a non-primary creditor exists
      const multiPayers: PayerContribution[] = [];
      const multiSplits: SplitShare[] = [];
      for (const n of netByParticipant) {
        if (n.netMinor > 0) {
          multiPayers.push({ participantId: n.name, paidMinor: n.netMinor });
        } else if (n.netMinor < 0) {
          multiSplits.push({ participantId: n.name, shareMinor: -n.netMinor });
        }
      }
      const multiTotal = multiPayers.reduce((acc, p) => acc + p.paidMinor, 0);
      if (multiTotal !== amountMinor) {
        warnings.push(`Row ${r + 1}: several people paid, so only what is still owed was imported, not the full cost.`);
      }
      expenses.push({
        rowNumber: r + 1,
        dateIso,
        description,
        category,
        amountMinor: multiTotal,
        currency,
        payers: multiPayers,
        splits: multiSplits,
      });
      continue;
    }

    expenses.push({
      rowNumber: r + 1,
      dateIso,
      description,
      category,
      amountMinor,
      currency,
      payers,
      splits,
    });
  }

  return {
    participantNames: participantCols.map((c) => c.name),
    expenses,
    warnings,
  };
}
