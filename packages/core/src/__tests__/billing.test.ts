import { describe, expect, it } from 'vitest';
import { createMockBilling } from '../billing';

describe('mock billing', () => {
  it('starts free and upgrades on purchase', async () => {
    const b = createMockBilling();
    expect(await b.getTier()).toBe('free');
    expect(await b.purchasePremium()).toBe('premium');
    expect(await b.restore()).toBe('premium');
  });
  it('a failed or cancelled purchase keeps the old tier', async () => {
    const b = createMockBilling('free', { failPurchase: true });
    expect(await b.purchasePremium()).toBe('free');
    expect(await b.getTier()).toBe('free');
  });
});
