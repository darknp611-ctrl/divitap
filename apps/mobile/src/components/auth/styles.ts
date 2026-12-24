import { StyleSheet } from 'react-native';
import { tokens } from '@divitap/ui';

/** Shared by the sign-in screen and its parts. */
export const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.md,
    gap: tokens.spacing.md,
  },
  modeRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  card: {
    gap: tokens.spacing.sm,
  },
  helperText: {
    fontSize: tokens.typography.sizes.body,
  },
  statusLabel: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
  eyeBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulesWrap: {
    gap: tokens.spacing.xs,
    marginBottom: tokens.spacing.sm,
  },
  ruleText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
  },
  consentRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: tokens.radius.sm,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentCopy: {
    flex: 1,
    fontSize: tokens.typography.sizes.caption,
  },
  errorText: {
    fontSize: tokens.typography.sizes.caption,
  },
  legalLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  forgotRow: {
    alignItems: 'flex-end',
  },
  capturePromptCard: {
    gap: tokens.spacing.sm,
  },
  promptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  promptIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptTitle: {
    flex: 1,
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  promptBody: {
    fontSize: tokens.typography.sizes.body,
  },
  debugHeading: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
  },
  debugRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  sheetBody: {
    fontSize: tokens.typography.sizes.body,
    lineHeight: 22,
  },
});
