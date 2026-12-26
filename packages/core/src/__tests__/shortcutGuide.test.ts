import { describe, expect, it } from 'vitest';
import { buildShortcutGuide } from '../shortcutGuide';

const ids = (v: number, a: boolean) => buildShortcutGuide({ iosMajor: v, hasActionButton: a }).sections.map((s) => s.id);

describe('shortcut guide', () => {
  it('below iOS 17 gives only the fallback', () => {
    const g = buildShortcutGuide({ iosMajor: 16, hasActionButton: true });
    expect(g.supported).toBe(false);
    expect(g.sections).toEqual([]);
    expect(g.fallback).toMatch(/CSV/);
  });
  it('bad version is unsupported', () => {
    expect(buildShortcutGuide({ iosMajor: Number.NaN, hasActionButton: false }).supported).toBe(false);
  });
  it('iOS 17 to 26 has messages, wallet and manual, no notification automation', () => {
    expect(ids(17, false)).toEqual(['messages', 'wallet', 'manual']);
    expect(ids(26, false)).toEqual(['messages', 'wallet', 'manual']);
  });
  it('iOS 27+ adds notification automation', () => {
    expect(ids(27, false)).toEqual(['messages', 'wallet', 'notifications', 'manual']);
  });
  it('action button section only when the user has one', () => {
    expect(ids(18, true)).toEqual(['messages', 'wallet', 'manual', 'action-button']);
    expect(ids(18, false)).not.toContain('action-button');
  });
  it('every step list is non-empty', () => {
    for (const s of buildShortcutGuide({ iosMajor: 27, hasActionButton: true }).sections) expect(s.steps.length).toBeGreaterThan(1);
  });
});
