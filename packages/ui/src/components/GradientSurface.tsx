import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

export interface GradientSurfaceProps {
  /** Gradient stops from top-left to bottom-right. */
  colors: readonly string[];
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

let nextId = 0;

/** A view with a diagonal linear-gradient fill (drawn with react-native-svg, no extra native module). */
export function GradientSurface({ colors, children, style, testID }: GradientSurfaceProps) {
  const id = React.useMemo(() => `divitap-grad-${nextId++}`, []);
  return (
    <View style={[styles.clip, style]} testID={testID}>
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {colors.map((c, i) => (
              <Stop key={`${c}-${i}`} offset={colors.length === 1 ? 0 : i / (colors.length - 1)} stopColor={c} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
});
