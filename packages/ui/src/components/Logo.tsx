import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { type ImageSourcePropType } from 'react-native';

// Metro bundles the PNG; TypeScript cannot type a relative image import, so require it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mark = require('../../assets/divitap-mark-white.png') as ImageSourcePropType;

export interface LogoProps {
  /** Rendered size in dp (the logo is square). */
  size?: number;
  /** Draw only the white mark, for use on a coloured tile. */
  markOnly?: boolean;
  testID?: string;
}

/** The DiviTap logo: the white tap-and-split "D" mark on the brand aqua tile. Source art: design/brand/. */
export function Logo({ size = 96, markOnly = false, testID }: LogoProps) {
  const { colors } = useTheme();
  const image = (
    <Image
      source={mark}
      style={{ width: markOnly ? size : size * 0.78, height: markOnly ? size : size * 0.78 }}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel="DiviTap"
      testID={markOnly ? testID : undefined}
    />
  );
  if (markOnly) return image;
  return (
    <View
      testID={testID}
      style={[styles.tile, { width: size, height: size, borderRadius: size * 0.24, backgroundColor: colors.primaryFill }]}
    >
      {image}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
