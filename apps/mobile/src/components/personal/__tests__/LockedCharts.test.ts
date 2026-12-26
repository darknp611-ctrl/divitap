import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ os: 'android', glass: 'blur' }));
vi.mock('react-native', () => ({
  Platform: { get OS() { return h.os; } },
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  Text: 'Text',
  View: 'View',
}));
vi.mock('@divitap/ui', () => ({
  Button: 'Button',
  tokens: { spacing: {}, radius: {}, effects: { glassTintOpacity: { light: 0.66, dark: 0.72 } } },
  type: {},
  useTheme: () => ({ colors: { surfaceLow: 'surface', glassFallback: 'solid-cover' }, scheme: 'dark', glass: h.glass }),
}));
vi.mock('../../../i18n', () => ({ useT: () => (key: string) => key }));
vi.mock('../../Icon', () => ({ Icon: 'Icon' }));

import { LockedCharts } from '../LockedCharts';

type Props = { testID?: string; children?: unknown; style?: unknown; onPress?: () => void; pointerEvents?: string; importantForAccessibility?: string };
function find(testID: string, onUpgrade = () => {}): Props {
  const walk = (node: unknown): Props | undefined => {
    if (Array.isArray(node)) return node.map(walk).find(Boolean);
    const props = (node as ReactElement<Props> | null)?.props;
    if (!props) return undefined;
    return props.testID === testID ? props : walk(props.children);
  };
  return walk(LockedCharts({ children: 'amounts', onUpgrade }))!;
}
const style = (id: string) => Object.assign({}, ...(find(id).style as unknown[]).filter(Boolean)) as { filter?: unknown; backgroundColor?: string };

describe('LockedCharts', () => {
  beforeEach(() => {
    h.os = 'android';
    h.glass = 'blur';
  });

  it('blurs the charts and keeps taps and screen readers out', () => {
    expect(style('personal-charts-blurred').filter).toBeDefined();
    expect(find('personal-charts-blurred')).toMatchObject({ pointerEvents: 'none', importantForAccessibility: 'no-hide-descendants' });
  });

  it.each([['android', 'solid'], ['ios', 'blur']])('hides them behind a solid cover where they cannot be blurred (%s, %s)', (os, glass) => {
    h.os = os;
    h.glass = glass;
    expect(style('personal-charts-blurred').filter).toBeUndefined();
    expect(style('personal-charts-cover').backgroundColor).toBe('solid-cover');
  });

  it('opens the upgrade page', () => {
    const onUpgrade = vi.fn();
    find('personal-charts-upgrade-btn', onUpgrade).onPress!();
    expect(onUpgrade).toHaveBeenCalledTimes(1);
  });
});
