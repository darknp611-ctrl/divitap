import { describe, expect, it } from 'vitest';
import { currencyExponent, detectDeviceDefaultCurrency, formatMinorUnits, parseAmountToMinor, parseMajorToMinorStrict } from '../money';

describe('typing amounts', () => {
  it('reads English and European formats', () => {
    expect(parseAmountToMinor('12.50')).toBe(1250);
    expect(parseAmountToMinor('1,234.56')).toBe(123456);
    expect(parseAmountToMinor('1.234,56', { decimalSeparator: ',' })).toBe(123456);
    expect(parseAmountToMinor('12,50', { decimalSeparator: ',' })).toBe(1250);
    expect(parseAmountToMinor('12,5')).toBe(1250);
    expect(parseAmountToMinor('1 234,56', { decimalSeparator: ',' })).toBe(123456);
  });

  it('uses the locale for a single mark followed by three digits', () => {
    expect(parseAmountToMinor('1,234')).toBe(123400);
    expect(parseAmountToMinor('1.234', { decimalSeparator: ',' })).toBe(123400);
    // "1,234" in German is 1.234 with three decimals: too many for a 2-decimal currency, so refused.
    expect(parseAmountToMinor('1,234', { decimalSeparator: ',' })).toBeNull();
  });

  it('refuses what it would have to guess', () => {
    expect(parseAmountToMinor('12.5.0')).toBeNull();
    expect(parseAmountToMinor('1,23,4')).toBeNull();
    expect(parseAmountToMinor('12.345')).toBeNull();
    expect(parseAmountToMinor('12.')).toBeNull();
    expect(parseAmountToMinor('-5')).toBeNull();
    expect(parseAmountToMinor('abc')).toBeNull();
    expect(parseAmountToMinor('')).toBeNull();
  });

  it('follows each currency\'s decimals', () => {
    expect(currencyExponent('JPY')).toBe(0);
    expect(currencyExponent('kwd')).toBe(3);
    expect(currencyExponent('EUR')).toBe(2);
    expect(parseAmountToMinor('1,200', { exponent: 0 })).toBe(1200);
    expect(parseAmountToMinor('12.5', { exponent: 0 })).toBeNull();
    expect(parseAmountToMinor('1.250', { exponent: 3 })).toBe(1250);
    expect(formatMinorUnits(1200, 0)).toBe('1200');
    expect(formatMinorUnits(1250, 3)).toBe('1.250');
    expect(formatMinorUnits(-5, 2)).toBe('-0.05');
  });

  it('keeps the CSV parser strict but no longer deletes decimal commas', () => {
    expect(parseMajorToMinorStrict('-4.25')).toBe(-425);
    expect(parseMajorToMinorStrict('1,234.56')).toBe(123456);
    expect(parseMajorToMinorStrict('12,50')).toBe(1250);
  });

  it('picks a home currency for the new regions', () => {
    expect(detectDeviceDefaultCurrency('ja-JP')).toBe('JPY');
    expect(detectDeviceDefaultCurrency('hi-IN')).toBe('INR');
    expect(detectDeviceDefaultCurrency('pt-BR')).toBe('BRL');
    expect(detectDeviceDefaultCurrency('de-DE')).toBe('EUR');
    expect(detectDeviceDefaultCurrency('en-CA')).toBe('CAD');
  });
});
