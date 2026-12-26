import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { tokens, useTheme } from '@divitap/ui';
import { Icon, type IconName } from './Icon';
import { useT } from '../i18n';

/** Round category button: its icon and colour follow the detected category and pop when they change. */
export function CategoryOrb({
  icon,
  fill,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  fill: string;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const tr = useT();
  const { colors, reduceMotion } = useTheme();
  const pop = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) return;
    pop.setValue(0.7);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 160, useNativeDriver: true }).start();
  }, [icon, pop, reduceMotion]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('uiCategory0TapToChange', label)}
      onPress={onPress}
      testID={testID}
    >
      <Animated.View style={[styles.orb, { backgroundColor: fill, transform: [{ scale: pop }] }]}>
        <Icon name={icon} size={24} color={colors.onPrimary} />
        <View style={[styles.caret, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="expand-more" size={10} color={colors.text} />
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  orb: { width: 44, height: 44, borderRadius: tokens.radius.md, alignItems: 'center', justifyContent: 'center' },
  caret: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
