import { useRef } from 'react';
import { Animated } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

/** Shrinks a control slightly while it is held and lets it spring back. Still when motion is reduced. */
export function usePressScale(pressedScale = 0.97) {
  const { reduceMotion } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () => {
    if (!reduceMotion) Animated.timing(scale, { toValue: pressedScale, duration: tokens.motion.fast, useNativeDriver: true }).start();
  };
  const onPressOut = () => {
    if (!reduceMotion) Animated.spring(scale, { toValue: 1, friction: 6, tension: 160, useNativeDriver: true }).start();
  };
  return { onPressIn, onPressOut, scaleStyle: { transform: [{ scale }] } };
}
