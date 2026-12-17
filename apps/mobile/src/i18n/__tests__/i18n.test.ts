import { describe, expect, it } from 'vitest';
import { ALL_TRANSLATIONS, LOCALES, localeFromDevice, nextLocale, t, TRANSLATIONS } from '../index';

const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort();

describe('localization', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();

  it.each(LOCALES.map((l) => l.code))('%s has every key, no empty text, and the same placeholders', (code) => {
    const table = ALL_TRANSLATIONS[code];
    expect(Object.keys(table).sort()).toEqual(enKeys);
    for (const key of enKeys as Array<keyof typeof TRANSLATIONS.en>) {
      expect(table[key].trim(), `${code}.${key}`).not.toBe('');
      expect(placeholders(table[key]), `${code}.${key}`).toEqual(placeholders(TRANSLATIONS.en[key]));
    }
  });

  it('looks up text and picks the language from the phone', () => {
    expect(t('fr', 'budgetsTitle')).toBe('Budgets mensuels');
    expect(t('en', 'budgetsTitle')).toBe('Monthly Budgets');
    expect(localeFromDevice('pt-PT')).toBe('pt-BR');
    expect(localeFromDevice('in_ID')).toBe('id');
    expect(localeFromDevice('ar-SA')).toBe('ar');
    expect(localeFromDevice('ja-JP')).toBe('en');
    expect(localeFromDevice(undefined)).toBe('en');
    expect(nextLocale('ar')).toBe('en');
  });
});
