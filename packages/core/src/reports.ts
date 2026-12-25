import { localDay } from './day';
import { currencyExponent, formatMinorUnits } from './money';
import { isIncomeEntry, type PersonalEntryInput, type ReimbursementStatus } from './personal';

/** JPY has 0 decimals, KWD 3: the currency decides where the point goes. */
export function formatMinorDecimal(amountMinor: number, currency: string): string {
  return formatMinorUnits(amountMinor, currencyExponent(currency));
}

/** Quotes a cell when needed. A leading = + - @ would run as a formula in a spreadsheet, so it is made text. */
export function escapeCsvCell(raw: string): string {
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

/**
 * Generates an RFC-4180 CSV report for employer reimbursement claims using integer minor formatting.
 */
export function generateReimbursementCsv(
  entries: readonly PersonalEntryInput[],
  monthKey: string,
  statusFilter: 'all' | ReimbursementStatus = 'all'
): { readonly csv: string; readonly itemCount: number; readonly totalsByCurrency: Record<string, number> } {
  const items = entries.filter(
    (e) =>
      !e.isMonthClosing &&
      !isIncomeEntry(e) &&
      e.isReimbursable &&
      e.monthKey === monthKey &&
      (statusFilter === 'all' || e.reimbursementStatus === statusFilter)
  );

  const lines: string[] = ['Date,Month,Merchant,Category,Status,Amount,Currency'];
  const totalsByCurrency: Record<string, number> = {};

  for (const item of items) {
    const cur = item.currency.toUpperCase();
    totalsByCurrency[cur] = (totalsByCurrency[cur] ?? 0) + item.amountMinor;
    const dateIso = localDay(item.createdAtMs);
    lines.push(
      [
        escapeCsvCell(dateIso),
        escapeCsvCell(item.monthKey),
        escapeCsvCell(item.merchant),
        escapeCsvCell(item.category),
        escapeCsvCell(item.reimbursementStatus),
        escapeCsvCell(formatMinorDecimal(item.amountMinor, cur)),
        escapeCsvCell(cur),
      ].join(',')
    );
  }

  for (const [cur, total] of Object.entries(totalsByCurrency).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    lines.push(
      ['', monthKey, 'TOTAL REIMBURSABLE', '', '', formatMinorDecimal(total, cur), cur]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return {
    csv: lines.join('\n'),
    itemCount: items.length,
    totalsByCurrency,
  };
}
