export type BalanceTone = 'positive' | 'negative' | 'neutral';

export function balanceTone(netMinor: number): BalanceTone {
  return netMinor > 0 ? 'positive' : netMinor < 0 ? 'negative' : 'neutral';
}

const DAY_MS = 86_400_000;
/** Another member's phone clock can run a little ahead of this one. */
const CLOCK_SKEW_MS = 3_600_000;

export function withinLast24h<T extends { readonly createdAtMs: number }>(items: readonly T[], nowMs: number): T[] {
  return items.filter((i) => i.createdAtMs >= nowMs - DAY_MS && i.createdAtMs <= nowMs + CLOCK_SKEW_MS);
}

export const PRESET_AVATAR_COUNT = 12;

export type AvatarRef = { readonly kind: 'preset'; readonly index: number } | { readonly kind: 'photo'; readonly path: string };

/** A stored picture: `preset:<n>` or `<user id>/<file>` in the private bucket. Anything else is no picture. */
export function parseAvatar(value: string | null | undefined): AvatarRef | null {
  const preset = /^preset:(\d{1,2})$/.exec(value ?? '');
  if (preset) {
    const index = Number(preset[1]);
    return index < PRESET_AVATAR_COUNT ? { kind: 'preset', index } : null;
  }
  return /^[0-9a-f-]{36}\/[A-Za-z0-9_-]+\.(jpg|webp)$/.test(value ?? '') ? { kind: 'photo', path: value as string } : null;
}
