export const SETTINGS_SECTIONS = ['capture', 'digest', 'theme', 'currency', 'language', 'privacy'] as const;
export type SectionId = (typeof SETTINGS_SECTIONS)[number];

/** Open or close one section. */
export function toggleSectionId(open: ReadonlySet<SectionId>, id: SectionId): ReadonlySet<SectionId> {
  const next = new Set(open);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function allSectionsOpen(open: ReadonlySet<SectionId>): boolean {
  return SETTINGS_SECTIONS.every((s) => open.has(s));
}

/** "Expand All" opens everything; when everything is open it closes everything. */
export function toggleAllSections(open: ReadonlySet<SectionId>): ReadonlySet<SectionId> {
  return allSectionsOpen(open) ? new Set() : new Set(SETTINGS_SECTIONS);
}

/** Header shortcut text: "Sign in", or the first name once signed in. */
export function signInShortcutLabel(signedIn: boolean, name: string, fallback: string): string {
  if (!signedIn) return fallback;
  return name.trim().split(/\s+/)[0] || fallback;
}
