import { describe, expect, it } from 'vitest';
import {
  SETTINGS_SECTIONS,
  allSectionsOpen,
  signInShortcutLabel,
  toggleAllSections,
  toggleSectionId,
} from '../sections';

describe('settings sections state', () => {
  it('toggles one section without touching others', () => {
    const a = toggleSectionId(new Set(), 'capture');
    expect([...a]).toEqual(['capture']);
    expect([...toggleSectionId(a, 'theme')].sort()).toEqual(['capture', 'theme']);
    expect(toggleSectionId(a, 'capture').size).toBe(0);
  });

  it('Expand All opens everything, then closes everything', () => {
    const all = toggleAllSections(new Set(['capture']));
    expect(allSectionsOpen(all)).toBe(true);
    expect(all.size).toBe(SETTINGS_SECTIONS.length);
    expect(toggleAllSections(all).size).toBe(0);
  });

  it('sign-in shortcut shows the first name once signed in', () => {
    expect(signInShortcutLabel(false, 'Sneh Patel', 'Sign in')).toBe('Sign in');
    expect(signInShortcutLabel(true, 'Sneh Patel', 'Sign in')).toBe('Sneh');
    expect(signInShortcutLabel(true, '  ', 'Sign in')).toBe('Sign in');
  });
});

