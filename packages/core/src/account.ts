/** The name typed in the app wins: Google writes its own full_name over ours at every sign-in. */
export function nameFromAccount(metadata: Record<string, unknown> | undefined, email: string | undefined): string | null {
  for (const key of ['divitap_name', 'full_name', 'name']) {
    const value = metadata?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return email ? email.split('@')[0] : null;
}

/** The trimmed name, or null when the server would refuse it. */
export function cleanDisplayName(name: string): string | null {
  const clean = name.trim();
  return clean.length > 0 && clean.length <= 80 && !/https?:\/\/|www\./i.test(clean) ? clean : null;
}

/** False for an account that only signs in through a provider such as Google. */
export function hasPasswordLogin(user: { readonly app_metadata?: { readonly provider?: string; readonly providers?: unknown } }): boolean {
  const { provider, providers } = user.app_metadata ?? {};
  return Array.isArray(providers) ? providers.includes('email') : provider === 'email';
}

export type AvatarVisibility = 'private' | 'contacts' | 'chosen';

/** The server allows ten file names per person, so there are never more than ten files. */
export function avatarPaths(userId: string): string[] {
  return Array.from({ length: 10 }, (_, i) => `${userId}/a${i}.jpg`);
}

export function nextAvatarPath(userId: string, current: string | null): string {
  const paths = avatarPaths(userId);
  return paths[(paths.indexOf(current ?? '') + 1) % paths.length];
}
