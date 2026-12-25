import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { tokens, type, useTheme } from '@divitap/ui';
import { useT } from '../i18n';

export interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  testID?: string;
}

export function ScreenHeader({ title, subtitle, onBack, right, testID }: ScreenHeaderProps) {
  const tr = useT();
  const { colors } = useTheme();

  return (
    <View style={styles.row} testID={testID}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('uiBack')}
          onPress={onBack}
          testID="screen-back-btn"
          style={({ pressed }) => [
            styles.backBtn,
            { backgroundColor: 'transparent', borderColor: colors.border, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <ArrowLeft color={colors.text} size={20} />
        </Pressable>
      ) : null}
      <View style={styles.titleWrap}>
        <Text
          style={[onBack ? type.headlineMd : type.displayLgMobile, { color: colors.text }]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[type.bodySm, { color: colors.textMuted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.lg,
    paddingBottom: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  backBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: tokens.radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
  },
  title: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
  },
  titleLarge: {
    fontSize: tokens.typography.sizes.display,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.xs,
  },
  right: {
    alignItems: 'flex-end',
  },
});
