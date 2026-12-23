export type SuggestedDecision = 'PERSONAL' | 'SHARED';

export interface MerchantRule {
  readonly id: string;
  readonly normalizedMerchant: string;
  readonly category: string;
  readonly defaultDecision: SuggestedDecision;
  readonly targetGroupId?: string | null;
  readonly hitCount: number;
  readonly updatedAtMs: number;
}

export interface MerchantSuggestion {
  readonly ruleId: string;
  readonly normalizedMerchant: string;
  readonly suggestedCategory: string;
  readonly suggestedDecision: SuggestedDecision;
  readonly suggestedGroupId: string | null;
  readonly confidence: number;
}

export function normalizeMerchantKey(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/#\d+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Matches on-device merchant rules to produce a suggestion only (never auto-commits debt).
 */
export function suggestForMerchant(
  merchant: string,
  rules: readonly MerchantRule[]
): MerchantSuggestion | null {
  const key = normalizeMerchantKey(merchant);
  if (!key) return null;

  const exact = rules
    .filter((r) => normalizeMerchantKey(r.normalizedMerchant) === key)
    .sort((a, b) => b.hitCount - a.hitCount || b.updatedAtMs - a.updatedAtMs);
  if (exact.length > 0) {
    const top = exact[0];
    return {
      ruleId: top.id,
      normalizedMerchant: top.normalizedMerchant,
      suggestedCategory: top.category,
      suggestedDecision: top.defaultDecision,
      suggestedGroupId: top.targetGroupId ?? null,
      confidence: 0.95,
    };
  }

  const partial = rules
    .filter((r) => {
      const ruleKey = normalizeMerchantKey(r.normalizedMerchant);
      return ruleKey.length >= 3 && (key.includes(ruleKey) || ruleKey.includes(key));
    })
    .sort((a, b) => b.hitCount - a.hitCount || b.updatedAtMs - a.updatedAtMs);
  if (partial.length > 0) {
    const top = partial[0];
    return {
      ruleId: top.id,
      normalizedMerchant: top.normalizedMerchant,
      suggestedCategory: top.category,
      suggestedDecision: top.defaultDecision,
      suggestedGroupId: top.targetGroupId ?? null,
      confidence: 0.78,
    };
  }

  return null;
}

export function upsertMerchantRule(
  existingRules: readonly MerchantRule[],
  input: {
    readonly id: string;
    readonly merchant: string;
    /** Left out when the action says nothing about the category (sharing): a learned one is kept. */
    readonly category?: string;
    readonly defaultDecision: SuggestedDecision;
    readonly targetGroupId?: string | null;
    readonly nowMs: number;
  }
): MerchantRule[] {
  const normalized = normalizeMerchantKey(input.merchant);
  if (!normalized) return [...existingRules];

  const existing = existingRules.find(
    (r) => normalizeMerchantKey(r.normalizedMerchant) === normalized
  );
  if (!existing) {
    return [
      ...existingRules,
      {
        id: input.id,
        normalizedMerchant: normalized,
        category: input.category?.trim() || 'General',
        defaultDecision: input.defaultDecision,
        targetGroupId: input.targetGroupId ?? null,
        hitCount: 1,
        updatedAtMs: input.nowMs,
      },
    ];
  }

  return existingRules.map((r) =>
    r.id === existing.id
      ? {
          ...r,
          category: input.category?.trim() || r.category,
          defaultDecision: input.defaultDecision,
          targetGroupId: input.targetGroupId ?? null,
          hitCount: r.hitCount + 1,
          updatedAtMs: input.nowMs,
        }
      : r
  );
}
