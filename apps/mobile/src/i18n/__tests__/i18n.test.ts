import { describe, expect, it } from 'vitest';
import { fillText, LOCALES, localeFromDevice, nextLocale, t, TRANSLATIONS } from '../index';

const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('localization', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();

  it.each(LOCALES.map((l) => l.code))('%s has every key, no empty text, and the same placeholders', (code) => {
    const table = TRANSLATIONS[code];
    expect(Object.keys(table).sort()).toEqual(enKeys);
    for (const key of enKeys as Array<keyof typeof TRANSLATIONS.en>) {
      expect(table[key].trim(), `${code}.${key}`).not.toBe('');
      expect(placeholders(table[key]), `${code}.${key}`).toEqual(placeholders(TRANSLATIONS.en[key]));
    }
  });

  it('fills in values as they are typed, even when a name looks like a placeholder', () => {
    expect(fillText('{0} owes {1}', ['{1}$&', 5])).toBe('{1}$& owes 5');
    expect(fillText('{0} {1}', ['a'])).toBe('a {1}');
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
