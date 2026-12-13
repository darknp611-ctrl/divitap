import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

export interface LogoProps {
  /** Rendered height in dp; width follows the mark's proportions. */
  size?: number;
  testID?: string;
}

// The mark: a geometric "J" with a separate dot, the captured payment. Same geometry as design/generate-brand-assets.py.
export function Logo({ size = 96, testID }: LogoProps) {
  const { colors } = useTheme();
  const width = (size * 468) / 564;

  return (
    <Svg
      width={width}
      height={size}
      viewBox="158 260 468 564"
      accessibilityRole="image"
      accessibilityLabel="DiviTap"
      testID={testID}
    >
      <Path d="M562 260 V590 A170 170 0 0 1 222 590" stroke={colors.primaryFill} strokeWidth={128} fill="none" />
      <Circle cx={392} cy={430} r={56} fill={colors.primaryFill} fillOpacity={0.4} />
    </Svg>
  );
}
