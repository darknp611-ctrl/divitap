import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { flyPath, type FlyRect } from '../theme/flyPath';

const FLY_MS = 620;
const BIN = 56;

export interface FlyOutProps {
  /** Where the card is now and where it lands, both relative to this component's parent. */
  from: FlyRect;
  to: { readonly x: number; readonly y: number };
  /** Draws a bin at the target that fades in and out with the flight. */
  showBin?: boolean;
  onDone: () => void;
  children: React.ReactNode;
}

/** A copy of a card that shrinks into a target. Reduced motion skips the flight and finishes at once. */
export function FlyOut({ from, to, showBin = false, onDone, children }: FlyOutProps) {
  const { colors, reduceMotion } = useTheme();
  const drop = useRef(new Animated.Value(0)).current;
  // Sideways runs on another curve than the drop, which bends the line into an arc.
  const side = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (reduceMotion) {
      done.current();
      return;
    }
    const flight = Animated.parallel([
      Animated.timing(drop, { toValue: 1, duration: FLY_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.timing(side, { toValue: 1, duration: FLY_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    // An interrupted flight (the screen closed) still applies the decision.
    flight.start(() => done.current());
    return () => flight.stop();
  }, [drop, side, reduceMotion]);

  if (reduceMotion) return null;
  const { dx, dy } = flyPath(from, to);
  return (
    <View style={[StyleSheet.absoluteFill, styles.ltr]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {showBin ? (
        <Animated.View
          testID="transient-trash"
          style={[
            styles.bin,
            {
              left: to.x - BIN / 2,
              top: to.y - BIN / 2,
              backgroundColor: colors.oweContainer,
              borderColor: colors.owe,
              opacity: drop.interpolate({ inputRange: [0, 0.2, 0.85, 1], outputRange: [0, 1, 1, 0] }),
              transform: [{ scale: drop.interpolate({ inputRange: [0, 0.2, 0.8, 0.9, 1], outputRange: [0.7, 1, 1, 1.15, 0.9] }) }],
            },
          ]}
        >
          <MaterialIcons name="delete" size={26} color={colors.onOweContainer} />
        </Animated.View>
      ) : null}
      <Animated.View
        style={{
          position: 'absolute',
          left: from.x,
          top: from.y,
          width: from.width,
          height: from.height,
          opacity: drop.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 0.9, 0] }),
          transform: [
            { translateX: side.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
            { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
            { scale: drop.interpolate({ inputRange: [0, 1], outputRange: [1, 0.12] }) },
          ],
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Positions are measured from the left edge; in Arabic React Native would mirror them.
  ltr: { direction: 'ltr' },
  bin: { position: 'absolute', width: BIN, height: BIN, borderRadius: BIN / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
