import { ar } from './locales/ar';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { hi } from './locales/hi';
import { id } from './locales/id';
import { ptBR } from './locales/ptBR';

export type AppLocale = 'en' | 'fr' | 'es' | 'pt-BR' | 'de' | 'id' | 'hi' | 'ar';

/** Languages in the picker, each named in its own language. */
export const LOCALES: ReadonlyArray<{ code: AppLocale; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'pt-BR', label: 'Português (Brasil)' },
  { code: 'de', label: 'Deutsch' },
  { code: 'id', label: 'Bahasa Indonesia' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'ar', label: 'العربية' },
];

export function isAppLocale(value: unknown): value is AppLocale {
  return LOCALES.some((l) => l.code === value);
}

/** The language after this one in the picker order, for the one-tap language chip. */
export function nextLocale(locale: AppLocale): AppLocale {
  const i = LOCALES.findIndex((l) => l.code === locale);
  return LOCALES[(i + 1) % LOCALES.length].code;
}

export function isRtlLocale(locale: AppLocale): boolean {
  return locale === 'ar';
}

/** The app language for a BCP-47 device locale: exact match, then language only, then English. */
export function localeFromDevice(deviceLocale: string | undefined): AppLocale {
  const tag = (deviceLocale ?? '').replace('_', '-');
  const lang = tag.split('-')[0].toLowerCase();
  if (lang === 'pt') return 'pt-BR';
  if (lang === 'in') return 'id'; // old Android code for Indonesian
  return isAppLocale(lang) ? lang : 'en';
}

export type TranslationKey = keyof typeof en;

export const TRANSLATIONS: Record<AppLocale, Record<TranslationKey, string>> = {
  en,
  fr,
  es,
  'pt-BR': ptBR,
  de,
  id,
  hi,
  ar,
};

export function t(locale: AppLocale, key: TranslationKey): string {
  return TRANSLATIONS[locale]?.[key] ?? en[key];
}
