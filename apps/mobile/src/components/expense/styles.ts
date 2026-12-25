import { StyleSheet } from 'react-native';
import { tokens } from '@divitap/ui';

/** Shared by the Add expense screen and its parts. */
export const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    paddingHorizontal: tokens.spacing.md,
    paddingTop: tokens.spacing.xs,
    paddingBottom: tokens.spacing.xl,
    gap: tokens.spacing.sm + tokens.spacing.xs,
  },
  card: {
    padding: tokens.spacing.md,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs + 2,
    minHeight: 34,
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm + tokens.spacing.xs,
  },
  pillLabel: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.semibold,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing.sm,
    marginBottom: tokens.spacing.sm,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
  sectionNote: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  cardLabel: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.medium,
    marginBottom: tokens.spacing.xs,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  headerPill: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    paddingVertical: tokens.spacing.xs,
  },
  pillText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.bold,
  },
  currencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 36,
  },
  smallPill: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.sm,
    minHeight: 36,
    justifyContent: 'center',
  },
  smallPillText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  descRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: tokens.radius.md, padding: 6, marginTop: tokens.spacing.sm },
  descInput: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: tokens.spacing.xs,
    fontSize: tokens.typography.sizes.body,
  },
  amountGap: { marginTop: tokens.spacing.sm },
  panel: { padding: tokens.spacing.md, gap: tokens.spacing.sm },
  subHead: { fontSize: tokens.typography.sizes.body, fontWeight: tokens.typography.weights.medium },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  segment: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    padding: 2,
  },
  segmentItem: {
    paddingHorizontal: tokens.spacing.sm,
    paddingVertical: tokens.spacing.xs,
    borderRadius: tokens.radius.pill,
  },
  segmentText: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.bold,
  },
  checkChip: {
    borderWidth: 1,
    borderRadius: tokens.radius.pill,
    paddingHorizontal: tokens.spacing.md,
    minHeight: 34,
    justifyContent: 'center',
  },
  checkChipText: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.bold,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  gridCell: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 40,
    borderRadius: tokens.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridText: {
    fontSize: tokens.typography.sizes.body - 1,
    fontWeight: tokens.typography.weights.bold,
  },
  splitInputs: {
    marginTop: tokens.spacing.md,
    gap: tokens.spacing.sm,
  },
  error: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
});
