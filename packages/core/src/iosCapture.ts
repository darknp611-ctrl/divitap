import {
  computeFingerprint,
  ingestCapture,
  type CaptureRecord,
  type ParsedCapture,
} from './capture';
import { createMoney, currencyExponent, parseMajorToMinorStrict } from './money';

export type IosCaptureSource =
  | 'ios_shortcuts_wallet'
  | 'ios_action_button'
  | 'ios_lockscreen_widget'
  | 'ios_share_sheet'
  | 'receipt_total_scan';

export interface IosShortcutPaymentInput {
  readonly amountMinor: number;
  readonly currency: string;
  readonly merchant: string;
  readonly cardLast4?: string | null;
  readonly source: IosCaptureSource;
  readonly timestampMs: number;
}

export type TotalOnlyReceiptResult =
  | {
      readonly ok: true;
      readonly capture: ParsedCapture;
    }
  | {
      readonly ok: false;
      readonly reason: 'empty_text' | 'no_total_found';
    };

export interface IosShortcutTemplate {
  readonly id: 'wallet_transaction' | 'action_button' | 'share_sheet_receipt';
  readonly intentName: string;
  readonly deepLinkUrl: string;
  readonly titleKey: 'iosTemplateWalletTitle' | 'iosTemplateActionTitle' | 'iosTemplateShareTitle';
  readonly descKey: 'iosTemplateWalletDesc' | 'iosTemplateActionDesc' | 'iosTemplateShareDesc';
}

export const IOS_SHORTCUT_TEMPLATES: readonly IosShortcutTemplate[] = [
  {
    id: 'wallet_transaction',
    intentName: 'RecordDiviTapPaymentIntent',
    deepLinkUrl: 'divitap://capture?source=wallet',
    titleKey: 'iosTemplateWalletTitle',
    descKey: 'iosTemplateWalletDesc',
  },
  {
    id: 'action_button',
    intentName: 'RecordDiviTapPaymentIntent',
    deepLinkUrl: 'divitap://capture?source=action_button',
    titleKey: 'iosTemplateActionTitle',
    descKey: 'iosTemplateActionDesc',
  },
  {
    id: 'share_sheet_receipt',
    intentName: 'ScanDiviTapReceiptTotalIntent',
    deepLinkUrl: 'divitap://capture?source=share_sheet',
    titleKey: 'iosTemplateShareTitle',
    descKey: 'iosTemplateShareDesc',
  },
];

const TOTAL_LINE_PATTERN =
  /\b(?:grand\s+total|total\s+ttc|total\s+due|amount\s+due|balance\s+due|net\s+[àa]\s+payer|montant\s+total|total)\b/i;
const EXCLUDED_TOTAL_LINE_PATTERN = /\b(?:subtotal|sub-total|sous-total|tax|tps|tvq|gst|hst|tip)\b/i;
// Grouped thousands first, or the match stops at "1,23" in "1,234.56".
const AMOUNT = "[0-9]{1,3}(?:[ ,.'][0-9]{3})+(?:[.,][0-9]{2})?(?![0-9])|[0-9]+[.,][0-9]{2}(?![0-9])";
const RECEIPT_AMOUNT_REGEX = new RegExp(
  `(?:(CA\\$|CAD|US\\$|USD|\\$|£|GBP|€|EUR)\\s*(${AMOUNT})|(${AMOUNT})\\s*(€|EUR|£|GBP|\\$\\s*CAD|CAD|\\$|USD))`,
  'i'
);
/** Many receipts print the total without a currency sign. */
const BARE_TOTAL_REGEX = new RegExp(`\\btotal\\b[^0-9]*(${AMOUNT})\\s*$`, 'i');

/** "1.234,56", "1,234.56" and "1'234.56" -> "1234.56". */
function normalizeAmount(raw: string): string {
  const cents = /[.,]([0-9]{2})$/.exec(raw);
  const whole = (cents ? raw.slice(0, -3) : raw).replace(/[^0-9]/g, '');
  return cents ? `${whole}.${cents[1]}` : whole;
}

function resolveReceiptCurrency(token: string, fullText: string, fallback: string): string {
  const upper = token.trim().toUpperCase();
  if (upper === 'CA$' || upper === 'CAD' || upper === '$ CAD') return 'CAD';
  if (upper === 'US$' || upper === 'USD') return 'USD';
  if (upper === '€' || upper === 'EUR') return 'EUR';
  if (upper === '£' || upper === 'GBP') return 'GBP';
  if (upper === '$') {
    if (/\bCAD\b/i.test(fullText)) return 'CAD';
    return fallback.trim().toUpperCase() || 'USD';
  }
  return fallback.trim().toUpperCase() || 'USD';
}

