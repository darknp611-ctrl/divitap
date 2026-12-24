import { createUuidV4 } from '../../utils/formatting';
import { secureRandomHex } from '../keystore';
import { getLocalDb } from './schema';
import { type LocalBalanceLink } from './types';

export async function listLocalBalanceLinks(): Promise<LocalBalanceLink[]> {
  const db = await getLocalDb();
  const rows = await db.getAllAsync<{
    id: string;
    share_token: string;
    group_id: string | null;
    title: string;
    currency: string;
    summary_json: string;
    revoked_at_ms: number | null;
    created_at_ms: number;
  }>(`SELECT * FROM local_balance_links ORDER BY created_at_ms DESC`);
  return rows.map((r) => ({
    id: r.id,
    shareToken: r.share_token,
    groupId: r.group_id,
    title: r.title,
    currency: r.currency,
    summaryJson: r.summary_json,
    revokedAtMs: r.revoked_at_ms,
    createdAtMs: r.created_at_ms,
  }));
}

export async function createLocalBalanceLink(params: {
  groupId: string | null;
  title: string;
  currency: string;
  summary: ReadonlyArray<{ fromName: string; toName: string; amountMinor: number }>;
}): Promise<LocalBalanceLink> {
  const db = await getLocalDb();
  const link: LocalBalanceLink = {
    id: createUuidV4(),
    // The token alone unlocks the public balance view, so it needs 128 secure random bits.
    shareToken: `jvr_${secureRandomHex(16)}`,
    groupId: params.groupId,
    title: params.title,
    currency: params.currency.toUpperCase(),
    summaryJson: JSON.stringify(params.summary),
    revokedAtMs: null,
    createdAtMs: Date.now(),
  };
  await db.runAsync(
    `INSERT INTO local_balance_links (id, share_token, group_id, title, currency, summary_json, revoked_at_ms, created_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    [
      link.id,
      link.shareToken,
      link.groupId,
      link.title,
      link.currency,
      link.summaryJson,
      link.createdAtMs,
    ]
  );
  return link;
}

export async function updateLocalBalanceLink(id: string, link: { readonly title: string; readonly currency: string; readonly summaryJson: string }): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE local_balance_links SET title = ?, currency = ?, summary_json = ? WHERE id = ?`, [link.title, link.currency, link.summaryJson, id]);
}

export async function revokeLocalBalanceLink(id: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(`UPDATE local_balance_links SET revoked_at_ms = ? WHERE id = ?`, [
    Date.now(),
    id,
  ]);
}
