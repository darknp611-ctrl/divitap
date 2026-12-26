import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  filed: [] as unknown[][],
  acked: [] as string[],
  saved: [] as Record<string, unknown>[],
  returned: [] as unknown[][],
  told: {} as Record<string, unknown>,
  commands: [] as Record<string, unknown>[],
}));
const PERSONAL = { id: 'q1', captureId: 'c1', amountMinor: 650, currency: 'CAD', merchant: 'Tim Hortons', decision: 'PERSONAL', targetType: 'personal', targetId: null, targetName: null, participantIdsJson: '[]', createdAtMs: 1 };
vi.mock('../../native/divitapCapture', () => ({
  divitapCapture: {
    isAvailable: () => true,
    getPendingRouteCommands: () => h.commands,
    applyDecision: (...args: unknown[]) => h.returned.push(args),
    setDigestModeEnabled: (v: unknown) => (h.told.digest = v),
    setFallbackCurrency: (v: unknown) => (h.told.currency = v),
    setAllowlist: (v: unknown) => (h.told.allowlist = v),
    setRoutingTargets: (v: unknown) => (h.told.targets = v),
    ackRouteCommand: (id: string) => h.acked.push(id),
  },
}));
vi.mock('../localDb', () => ({
  appendLocalLedgerEntry: async (entry: Record<string, unknown>) => h.saved.push(entry),
  learnLocalMerchantRule: async () => {},
  routeLocalCapture: async (...args: unknown[]) => h.filed.push(args),
}));

import { applyPendingCaptureRoutes, syncNativeCaptureSettings } from '../captureRoutes';

beforeEach(() => {
  for (const list of [h.filed, h.acked, h.saved, h.returned]) list.length = 0;
  h.commands = [PERSONAL];
});

describe('Personal tapped in a payment notification', () => {
  it('goes into the only profile', async () => {
    await applyPendingCaptureRoutes('me', 'CAD', 'only');
    expect(h.filed).toHaveLength(1);
    expect(h.filed[0].slice(0, 2)).toEqual(['c1', 'only']);
    expect(h.filed[0][2]).toMatchObject({ spaceId: 'only', amountMinor: 650, idempotencyKey: 'capture-route-c1', category: 'Dining' });
    expect(h.acked).toEqual(['q1']);
  });

  it('waits for a choice when there are several', async () => {
    await applyPendingCaptureRoutes('me', 'CAD', null);
    expect(h.filed).toEqual([]);
    expect(h.acked).toEqual(['q1']);
  });
});

describe('a group or a friend tapped in a payment notification', () => {
  const shared = (over: Record<string, unknown>) => ({ ...PERSONAL, amountMinor: 1001, targetType: 'group', targetId: 'g1', participantIdsJson: '["me","sam"]', ...over });

  it('records one equal expense in the group, paid by me, that a second run cannot repeat', async () => {
    h.commands = [shared({})];
    await applyPendingCaptureRoutes('me', 'CAD', null);
    expect(h.saved).toHaveLength(1);
    expect(h.saved[0]).toMatchObject({ groupId: 'g1', friendLinkId: null, idempotencyKey: 'capture-route-c1', baseCurrency: 'CAD', payers: [{ participantId: 'me', paidMinor: 1001 }] });
    const splits = h.saved[0].splits as { participantId: string; shareMinor: number }[];
    expect(splits.map((s) => s.participantId).sort()).toEqual(['me', 'sam']);
    expect(splits.reduce((sum, s) => sum + s.shareMinor, 0)).toBe(1001);
    expect(h.acked).toEqual(['q1']);
  });

  it('records a friend expense, and leaves a foreign amount without a made-up rate', async () => {
    h.commands = [shared({ targetType: 'friend', targetId: 'f1', currency: 'EUR', participantIdsJson: '["me","f1"]' })];
    await applyPendingCaptureRoutes('me', 'CAD', null);
    expect(h.saved[0]).toMatchObject({ groupId: null, friendLinkId: 'f1', currency: 'EUR', baseCurrency: null });
  });

  it('puts the payment back in the Item box when nobody is left to split with', async () => {
    h.commands = [shared({ participantIdsJson: 'not json' })];
    await applyPendingCaptureRoutes('me', 'CAD', null);
    expect(h.saved).toEqual([]);
    expect(h.returned).toEqual([['c1', 'UNREVIEWED']]);
    expect(h.acked).toEqual(['q1']);
  });
});

describe('what the native capture module is told', () => {
  it('offers the most used groups and friends first, and no archived group', () => {
    type Args = Parameters<typeof syncNativeCaptureSettings>[0];
    syncNativeCaptureSettings({
      digestEnabled: true,
      homeCurrency: 'CAD',
      allowlist: ['com.bank'],
      userId: 'me',
      groups: [{ id: 'g1', name: 'Home' }, { id: 'g2', name: 'Trip' }, { id: 'g3', name: 'Old', archivedAt: '2026-01-01' }],
      groupMembers: [{ id: 'm1', groupId: 'g2', userId: 'me' }, { id: 'm2', groupId: 'g2', userId: null }, { id: 'm3', groupId: 'g1', userId: 'me' }],
      friends: [{ id: 'f1', displayName: 'Ana' }, { id: 'f2', displayName: 'Sam' }],
      ledgerEntries: [{ kind: 'EXPENSE', groupId: 'g2' }, { kind: 'DELETE', groupId: 'g1' }, { kind: 'DELETE', groupId: 'g1' }, { kind: 'EXPENSE', friendLinkId: 'f2' }],
    } as unknown as Args);
    expect(h.told).toMatchObject({ digest: true, currency: 'CAD', allowlist: ['com.bank'] });
    expect(h.told.targets).toEqual([
      { id: 'g2', name: 'Trip', kind: 'group', participantIds: ['me', 'm2'] },
      { id: 'g1', name: 'Home', kind: 'group', participantIds: ['me'] },
      { id: 'f2', name: 'Sam', kind: 'friend', participantIds: ['me', 'f2'] },
      { id: 'f1', name: 'Ana', kind: 'friend', participantIds: ['me', 'f1'] },
    ]);
  });
});