function extractReceiptAmount(
  line: string,
  fullText: string,
  fallbackCurrency: string
): { amountMinor: number; currency: string } | null {
  const m = line.match(RECEIPT_AMOUNT_REGEX);
  const bare = m ? null : BARE_TOTAL_REGEX.exec(line);
  if (!m && !bare) return null;
  const rawAmount = normalizeAmount(m?.[2] ?? m?.[3] ?? bare?.[1] ?? '');
  const rawCurr = m?.[1] ?? m?.[4] ?? '$';
  const currency = resolveReceiptCurrency(rawCurr, fullText, fallbackCurrency);
  const amountMinor = parseMajorToMinorStrict(rawAmount, currencyExponent(currency));
  if (amountMinor === null || amountMinor <= 0) return null;
  return { amountMinor, currency };
}

function extractReceiptMerchant(lines: readonly string[]): string {
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length < 2 || line.length > 48) continue;
    if (/^\d[\d\s\-/:.,]+$/.test(line)) continue;
    if (TOTAL_LINE_PATTERN.test(line) || EXCLUDED_TOTAL_LINE_PATTERN.test(line)) continue;
    if (/^(?:receipt|reçu|date|card|visa|mastercard|thank you|merci)/i.test(line)) continue;
    if (RECEIPT_AMOUNT_REGEX.test(line)) continue;
    return line.replace(/\s+/g, ' ');
  }
  return 'Receipt Merchant';
}

/**
 * Parses on-device receipt text (from Apple Vision OCR or Share Sheet) strictly for
 * the total amount, currency, merchant, and optional card last4. Never stores or
 * returns the raw receipt text.
 */
export function parseTotalOnlyReceiptText(
  rawText: string,
  options?: {
    readonly sourcePackage?: IosCaptureSource;
    readonly timestampMs?: number;
    readonly fallbackCurrency?: string;
  }
): TotalOnlyReceiptResult {
  const cleaned = rawText.trim();
  if (!cleaned) {
    return { ok: false, reason: 'empty_text' };
  }

  const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fallbackCurrency = options?.fallbackCurrency ?? 'USD';

  let bestTotal: { amountMinor: number; currency: string; confidence: number } | null = null;

  // First pass: explicit total lines (excluding subtotal/tax lines).
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i];
    if (TOTAL_LINE_PATTERN.test(line) && !EXCLUDED_TOTAL_LINE_PATTERN.test(line)) {
      const parsed = extractReceiptAmount(line, cleaned, fallbackCurrency);
      if (parsed) {
        bestTotal = { ...parsed, confidence: 0.92 };
        break;
      }
      // Handle "TOTAL" on one line and the amount on the immediate next line.
      if (i + 1 < lines.length) {
        const nextParsed = extractReceiptAmount(lines[i + 1], cleaned, fallbackCurrency);
        if (nextParsed) {
          bestTotal = { ...nextParsed, confidence: 0.88 };
          break;
        }
      }
    }
  }

  // Fallback: largest positive monetary amount on the receipt.
  if (!bestTotal) {
    for (const line of lines) {
      const parsed = extractReceiptAmount(line, cleaned, fallbackCurrency);
      if (parsed && (!bestTotal || parsed.amountMinor > bestTotal.amountMinor)) {
        bestTotal = { ...parsed, confidence: 0.72 };
      }
    }
  }

  if (!bestTotal) {
    return { ok: false, reason: 'no_total_found' };
  }

  const merchant = extractReceiptMerchant(lines);
  const last4Match = cleaned.match(/(?:•{2,4}|\*|ending in|card|carte)\s*(\d{4})\b/i);
  const cardLast4 = last4Match ? last4Match[1] : null;
  const timestampMs = options?.timestampMs ?? Date.now();
  const sourcePackage = options?.sourcePackage ?? 'receipt_total_scan';

  return {
    ok: true,
    capture: {
      sourcePackage,
      amountMinor: bestTotal.amountMinor,
      currency: bestTotal.currency,
      merchant,
      cardLast4,
      status: 'POSTED',
      confidence: bestTotal.confidence,
      fingerprint: computeFingerprint({
        cardLast4,
        amountMinor: bestTotal.amountMinor,
        currency: bestTotal.currency,
        merchant,
        timestampMs,
      }),
      timestampMs,
    },
  };
}

