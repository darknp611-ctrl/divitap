import { describe, expect, it } from 'vitest';
import { canUse, hasFeature, LIMITS, showAdSlot, type Usage } from '../entitlements';

const none: Usage = { captureNotifications: 0, manualEntries: 0, personalProfiles: 0 };

describe('entitlements', () => {
  it('free limits are 3 captures, 5 manual entries, 2 profiles', () => {
    expect(LIMITS.free).toEqual({ captureNotifications: 3, manualEntries: 5, personalProfiles: 2 });
  });
  it('premium: 25 captures, the rest unlimited', () => {
    expect(LIMITS.premium).toEqual({ captureNotifications: 25, manualEntries: null, personalProfiles: null });
  });
  it('allows up to the limit then blocks', () => {
    expect(canUse('free', 'manualEntries', { ...none, manualEntries: 4 })).toEqual({ allowed: true, limit: 5, remaining: 1 });
    expect(canUse('free', 'manualEntries', { ...none, manualEntries: 5 })).toEqual({ allowed: false, limit: 5, remaining: 0 });
    expect(canUse('free', 'manualEntries', { ...none, manualEntries: 9 }).remaining).toBe(0);
  });
  it('premium manual entries and profiles are unlimited', () => {
    expect(canUse('premium', 'manualEntries', { ...none, manualEntries: 10_000 })).toEqual({ allowed: true, limit: null, remaining: null });
    expect(canUse('premium', 'personalProfiles', { ...none, personalProfiles: 50 }).allowed).toBe(true);
  });
  it('premium captures stop at 25', () => {
    expect(canUse('premium', 'captureNotifications', { ...none, captureNotifications: 24 }).allowed).toBe(true);
    expect(canUse('premium', 'captureNotifications', { ...none, captureNotifications: 25 }).allowed).toBe(false);
  });
  it('treats bad usage numbers as zero or floors them', () => {
    expect(canUse('free', 'personalProfiles', { ...none, personalProfiles: Number.NaN }).remaining).toBe(2);
    expect(canUse('free', 'personalProfiles', { ...none, personalProfiles: -3 }).remaining).toBe(2);
    expect(canUse('free', 'personalProfiles', { ...none, personalProfiles: 1.9 }).remaining).toBe(1);
  });
  it('chart view, receipt scan and advanced report are premium only', () => {
    for (const f of ['chartView', 'receiptScan', 'advancedReport'] as const) {
      expect(hasFeature('free', f)).toBe(false);
      expect(hasFeature('premium', f)).toBe(true);
    }
  });
  it('ad slot only on a free manual-entry lockout', () => {
    expect(showAdSlot('free', { ...none, manualEntries: 4 })).toBe(false);
    expect(showAdSlot('free', { ...none, manualEntries: 5 })).toBe(true);
    expect(showAdSlot('premium', { ...none, manualEntries: 500 })).toBe(false);
  });
});
