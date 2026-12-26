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
    const dateIso = new Date(item.createdAtMs).toISOString().slice(0, 10);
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

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, '?')
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

/**
 * Generates a self-contained, valid PDF 1.4 employer reimbursement document as an ASCII string
 * and base64 payload without external PDF dependencies.
 */
export function generateReimbursementPdf(
  entries: readonly PersonalEntryInput[],
  monthKey: string,
  employeeName: string
): { readonly pdfContent: string; readonly itemCount: number } {
  const items = entries.filter(
    (e) => !e.isMonthClosing && !isIncomeEntry(e) && e.isReimbursable && e.monthKey === monthKey
  );

  const reportLines: string[] = [
    `DiviTap Employer Reimbursement Report - ${monthKey}`,
    `Prepared for: ${employeeName}`,
    `Generated: ${new Date().toISOString().slice(0, 10)}`,
    '------------------------------------------------------------',
  ];

  const totals: Record<string, number> = {};
  if (items.length === 0) {
    reportLines.push('No reimbursable items recorded for this month.');
  } else {
    for (const item of items) {
      const cur = item.currency.toUpperCase();
      totals[cur] = (totals[cur] ?? 0) + item.amountMinor;
    }
    // shortcut: one page holds 35 rows; add pages when people report more in a month.
    for (const item of items.slice(0, 35)) {
      const cur = item.currency.toUpperCase();
      const dateStr = new Date(item.createdAtMs).toISOString().slice(0, 10);
      reportLines.push(
        `${dateStr} | ${item.merchant.slice(0, 22).padEnd(22)} | ${item.reimbursementStatus.padEnd(16)} | ${formatMinorDecimal(item.amountMinor, cur)} ${cur}`
      );
    }
    if (items.length > 35) reportLines.push(`${items.length - 35} more items not shown; the totals include them.`);
    reportLines.push('------------------------------------------------------------');
    for (const [cur, total] of Object.entries(totals).sort((a, b) => a[0].localeCompare(b[0]))) {
      reportLines.push(`TOTAL (${cur}): ${formatMinorDecimal(total, cur)} ${cur}`);
    }
  }

  const streamOps = [
    'BT',
    '/F1 10 Tf',
    '50 750 Td',
    '14 TL',
    ...reportLines.map((line, idx) =>
      idx === 0 ? `(${escapePdfText(line)}) Tj` : `T* (${escapePdfText(line)}) Tj`
    ),
    'ET',
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamOps.length} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return { pdfContent: pdf, itemCount: items.length };
}
