import { reusableLink } from '@divitap/core';
import { createLocalBalanceLink, listLocalBalanceLinks, revokeLocalBalanceLink, updateLocalBalanceLink, type LocalBalanceLink } from './localDb';

export interface BalanceLinkRequest {
  readonly groupId: string;
  readonly title: string;
  readonly currency: string;
  readonly summary: ReadonlyArray<{ fromName: string; toName: string; amountMinor: number }>;
}

interface LinkServer {
  readonly publish: (link: LocalBalanceLink) => Promise<boolean>;
  /** False when the server no longer has a working link with this id. */
  readonly refresh: (id: string, ask: BalanceLinkRequest) => Promise<boolean>;
}

/** The group's link: the one already shared, with today's balances behind it, or a new one. Throws when the server was not reached. */
export async function openBalanceLink(ask: BalanceLinkRequest, server: LinkServer): Promise<LocalBalanceLink> {
  const existing = reusableLink(await listLocalBalanceLinks(), ask.groupId, Date.now());
  if (existing) {
    if (await server.refresh(existing.id, ask)) {
      const now = { title: ask.title, currency: ask.currency.toUpperCase(), summaryJson: JSON.stringify(ask.summary) };
      await updateLocalBalanceLink(existing.id, now);
      return { ...existing, ...now };
    }
    await revokeLocalBalanceLink(existing.id);
  }
  const link = await createLocalBalanceLink(ask);
  if (!(await server.publish(link).catch(() => false))) {
    await revokeLocalBalanceLink(link.id);
    throw new Error('The balance link could not be saved online');
  }
  return link;
}
