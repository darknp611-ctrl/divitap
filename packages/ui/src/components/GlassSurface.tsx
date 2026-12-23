import React, { createContext, useContext, type ComponentRef, type RefObject } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import type { GlassMode } from '../theme/visualMode';

/** The content that glass blurs. Android needs it named; the app shell provides it. */
export const BlurTargetContext = createContext<RefObject<ComponentRef<typeof View> | null> | null>(null);

export interface GlassSurfaceProps {
  children?: React.ReactNode;
  radius: number;
  style?: StyleProp<ViewStyle>;
  /** Shows one look regardless of the phone, for the Design Playground. */
  forceMode?: GlassMode;
  testID?: string;
  onLayout?: React.ComponentProps<typeof View>['onLayout'];
}

/** Frosted surface: blur, tint and a bright hairline. Without blur it is an opaque panel with a clear outline. */
export function GlassSurface({ children, radius, style, forceMode, testID, onLayout }: GlassSurfaceProps) {
  const { colors, scheme, glass } = useTheme();
  const target = useContext(BlurTargetContext);
  const blur = (forceMode ?? glass) === 'blur';
  const alpha = (hex: string, opacity: number) => `${hex}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;
  return (
    <View
      testID={testID}
      onLayout={onLayout}
      style={[
        styles.base,
        {
          borderRadius: radius,
          borderColor: blur ? alpha(colors.glassEdge, scheme === 'dark' ? 0.2 : 0.9) : colors.outline,
          backgroundColor: blur ? 'transparent' : colors.glassFallback,
        },
        style,
      ]}
    >
      {blur ? (
        <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} pointerEvents="none">
          <BlurView
            style={StyleSheet.absoluteFill}
            tint={scheme}
            intensity={tokens.effects.blurIntensity[scheme]}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={target ?? undefined}
            // The default of 4 leaves text behind the bar readable.
            blurReductionFactor={1}
          />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: alpha(colors.glassTint, tokens.effects.glassTintOpacity[scheme]) }]} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ base: { borderWidth: 1, overflow: 'hidden' } });
