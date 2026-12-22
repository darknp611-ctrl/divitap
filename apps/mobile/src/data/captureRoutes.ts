import {
  DEFAULT_EXCHANGE_RATE_MICROS,
  splitEqual,
  type LedgerEntry,
} from '@divitap/core';
import { divitapCapture } from '../native/divitapCapture';
import { createUuidV4, currentMonthKey } from '../utils/formatting';
import type { AppDataSnapshot } from '../types/navigation';
import {
  appendLocalLedgerEntry,
  appendLocalPersonalEntry,
  learnLocalMerchantRule,
} from './localDb';

/** Applies expenses the native capture notification routed while the app was closed, then acknowledges them. */
export async function applyPendingCaptureRoutes(
  userId: string,
  homeCurrency: string,
  defaultSpaceId: string
): Promise<void> {
  const defaultSpace = { id: defaultSpaceId };
  if (divitapCapture.isAvailable()) {
    const routeCmds = divitapCapture.getPendingRouteCommands();
    for (const cmd of routeCmds) {
      if (cmd.targetType === 'personal') {
        await appendLocalPersonalEntry({
          id: createUuidV4(),
          idempotencyKey: `capture-route-${cmd.captureId}`,
          spaceId: defaultSpace.id,
          amountMinor: cmd.amountMinor,
          currency: cmd.currency,
          category: 'Captured',
          merchant: cmd.merchant,
          monthKey: currentMonthKey(cmd.createdAtMs),
          isReimbursable: false,
          reimbursementStatus: 'none',
          isMonthClosing: false,
          createdAtMs: cmd.createdAtMs,
        });
        await learnLocalMerchantRule({
          merchant: cmd.merchant,
          category: 'Captured',
          defaultDecision: 'PERSONAL',
        });
      } else if (cmd.targetId && cmd.amountMinor > 0) {
        let pIds: string[] = [];
        try {
          pIds = JSON.parse(cmd.participantIdsJson) as string[];
        } catch {
          pIds = [];
        }
        const uniqueParticipants = Array.from(new Set([userId, ...pIds]));
        if (uniqueParticipants.length >= 2) {
          await appendLocalLedgerEntry({
            id: createUuidV4(),
            idempotencyKey: `capture-route-${cmd.captureId}`,
            kind: 'EXPENSE',
            groupId: cmd.targetType === 'group' ? cmd.targetId : null,
            friendLinkId: cmd.targetType === 'friend' ? cmd.targetId : null,
            createdBy: userId,
            amountMinor: cmd.amountMinor,
            currency: cmd.currency,
            exchangeRateMicros: DEFAULT_EXCHANGE_RATE_MICROS,
            // No rate is known here. Without a base, a foreign amount shows as "not converted" instead of 1:1.
            baseCurrency: cmd.currency.toUpperCase() === homeCurrency.toUpperCase() ? homeCurrency : null,
            splitType: 'equal',
            payers: [{ participantId: userId, paidMinor: cmd.amountMinor }],
            splits: splitEqual(cmd.amountMinor, uniqueParticipants),
            description: cmd.merchant,
            version: 1,
            createdAtMs: cmd.createdAtMs,
          });
          await learnLocalMerchantRule({
            merchant: cmd.merchant,
            defaultDecision: 'SHARED',
            targetGroupId: cmd.targetType === 'group' ? cmd.targetId : null,
          });
        } else {
          // Nobody to split with: nothing was recorded, so the payment goes back to the Item box.
          divitapCapture.applyDecision(cmd.captureId, 'UNREVIEWED');
        }
      }
      divitapCapture.ackRouteCommand(cmd.id);
    }
  }
}

/** Tells the native module the digest mode, currency, allowlist and where a captured payment can be routed. */
export function syncNativeCaptureSettings(args: {
  digestEnabled: boolean;
  homeCurrency: string;
  allowlist: readonly string[];
  userId: string;
  ledgerEntries: readonly LedgerEntry[];
  groups: AppDataSnapshot['groups'];
  groupMembers: AppDataSnapshot['groupMembers'];
  friends: AppDataSnapshot['friends'];
}): void {
  const { digestEnabled, homeCurrency, allowlist, userId, ledgerEntries, groups, groupMembers, friends } = args;
  const digestSettings = { enabled: digestEnabled };
  if (divitapCapture.isAvailable()) {
    divitapCapture.setDigestModeEnabled(digestSettings.enabled);
    divitapCapture.setFallbackCurrency(homeCurrency);
    divitapCapture.setAllowlist(allowlist);
    const groupUsage = new Map<string, number>();
    const friendUsage = new Map<string, number>();
    for (const entry of ledgerEntries) {
      if (entry.kind === 'DELETE') continue;
      if (entry.groupId) {
        groupUsage.set(entry.groupId, (groupUsage.get(entry.groupId) ?? 0) + 1);
      }
      if (entry.friendLinkId) {
        friendUsage.set(entry.friendLinkId, (friendUsage.get(entry.friendLinkId) ?? 0) + 1);
      }
    }
    const sortedGroups = [...groups]
      .filter((g) => !g.archivedAt)
      .sort((a, b) => (groupUsage.get(b.id) ?? 0) - (groupUsage.get(a.id) ?? 0));
    const sortedFriends = [...friends].sort(
      (a, b) => (friendUsage.get(b.id) ?? 0) - (friendUsage.get(a.id) ?? 0)
    );
    const routingTargets = [
      ...sortedGroups.map((g) => ({
        id: g.id,
        name: g.name,
        kind: 'group' as const,
        participantIds: groupMembers
          .filter((m) => m.groupId === g.id)
          .map((m) => m.userId ?? m.id),
      })),
      ...sortedFriends.map((f) => ({
        id: f.id,
        name: f.displayName,
        kind: 'friend' as const,
        participantIds: [userId, f.id],
      })),
    ];
    divitapCapture.setRoutingTargets(routingTargets);
  }
}
