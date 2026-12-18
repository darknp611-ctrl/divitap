import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { tokens, type, useTheme } from '@divitap/ui';
import type { MonthCashflow } from '@divitap/core';
import { shortMonth } from '../../utils/personalView';
import { withAlpha } from '../../utils/color';

const H = 84;
const BAR_W = 26;
const GAP = 8;

/** Income beside spending for a few months. The selected month is drawn at full strength. */
export function MonthBars({
  points,
  selectedMonthKey,
  textColor,
  incomeColor,
  spentColor,
  testID,
}: {
  points: readonly MonthCashflow[];
  selectedMonthKey: string;
  textColor: string;
  incomeColor: string;
  spentColor: string;
  testID?: string;
}) {
  const { reduceMotion } = useTheme();
  void reduceMotion;
  const [w, setW] = useState(0);
  const max = Math.max(1, ...points.flatMap((p) => [p.incomeMinor, p.expenseMinor]));
  const slot = points.length > 0 ? w / points.length : 0;
  const bar = (v: number) => Math.max(v > 0 ? 3 : 0, Math.round((v / max) * (H - 4)));

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={styles.wrap}
      testID={testID}
      accessibilityLabel={`Income and spending, ${points
        .map((p) => `${shortMonth(p.monthKey)} income ${p.incomeMinor} spent ${p.expenseMinor}`)
        .join('; ')}`}
    >
      {w > 0 ? (
        <Svg width={w} height={H}>
          <Rect x={0} y={H - 1} width={w} height={1} fill={withAlpha(textColor, 0.18)} />
          {points.map((p, i) => {
            const on = p.monthKey === selectedMonthKey;
            const cx = slot * i + slot / 2;
            const ih = bar(p.incomeMinor);
            const eh = bar(p.expenseMinor);
            return (
              <React.Fragment key={p.monthKey}>
                <Rect x={cx - BAR_W - GAP / 2} y={H - 1 - ih} width={BAR_W} height={ih} rx={8} fill={incomeColor} opacity={on ? 1 : 0.55} />
                <Rect x={cx + GAP / 2} y={H - 1 - eh} width={BAR_W} height={eh} rx={8} fill={spentColor} opacity={on ? 1 : 0.55} />
              </React.Fragment>
            );
          })}
        </Svg>
      ) : (
        <View style={{ height: H }} />
      )}
      <View style={styles.labels}>
        {points.map((p) => (
          <Text
            key={p.monthKey}
            style={[type.monoSm, styles.label, { color: textColor, opacity: p.monthKey === selectedMonthKey ? 1 : 0.6 }]}
          >
            {shortMonth(p.monthKey)}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: tokens.spacing.xs },
  labels: { flexDirection: 'row' },
  label: { flex: 1, textAlign: 'center' },
});