/**
 * Normalizes a structured payment payload from iOS App Intents, Shortcuts, Lock Screen
 * widget, or Share Sheet and inserts it into the Pending Inbox without ever creating
 * shared debt automatically.
 */
export function ingestIosShortcutPayment(
  records: readonly CaptureRecord[],
  input: IosShortcutPaymentInput,
  nextId: string
): { readonly records: CaptureRecord[]; readonly latest: CaptureRecord } {
  const money = createMoney(input.amountMinor, input.currency);
  if (money.amountMinor <= 0) {
    throw new RangeError('amountMinor must be positive');
  }
  const merchant = input.merchant.trim() || 'Unknown Merchant';
  const cardLast4 =
    input.cardLast4 && /^\d{4}$/.test(input.cardLast4.trim())
      ? input.cardLast4.trim()
      : null;

  const parsed: ParsedCapture = {
    sourcePackage: input.source,
    amountMinor: money.amountMinor,
    currency: money.currency,
    merchant,
    cardLast4,
    status: 'POSTED',
    confidence: 0.98,
    fingerprint: computeFingerprint({
      cardLast4,
      amountMinor: money.amountMinor,
      currency: money.currency,
      merchant,
      timestampMs: input.timestampMs,
    }),
    timestampMs: input.timestampMs,
  };

  const nextRecords = ingestCapture(records, parsed, nextId);
  const latest =
    nextRecords.find((r) => r.fingerprint === parsed.fingerprint) ??
    nextRecords[nextRecords.length - 1];

  return { records: nextRecords, latest };
}

export interface CaptureHealthInput {
  readonly platform: 'ios' | 'android';
  readonly hasNotificationAccess: boolean;
  readonly allowlistCount: number;
  readonly signedConfigVersion: number;
  readonly shortcutsConfigured?: boolean;
  readonly captures: readonly CaptureRecord[];
}

export interface CaptureHealthReport {
  readonly platform: 'ios' | 'android';
  readonly status: 'healthy' | 'needs_setup' | 'best_effort';
  readonly totalCaptured: number;
  readonly unreviewedCount: number;
  readonly confirmedCount: number;
  readonly ignoredCount: number;
  readonly iosChannelCount: number;
  readonly androidChannelCount: number;
  readonly signedConfigVersion: number;
  readonly honestNote: string;
}

export function evaluateCaptureHealth(input: CaptureHealthInput): CaptureHealthReport {
  const unreviewedCount = input.captures.filter((c) => c.decision === 'UNREVIEWED').length;
  const confirmedCount = input.captures.filter(
    (c) => c.decision === 'SHARED' || c.decision === 'PERSONAL'
  ).length;
  const ignoredCount = input.captures.filter((c) => c.decision === 'IGNORED').length;
  const iosChannelCount = input.captures.filter((c) =>
    c.sourcePackage.startsWith('ios_') || c.sourcePackage === 'receipt_total_scan'
  ).length;
  const androidChannelCount = input.captures.length - iosChannelCount;

  if (input.platform === 'ios') {
    return {
      platform: 'ios',
      status: input.shortcutsConfigured ? 'best_effort' : 'needs_setup',
      totalCaptured: input.captures.length,
      unreviewedCount,
      confirmedCount,
      ignoredCount,
      iosChannelCount,
      androidChannelCount,
      signedConfigVersion: input.signedConfigVersion,
      honestNote:
        'Best-effort capture; Apple Shortcuts automations may require confirmation depending on bank/card. Use Action Button, Lock Screen widget, or Share-Sheet receipt scan as fallback.',
    };
  }

  const androidHealthy = input.hasNotificationAccess && input.allowlistCount > 0;
  return {
    platform: 'android',
    status: androidHealthy ? 'healthy' : 'needs_setup',
    totalCaptured: input.captures.length,
    unreviewedCount,
    confirmedCount,
    ignoredCount,
    iosChannelCount,
    androidChannelCount,
    signedConfigVersion: input.signedConfigVersion,
    honestNote: androidHealthy
      ? 'NotificationListener active for allowlisted apps; raw notification text is discarded immediately after parsing.'
      : 'Enable Notification Access and keep at least one wallet/bank app in your allowlist for automatic Android capture.',
  };
}
