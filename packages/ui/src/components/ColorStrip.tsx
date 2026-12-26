import React, { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';
import { stripIndex } from '../theme/slide';
import { tokens } from '../theme/tokens';

const STEP = 68;

export interface ColorStripProps {
  selected: number;
  onSelect: (index: number) => void;
  /** Draws the logo in one colour. */
  renderItem: (index: number) => React.ReactNode;
  /** Holds {n}. */
  label: string;
}

/** The logo in every group colour, side by side. Swiping sideways brings another colour to the middle and picks it. */
export function ColorStrip({ selected, onSelect, renderItem, label }: ColorStripProps) {
  const [width, setWidth] = useState(0);
  const row = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const placed = useRef(false);
  const last = useRef(selected);
  const x = useRef(new Animated.Value(selected * STEP)).current;
  const count = tokens.groupColors.length;

  const follow = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = stripIndex(e.nativeEvent.contentOffset.x, STEP, count);
    if (!placed.current || next === last.current) return;
    last.current = next;
    onSelect(next);
  };

  return (
    <View style={styles.box} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} testID="group-color-strip">
      {width > 0 ? (
        <Animated.ScrollView
          ref={row}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={STEP}
          decelerationRate="fast"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: (width - STEP) / 2 }}
          onContentSizeChange={() => {
            if (placed.current) return;
            row.current?.scrollTo({ x: selected * STEP, animated: false });
            placed.current = true;
          }}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true, listener: follow })}
          scrollEventThrottle={16}
        >
          {tokens.groupColors.map((color, i) => {
            const near = [(i - 1) * STEP, i * STEP, (i + 1) * STEP];
            return (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={label.replace('{n}', String(i + 1))}
                accessibilityState={{ selected: i === selected }}
                onPress={() => row.current?.scrollTo({ x: i * STEP, animated: true })}
                style={styles.item}
                testID={`group-color-${i}`}
              >
                <Animated.View
                  style={{
                    opacity: x.interpolate({ inputRange: near, outputRange: [0.6, 1, 0.6], extrapolate: 'clamp' }),
                    transform: [{ scale: x.interpolate({ inputRange: near, outputRange: [0.62, 1.1, 0.62], extrapolate: 'clamp' }) }],
                  }}
                >
                  {renderItem(i)}
                </Animated.View>
              </Pressable>
            );
          })}
        </Animated.ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Always left to right, so a scroll position means the same colour in Arabic.
  box: { height: STEP, direction: 'ltr' },
  item: { width: STEP, height: STEP, alignItems: 'center', justifyContent: 'center' },
});
