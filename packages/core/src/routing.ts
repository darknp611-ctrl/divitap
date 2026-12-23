import type { PersonalEntryInput, PersonalEntryKind } from './personal';

/** A captured payment waiting to be filed. `profileId` stays null until the user picks a profile. */
export interface RoutableCapture {
  readonly id: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly merchant: string;
  readonly createdAtMs: number;
  readonly profileId: string | null;
  /** Category chosen at capture time; when missing it is guessed from the merchant. */
  readonly category?: string;
  /** Missing means expense. */
  readonly kind?: PersonalEntryKind;
}

export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Gift', 'Refund', 'Other income'] as const;

/** Whether a payment may be filed into a profile. In a debt profile income is a debt payment, so earnings never go there. */
export function canRouteTo(
  space: { readonly currency: string; readonly kind?: string },
  payment: { readonly currency: string; readonly kind?: PersonalEntryKind }
): boolean {
  if (payment.kind === 'income' && space.kind === 'debt') return false;
  return space.currency.toUpperCase() === payment.currency.trim().toUpperCase();
}

const KEYWORDS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['Groceries', ['walmart', 'costco', 'kroger', 'aldi', 'safeway', 'loblaws', 'whole foods', 'trader joe', 'grocery', 'supermarket']],
  ['Dining', ['mcdonald', 'starbucks', 'tim hortons', 'subway', 'pizza', 'cafe', 'coffee', 'restaurant', 'burger', 'kfc', 'chipotle']],
  ['Transport', ['uber', 'lyft', 'shell', 'chevron', 'petro', 'gas station', 'transit', 'metro', 'parking', 'taxi']],
  ['Utilities', ['hydro', 'electric', 'water bill', 'verizon', 'comcast', 'internet', 'telus', 'rogers', 'at&t']],
  ['Rent', ['rent', 'landlord', 'mortgage']],
  ['Subscriptions', ['netflix', 'spotify', 'disney', 'hulu', 'icloud', 'youtube', 'subscription']],
  ['Health', ['pharmacy', 'cvs', 'walgreens', 'clinic', 'dental', 'shoppers drug']],
  ['Shopping', ['amazon', 'target', 'ikea', 'best buy', 'h&m', 'zara', 'ebay']],
  ['Entertainment', ['cinema', 'cineplex', 'steam', 'playstation', 'xbox', 'concert', 'ticketmaster']],
];

/** Common inside other words ("current", "rental"), so these must stand alone. */
const WHOLE_WORDS = new Set(['rent']);

/** Matches at the start of a word only: "shell" finds "Shell 123", "metro" does not find "biometrox". */
function mentions(text: string, word: string): boolean {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    const startsWord = !/[a-z0-9]/.test(text.charAt(at - 1));
    if (startsWord && !(WHOLE_WORDS.has(word) && /[a-z0-9]/.test(text.charAt(at + word.length)))) return true;
  }
  return false;
}

/** Picks one of the Personal screen's category labels from merchant text; General when nothing matches. */
export function suggestCategory(merchantText: string): string {
  const text = merchantText.toLowerCase();
  for (const [category, words] of KEYWORDS) {
    if (words.some((w) => mentions(text, w))) return category;
  }
  return 'General';
}

/**
 * Builds the personal entry for a confirmed route. Ids derive from the capture id, so confirming twice
 * yields the same idempotency key and cannot double-count.
 */
export function routeCapture(capture: RoutableCapture, spaceId: string): PersonalEntryInput {
  const d = new Date(capture.createdAtMs);
  return {
    id: `capture-${capture.id}`,
    idempotencyKey: `capture-route-${capture.id}`,
    spaceId,
    amountMinor: capture.amountMinor,
    currency: capture.currency.trim().toUpperCase(),
    category: capture.category ?? (capture.kind === 'income' ? 'Other income' : suggestCategory(capture.merchant)),
    merchant: capture.merchant,
    monthKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    isReimbursable: false,
    reimbursementStatus: 'none',
    isMonthClosing: false,
    createdAtMs: capture.createdAtMs,
    kind: capture.kind ?? 'expense',
  };
}
