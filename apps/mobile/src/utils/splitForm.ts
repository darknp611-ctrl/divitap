import { splitAdjustment, splitEqual, splitExact, splitItemized, splitPercent, splitShares, type SplitShare, type SplitType } from '@divitap/core';
import { formatMinorPlain, parseMajorToMinor } from './formatting';
import { fillText, t, type AppLocale, type TranslationKey } from '../i18n';

/** What is typed for each person, per split mode. "equal" asks for nothing. */
export type SplitTexts = Record<Exclude<SplitType, 'equal'>, Record<string, string>>;

export interface SplitResult {
  readonly shares: SplitShare[];
  readonly error: string | null;
  /** Itemized only: what is left for everyone to share equally. */
  readonly restMinor?: number;
}

/** Modes where the parts must add up; anything else that fails is a typo in one box. */
const SUM_ERROR: Partial<Record<SplitType, TranslationKey>> = { exact: 'splitErrExact', percent: 'splitErrPercent' };

/** Turns what is typed on the Add expense screen into shares, or into the sentence that says what is wrong. */
export function computeSplit({ amountText, currency, locale, splitType, participantIds, texts, nameOf }: {
  amountText: string;
  currency: string;
  locale: AppLocale;
  splitType: SplitType;
  participantIds: readonly string[];
  texts: SplitTexts;
  nameOf: (participantId: string) => string;
}): SplitResult {
  const say = (key: TranslationKey, ...values: string[]) => ({ shares: [], error: fillText(t(locale, key), values) });
  const parsedTotal = parseMajorToMinor(amountText, currency, locale);
  if (parsedTotal === null || parsedTotal <= 0) {
    return say('splitErrTotal');
  }
  if (participantIds.length === 0) {
    return say('splitErrPeople');
  }

  try {
    switch (splitType) {
      case 'equal':
        return { shares: splitEqual(parsedTotal, participantIds), error: null };
      case 'exact': {
        const allocs = participantIds.map((pid) => ({
          participantId: pid,
          amountMinor: parseMajorToMinor(texts.exact[pid] ?? '0', currency, locale) ?? -1,
        }));
        return { shares: splitExact(parsedTotal, allocs), error: null };
      }
      case 'percent': {
        const allocs = participantIds.map((pid) => ({
          participantId: pid,
          // Percent as basis points: two decimals whatever the currency, "50" -> 5000 = 50.00%
          basisPoints: parseMajorToMinor(texts.percent[pid] ?? '0', 'USD', locale) ?? -1,
        }));
        return { shares: splitPercent(parsedTotal, allocs), error: null };
      }
      case 'shares': {
        const allocs = participantIds.map((pid) => ({
          participantId: pid,
          weight: Number.parseInt(texts.shares[pid] ?? '1', 10),
        }));
        return { shares: splitShares(parsedTotal, allocs), error: null };
      }
      case 'adjustment': {
        const allocs = participantIds.map((pid) => {
          const raw = (texts.adjustment[pid] ?? '0').trim();
          const isNeg = raw.startsWith('-');
          const absMinor = parseMajorToMinor(isNeg ? raw.slice(1) : raw, currency, locale);
          return {
            participantId: pid,
            adjustmentMinor: absMinor === null ? Number.NaN : isNeg ? -absMinor : absMinor,
          };
        });
        return { shares: splitAdjustment(parsedTotal, allocs), error: null };
      }
      case 'manual_itemized': {
        const items: Record<string, number> = {};
        for (const pid of participantIds) {
          const text = (texts.manual_itemized[pid] ?? '').trim();
          const minor = text === '' ? 0 : parseMajorToMinor(text, currency, locale);
          if (minor === null || minor < 0) {
            return say('splitErrName', nameOf(pid));
          }
          items[pid] = minor;
        }
        const itemsMinor = Object.values(items).reduce((sum, minor) => sum + minor, 0);
        if (itemsMinor > parsedTotal) {
          return say('splitErrItems', formatMinorPlain(itemsMinor, currency), currency, formatMinorPlain(itemsMinor - parsedTotal, currency));
        }
        return { shares: splitItemized(parsedTotal, participantIds, items), error: null, restMinor: parsedTotal - itemsMinor };
      }
    }
  } catch {
    return say(SUM_ERROR[splitType] ?? 'splitErrOther');
  }
}
