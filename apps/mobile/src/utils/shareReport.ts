import type { ReportDoc, ReportText } from '@divitap/core';
import * as Sharing from 'expo-sharing';
import { t, type AppLocale } from '../i18n';
import { divitapCapture } from '../native/divitapCapture';
import { newExportFile } from './shareCsv';

/** Everything a report builder needs in one language, except its data. */
export function reportWords(locale: AppLocale) {
  const w = (key: Parameters<typeof t>[1]) => t(locale, key);
  const text: ReportText = {
    total: w('chartsTotal'),
    average: w('chartsAverage'),
    biggest: w('chartsBiggest'),
    overTime: w('chartsOverTime'),
    where: w('chartsWhere'),
    who: w('chartsWho'),
    paid: w('chartsPaid'),
    share: w('chartsShare'),
    balances: w('repBalances'),
    getsBack: w('repGetsBack'),
    owes: w('repOwes'),
    settled: w('repSettled'),
    entries: w('repEntries'),
    date: w('repDate'),
    name: w('entryName'),
    category: w('repCategory'),
    paidBy: w('chartsPaidBy'),
    amount: w('bentoAmount'),
    payment: w('settleTag'),
    paidTo: w('settleRow'),
    month: w('repMonths'),
    earned: w('flowEarned'),
    spent: w('flowSpent'),
    left: w('flowLeft'),
    oneCurrency: w('chartsOneCurrency'),
  };
  return {
    text,
    monthName: (monthKey: string, form: 'short' | 'long') => {
      const [y, m] = monthKey.split('-').map(Number);
      return new Date(y, m - 1, 1).toLocaleDateString(locale, form === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' });
    },
    generated: new Date().toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' }),
  };
}

/** Paints the report as a PDF and opens the phone's share sheet. */
export async function shareReport(fileName: string, doc: ReportDoc): Promise<void> {
  const file = newExportFile(fileName);
  await divitapCapture.renderReportPdf(JSON.stringify(doc), file.uri);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName });
}
