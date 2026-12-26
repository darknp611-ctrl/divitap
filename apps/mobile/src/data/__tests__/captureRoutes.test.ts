import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ filed: [] as unknown[][], acked: [] as string[] }));
vi.mock('../../native/divitapCapture', () => ({
  divitapCapture: {
    isAvailable: () => true,
    getPendingRouteCommands: () => [
      { id: 'q1', captureId: 'c1', amountMinor: 650, currency: 'CAD', merchant: 'Tim Hortons', decision: 'PERSONAL', targetType: 'personal', targetId: null, targetName: null, participantIdsJson: '[]', createdAtMs: 1 },
    ],
    ackRouteCommand: (id: string) => h.acked.push(id),
  },
}));
vi.mock('../localDb', () => ({
  appendLocalLedgerEntry: async () => {},
  learnLocalMerchantRule: async () => {},
  routeLocalCapture: async (...args: unknown[]) => h.filed.push(args),
}));

import { applyPendingCaptureRoutes } from '../captureRoutes';

describe('Personal tapped in a payment notification', () => {
  beforeEach(() => {
    h.filed.length = 0;
    h.acked.length = 0;
  });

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
