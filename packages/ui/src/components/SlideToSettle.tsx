import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View, type ViewProps } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { Check } from 'lucide-react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { compactText, type } from '../theme/typography';
import { slideAccepted, slideOffset } from '../theme/slide';

/** Touches that start this close to the row's left side are left to Android's back gesture. */
const EDGE_INSET = 24;

export type SlideA11y = Pick<ViewProps, 'accessibilityActions' | 'onAccessibilityAction'>;

export interface SlideToSettleProps {
  /** Shown behind the row while it moves, and read out as the row's action. */
  label: string;
  /** Off when nothing is owed: the row does not move. */
  disabled?: boolean;
  /** The slide only asks: the caller shows a confirmation before anything is saved. */
  onSlide: () => void;
  radius?: number;
  /** Draws the row. Spread `a11y` on its focusable element: it offers the slide as an action to screen readers. */
  children: (a11y: SlideA11y) => React.ReactNode;
  testID?: string;
}

/** Wraps a list row: slide it from left to right to settle. Vertical movement always scrolls the list. */
export function SlideToSettle({ label, disabled = false, onSlide, radius = tokens.radius.lg, children, testID }: SlideToSettleProps) {
  const { colors, reduceMotion } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);

  const goHome = () => {
    if (reduceMotion) x.setValue(0);
    else Animated.timing(x, { toValue: 0, duration: tokens.motion.base, useNativeDriver: true }).start();
  };
  const pan = usePanGesture({
    enabled: !disabled,
    disableReanimated: true,
    activeOffsetX: 15,
    failOffsetX: -10,
    failOffsetY: [-10, 10],
    hitSlop: { left: -EDGE_INSET },
    onUpdate: (e) => x.setValue(slideOffset(e.translationX, width)),
    onDeactivate: (e) => {
      if (!e.canceled && slideAccepted(e.translationX, width)) onSlide();
    },
    onFinalize: goHome,
  });

  const a11y: SlideA11y = disabled
    ? {}
    : {
        accessibilityActions: [{ name: 'settle', label }],
        onAccessibilityAction: (e) => {
          if (e.nativeEvent.actionName === 'settle') onSlide();
        },
      };

  return (
    <View testID={testID} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {disabled ? null : (
        <Animated.View
          style={[
            styles.behind,
            {
              borderRadius: radius,
              backgroundColor: colors.owedContainer,
              // Hidden at rest: the rows are partly see-through.
              opacity: x.interpolate({ inputRange: [0, 12], outputRange: [0, 1], extrapolate: 'clamp' }),
            },
          ]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          pointerEvents="none"
        >
          <Check color={colors.onOwedContainer} size={20} />
          <Text {...compactText} style={[type.labelLg, { color: colors.onOwedContainer }]} numberOfLines={1}>
            {label}
          </Text>
        </Animated.View>
      )}
      <GestureDetector gesture={pan}>
        <Animated.View collapsable={false} style={{ transform: [{ translateX: x }] }}>
          {children(a11y)}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  behind: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    paddingHorizontal: tokens.spacing.md,
  },
});
