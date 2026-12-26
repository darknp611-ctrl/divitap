import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ user: null as string | null, owned: [] as string[], bought: null as string | null, invoke: vi.fn(), tier: 'free', debug: false }));
vi.mock('../../native/divitapCapture', () => ({
  divitapCapture: { isDebugBuild: () => h.debug, buyPremium: vi.fn(async () => h.bought), getOwnedPremium: vi.fn(async () => h.owned) },
}));
vi.mock('../serverTier', () => ({ refreshServerTier: vi.fn(async () => undefined), getServerTier: vi.fn(async () => h.tier) }));
vi.mock('../supabaseClient', () => ({
  getCurrentSession: async () => (h.user ? { user: { id: h.user } } : null),
  getSupabaseClient: () => ({ functions: { invoke: h.invoke } }),
}));
import { refreshServerTier } from '../serverTier';
import { buyPremium, claimPremium, restorePremium } from '../playBilling';

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(h, { user: 'me', owned: [], bought: 'tok', tier: 'free', debug: false });
  h.invoke.mockResolvedValue({ data: { tier: 'premium' }, error: null });
});

describe('Google Play purchases', () => {
  it('count only after the server confirmed them', async () => {
    expect(await buyPremium('month')).toBe('premium');
    expect(h.invoke).toHaveBeenCalledWith('play-billing', { body: { purchaseToken: 'tok' } });
    expect(refreshServerTier).toHaveBeenCalledOnce();
    h.invoke.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(buyPremium('month')).rejects.toThrow('offline');
  });

  it('need an account, and a closed sheet buys nothing', async () => {
    h.bought = null;
    expect(await buyPremium('month')).toBe('none');
    h.user = null;
    expect(await buyPremium('month')).toBe('signedOut');
    expect(h.invoke).not.toHaveBeenCalled();
  });

  it("are restored past one that belongs to another account", async () => {
    h.owned = ['theirs', 'mine'];
    h.invoke.mockResolvedValueOnce({ data: null, error: new Error('403') });
    expect(await restorePremium()).toBe('premium');
  });

  it('are looked for after a sync once an hour, never in a test build', async () => {
    h.owned = ['tok'];
    h.debug = true;
    await claimPremium();
    h.debug = false;
    await claimPremium();
    await claimPremium();
    expect(h.invoke).toHaveBeenCalledOnce();
  });
});
