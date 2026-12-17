import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface BannerProps {
  tone?: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message?: string;
  action?: React.ReactNode;
  testID?: string;
}

export function Banner({
  tone = 'info',
  title,
  message,
  action,
  testID,
}: BannerProps) {
  const { colors } = useTheme();

  const config = (() => {
    switch (tone) {
      case 'warning':
        return {
          bg: colors.warningSoft,
          border: colors.warning,
          fg: colors.warning,
          Icon: AlertTriangle,
        };
      case 'error':
        return {
          bg: colors.negativeSoft,
          border: colors.negative,
          fg: colors.negative,
          Icon: AlertCircle,
        };
      case 'success':
        return {
          bg: colors.positiveSoft,
          border: colors.positive,
          fg: colors.positive,
          Icon: CheckCircle2,
        };
      case 'info':
      default:
        return {
          bg: colors.secondarySoft,
          border: colors.secondary,
          fg: colors.secondary,
          Icon: Info,
        };
    }
  })();

  const Icon = config.Icon;

  return (
    <View
      testID={testID}
      style={[
        styles.banner,
        {
          backgroundColor: config.bg,
          borderColor: config.border,
        },
      ]}
    >
      <View style={styles.row}>
        <Icon color={config.fg} size={20} />
        <View style={styles.copy}>
          <Text style={[styles.title, { color: config.fg }]}>{title}</Text>
          {message ? (
            <Text style={[styles.message, { color: colors.text }]}>{message}</Text>
          ) : null}
        </View>
      </View>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    padding: tokens.spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: tokens.spacing.sm,
  },
  copy: {
    flex: 1,
  },
  title: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
  message: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.xs,
  },
  action: {
    marginTop: tokens.spacing.sm,
  },
});
