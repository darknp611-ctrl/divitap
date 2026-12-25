import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The screen only uses useState and useMemo, so a list of remembered values is enough to run it here.
const h = vi.hoisted(() => ({
  state: [] as unknown[],
  at: 0,
  pick: (async () => ({ canceled: true })) as () => Promise<unknown>,
}));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  const useState = (first: unknown) => {
    const i = h.at++;
    if (!(i in h.state)) h.state[i] = typeof first === 'function' ? (first as () => unknown)() : first;
    return [h.state[i], (next: unknown) => (h.state[i] = typeof next === 'function' ? (next as (v: unknown) => unknown)(h.state[i]) : next)];
  };
  const hooks = { useState, useMemo: (make: () => unknown) => make() };
  return { ...react, ...hooks, default: { ...react, ...hooks } };
});
vi.mock('react-native', () => ({ ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: (s: unknown) => s } }));
vi.mock('@divitap/ui', () => ({
  ...Object.fromEntries(['Banner', 'Button', 'Card', 'Chip', 'Input', 'ListItem', 'Toggle', 'TopBar'].map((n) => [n, n])),
  tokens: { spacing: {} },
  type: {},
  useTheme: () => ({ colors: {} }),
}));
vi.mock('expo-file-system', () => ({ File: { pickFileAsync: () => h.pick() } }));
vi.mock('../../observability', () => ({ reportError: () => {} }));

import type { AppDataSnapshot } from '../../types/navigation';
import { ImportScreen, type ImportScreenProps } from '../ImportScreen';

const data = {
  locale: 'en', currentUserId: 'me', currentUserName: 'Alex', homeCurrency: 'CAD',
  groups: [], groupMembers: [], friends: [], ledgerEntries: [],
} as unknown as AppDataSnapshot;
const CSV = 'Date,Description,Category,Cost,Currency,Alex,Sam\n2026-01-05,Lunch,Food,20.00,CAD,10.00,-10.00\n';
const picked = (text: string, size = text.length) => async () => ({ canceled: false, result: { size, text: async () => text } });

let onImport: ImportScreenProps['onImport'];
type Props = { testID?: string; children?: unknown; onPress?: () => void; disabled?: boolean; title?: string };
function find(testID: string): Props | undefined {
  h.at = 0;
  const walk = (node: unknown): Props | undefined => {
    if (Array.isArray(node)) return node.map(walk).find(Boolean);
    const props = (node as ReactElement<Props> | null)?.props;
    if (!props) return undefined;
    return props.testID === testID ? props : walk(props.children);
  };
  return walk(ImportScreen({ data, onImport, onBack: () => {} }));
}
async function press(testID: string) {
  const button = find(testID);
  expect(button?.disabled).toBeFalsy();
  button!.onPress!();
  await new Promise((done) => setTimeout(done, 0));
}

describe('ImportScreen', () => {
  beforeEach(() => {
    h.state.length = 0;
    onImport = vi.fn(async () => {});
  });

  it('shows what a file would add, then imports it once', async () => {
    h.pick = picked(CSV);
    await press('import-choose-btn');
    expect(find('import-row-0')?.title).toBe('Lunch');
    expect(onImport).not.toHaveBeenCalled();
    await press('import-run-btn');
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(find('import-done-banner')).toBeDefined();
    expect(find('import-run-btn')).toBeUndefined();
  });

  it('says so when saving fails, and keeps the file for another try', async () => {
    h.pick = picked(CSV);
    onImport = vi.fn(async () => {
      throw new Error('disk full');
    });
    await press('import-choose-btn');
    await press('import-run-btn');
    expect(find('import-error-banner')).toBeDefined();
    expect(find('import-done-banner')).toBeUndefined();
    onImport = vi.fn(async () => {});
    await press('import-run-btn');
    expect(find('import-error-banner')).toBeUndefined();
    expect(find('import-done-banner')).toBeDefined();
  });

  it('refuses a file that is too big or cannot be read, and does nothing when none is chosen', async () => {
    h.pick = picked(CSV, 5_000_001);
    await press('import-choose-btn');
    expect(find('import-error-banner')).toBeDefined();
    expect(find('import-preview-card')).toBeUndefined();
    h.pick = async () => {
      throw new Error('no access');
    };
    await press('import-choose-btn');
    expect(find('import-error-banner')).toBeDefined();
    h.pick = async () => ({ canceled: true });
    await press('import-choose-btn');
    expect(find('import-error-banner')).toBeUndefined();
  });

  it('offers no import for a file with a broken line', async () => {
    h.pick = picked(CSV + '2026-01-06,Taxi,Travel,abc,CAD,5.00,-5.00\n');
    await press('import-choose-btn');
    expect(find('import-errors-card')).toBeDefined();
    expect(find('import-run-btn')).toBeUndefined();
  });
});
