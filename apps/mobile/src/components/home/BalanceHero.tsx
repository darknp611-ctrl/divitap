import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { balanceTone, computeConvertedNetBalances, listUnconvertedCurrencies, type LedgerEntry } from '@divitap/core';
import { Button, type, useTheme } from '@divitap/ui';
import { HeroCard } from '../HeroCard';
import { t, useT } from '../../i18n';
import { Icon } from '../Icon';
import { withAlpha } from '../../utils/color';
import { formatMoney } from '../../utils/money';
import type { AppDataSnapshot } from '../../types/navigation';
import { styles } from './styles';

/** What you are owed and what you owe, over every group and friend. */
export function BalanceHero({ data, ledger: activeLedger, onSyncNow, onOpenCurrency }: {
  data: AppDataSnapshot;
  ledger: readonly LedgerEntry[];
  onSyncNow: () => void;
  onOpenCurrency: () => void;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const { netHome, owedToYouMinor, youOweMinor } = useMemo(() => {
    const scopeBuckets = new Map<string, LedgerEntry[]>();
    for (const entry of activeLedger) {
      const scopeKey = entry.groupId
        ? `g:${entry.groupId}`
        : entry.friendLinkId
        ? `f:${entry.friendLinkId}`
        : 'direct';
      const arr = scopeBuckets.get(scopeKey);
      if (arr) arr.push(entry);
      else scopeBuckets.set(scopeKey, [entry]);
    }
    let owed = 0;
    let owe = 0;
    for (const bucket of scopeBuckets.values()) {
      const scopeNet =
        computeConvertedNetBalances(bucket, data.homeCurrency, activeLedger)[data.currentUserId] ?? 0;
      if (scopeNet > 0) owed += scopeNet;
      else if (scopeNet < 0) owe += Math.abs(scopeNet);
    }
    const net =
      computeConvertedNetBalances(activeLedger, data.homeCurrency)[data.currentUserId] ?? 0;
    return { netHome: net, owedToYouMinor: owed, youOweMinor: owe };
  }, [activeLedger, data.homeCurrency, data.currentUserId]);
  const unconverted = useMemo(
    () => listUnconvertedCurrencies(activeLedger, data.homeCurrency),
    [activeLedger, data.homeCurrency]
  );
  // Signed in, a change uploads by itself within seconds: the button would only flash and resize the card.
  const syncStuck = data.pendingOutboxCount > 0 && (!data.authEmail || data.lastSync?.ok === false);

  const balanceColor = { positive: colors.balancePositive, negative: colors.balanceNegative, neutral: colors.onPrimary }[balanceTone(netHome)];
  const groupCount = data.groups.filter((g) => !g.archivedAt).length;
  const netStatus =
    netHome > 0
      ? groupCount === 1 ? tr('uiNetPositiveAcross1Group') : tr('uiNetPositiveAcross0Groups', groupCount)
      : netHome < 0
      ? groupCount === 1 ? tr('uiNetNegativeAcross1Group') : tr('uiNetNegativeAcross0Groups', groupCount)
      : t(data.locale, 'homeAllSettledLabel');
  const money = (minor: number) => formatMoney(minor, data.homeCurrency);

  return (
    <HeroCard style={styles.heroCard} testID="balance-summary-card">
      <View style={styles.heroTopRow}>
        <Text style={[type.titleMd, { color: colors.onPrimary }]}>{t(data.locale, 'homeBalanceOverallLabel')}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('uiDisplayCurrency')}
          onPress={onOpenCurrency}
          testID="home-currency-btn"
          style={[styles.heroChip, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]}
        >
          <Text style={[type.labelLg, { color: colors.onPrimary }]}>{data.homeCurrency}</Text>
          <Icon name="expand-more" size={16} color={colors.onPrimary} />
        </Pressable>
      </View>
      <Text style={[type.displayLgMobile, { color: balanceColor }]} testID="home-net-balance-amount">
        {`${netHome > 0 ? '+' : netHome < 0 ? '-' : ''}${money(Math.abs(netHome)).replace(' ', '')}`}
      </Text>
      <View style={[styles.heroChip, styles.heroStatus, { backgroundColor: withAlpha(colors.onPrimary, 0.12) }]}>
        <Icon name="trending-up" size={16} color={colors.onPrimary} />
        <Text style={[type.labelLg, { color: colors.onPrimary }]}>{netStatus}</Text>
      </View>
      {unconverted.length > 0 ? (
        <Text style={[type.bodySm, { color: colors.onPrimary }]} testID="home-not-converted">
          {t(data.locale, 'balanceNotConverted').replace('{currencies}', unconverted.join(', '))}
        </Text>
      ) : null}

      <View style={styles.splitSummaryRow}>
        <View style={[styles.tile, { backgroundColor: colors.owed }]}>
          <View style={styles.splitLabelRow}>
            <View style={[styles.splitDot, { backgroundColor: colors.onOwed }]} />
            <Text style={[type.labelLg, { color: colors.onOwed }]}>{t(data.locale, 'homeYouAreOwedLabel')}</Text>
          </View>
          <Text style={[type.headlineLg, { color: colors.onOwed }]} testID="home-owed-to-you-amount">
            {money(owedToYouMinor).replace(' ', '')}
          </Text>
        </View>
        <View style={[styles.tile, { backgroundColor: colors.owe }]}>
          <View style={styles.splitLabelRow}>
            <View style={[styles.splitDot, { backgroundColor: colors.onOwe }]} />
            <Text style={[type.labelLg, { color: colors.onOwe }]}>{t(data.locale, 'homeYouOweLabel')}</Text>
          </View>
          <Text style={[type.headlineLg, { color: colors.onOwe }]} testID="home-you-owe-amount">
            {money(youOweMinor).replace(' ', '')}
          </Text>
        </View>
      </View>

      {syncStuck ? (
        <View style={styles.syncRow}>
          <Button
            label={`${t(data.locale, 'homeSyncPendingBtn')} (${data.pendingOutboxCount})`}
            variant="secondary"
            testID="home-sync-now-btn"
            onPress={onSyncNow}
          />
        </View>
      ) : null}
    </HeroCard>
  );
}
