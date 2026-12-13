import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { UserPlus } from 'lucide-react-native';
import { computeConvertedNetBalances, resolveEffectiveExpenses } from '@divitap/core';
import {
  Amount,
  Avatar,
  Button,
  Card,
  EmptyState,
  Input,
  ListItem,
  tokens,
  useTheme,
} from '@divitap/ui';
import { ScreenHeader } from '../components/ScreenHeader';
import { PageTitle } from '../components/PageTitle';
import { t } from '../i18n';
import type { AppDataSnapshot, Route } from '../types/navigation';

export interface FriendsScreenProps {
  data: AppDataSnapshot;
  selectedFriendId: string | null;
  onSelectFriend: (friendId: string | null) => void;
  onAddFriend: (displayName: string, placeholderEmail: string | null) => Promise<void>;
  onClaimFriend: (friendId: string, email: string) => Promise<void>;
  onRemoveFriend: (friendId: string) => Promise<void>;
  onNavigate: (route: Route) => void;
}

export function FriendsScreen({
  data,
  selectedFriendId,
  onSelectFriend,
  onAddFriend,
  onClaimFriend,
  onRemoveFriend,
  onNavigate,
}: FriendsScreenProps) {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedFriend = data.friends.find((f) => f.id === selectedFriendId) ?? null;

  const handleAdd = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onAddFriend(name.trim(), email.trim() || null);
      setName('');
      setEmail('');
    } finally {
      setBusy(false);
    }
  };

  if (selectedFriend) {
    const friendEntries = data.ledgerEntries.filter(
      (e) =>
        e.friendLinkId === selectedFriend.id ||
        e.splits.some((s) => s.participantId === selectedFriend.id) ||
        e.payers.some((p) => p.participantId === selectedFriend.id)
    );
    const balances = computeConvertedNetBalances(friendEntries, data.homeCurrency);
    const friendBal = balances[selectedFriend.id] ?? 0;
    // If friend's balance is negative, friend owes us (so we are owed); if positive, we owe friend.
    const myPerspective = -friendBal;
    const handleRemove = () => {
      const friend = selectedFriend;
      // Removing hides the friend; an open balance would then be impossible to settle.
      if (myPerspective !== 0) {
        Alert.alert('Settle up first', `You and ${friend.displayName} still have a balance. Settle it before removing them.`);
        return;
      }
      Alert.alert('Remove friend?', `${friend.displayName} will disappear from your friends. Past expenses stay in your history.`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => void onRemoveFriend(friend.id).then(() => onSelectFriend(null)),
        },
      ]);
    };
    const resolved = resolveEffectiveExpenses(friendEntries)
      .filter((r) => !r.isDeleted)
      .reverse();

    return (
      <View style={styles.root} testID="friend-detail-screen">
        <ScreenHeader
          title={selectedFriend.displayName}
          subtitle={
            selectedFriend.friendUserId
              ? 'Claimed account'
              : `Placeholder${selectedFriend.placeholderEmail ? ` • ${selectedFriend.placeholderEmail}` : ''}`
          }
          onBack={() => onSelectFriend(null)}
        />
        <ScrollView contentContainerStyle={styles.container}>
          <Card>
            <View style={styles.balanceRow}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>1:1 Balance</Text>
              <Amount
                amountMinor={myPerspective}
                currency={data.homeCurrency}
                direction={myPerspective > 0 ? 'owed' : myPerspective < 0 ? 'owe' : 'neutral'}
                label={myPerspective === 0 ? 'settled' : undefined}
              />
            </View>
            <View style={styles.actionsRow}>
              <Button
                label="Add Expense"
                style={styles.flexBtn}
                testID="friend-detail-add-expense-btn"
                onPress={() =>
                  onNavigate({ name: 'addExpense', defaultFriendId: selectedFriend.id })
                }
              />
              <Button
                label="Settle Up"
                variant="secondary"
                style={styles.flexBtn}
                testID="friend-detail-settle-btn"
                onPress={() =>
                  onNavigate({
                    name: 'settleUp',
                    friendId: selectedFriend.id,
                    fromId: myPerspective < 0 ? data.currentUserId : selectedFriend.id,
                    toId: myPerspective < 0 ? selectedFriend.id : data.currentUserId,
                    suggestedAmountMinor: Math.abs(myPerspective),
                    currency: data.homeCurrency,
                  })
                }
              />
            </View>
          </Card>

          {!selectedFriend.friendUserId ? (
            <Card testID="claim-placeholder-card">
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Claim Placeholder Member
              </Text>
              <Input
                label="Friend Email to Claim"
                value={claimEmail}
                onChangeText={setClaimEmail}
                placeholder={selectedFriend.placeholderEmail ?? 'friend@example.com'}
                keyboardType="email-address"
                autoCapitalize="none"
                testID="claim-friend-email-input"
              />
              <Button
                label="Mark as Claimed"
                variant="secondary"
                testID="claim-friend-btn"
                onPress={() =>
                  void onClaimFriend(
                    selectedFriend.id,
                    claimEmail.trim() || selectedFriend.placeholderEmail || 'claimed@divitap.app'
                  )
                }
              />
            </Card>
          ) : null}

          <Card>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Shared Ledger</Text>
            {resolved.length === 0 ? (
              <Text style={[styles.muted, { color: colors.textMuted }]}>
                No expenses with {selectedFriend.displayName} yet.
              </Text>
            ) : (
              resolved.map((res, idx) => (
                <ListItem
                  key={res.rootId}
                  title={res.effectiveEntry.description}
                  subtitle={`Split: ${res.effectiveEntry.splitType ?? 'equal'}`}
                  testID={`friend-expense-item-${idx}`}
                  right={
                    <Amount
                      amountMinor={res.effectiveEntry.amountMinor}
                      currency={res.effectiveEntry.currency}
                    />
                  }
                  onPress={() => onNavigate({ name: 'expenseDetail', rootEntryId: res.rootId })}
                />
              ))
            )}
          </Card>

          <Button
            label="Remove friend"
            variant="destructive"
            testID="friend-detail-remove-btn"
            onPress={handleRemove}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} testID="friends-screen">
      <PageTitle
        title={t(data.locale, 'navFriends')}
        badge={data.friends.length > 0 ? `${data.friends.length} ${data.friends.length === 1 ? 'friend' : 'friends'}` : undefined}
        testID="friends-count-badge"
      />

      <Card testID="add-friend-card">
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Add Friend or Placeholder</Text>
        <Input
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Jordan"
          testID="friend-name-input"
        />
        <Input
          label="Email (optional for placeholder)"
          value={email}
          onChangeText={setEmail}
          placeholder="jordan@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          testID="friend-email-input"
        />
        <Button
          label="Add Friend"
          disabled={busy || !name.trim()}
          icon={<UserPlus color={colors.onPrimary} size={18} />}
          testID="add-friend-btn"
          onPress={() => void handleAdd()}
        />
      </Card>

      {data.friends.length === 0 ? (
        <Card>
          <EmptyState
            title="No friends added yet"
            description="Add a friend (even without an account) to track 1:1 expenses."
            testID="friends-empty-state"
          />
        </Card>
      ) : (
        <Card testID="friends-list-card">
          {data.friends.map((f, idx) => {
            const entries = data.ledgerEntries.filter(
              (e) =>
                e.friendLinkId === f.id ||
                e.splits.some((s) => s.participantId === f.id) ||
                e.payers.some((p) => p.participantId === f.id)
            );
            const friendBal = computeConvertedNetBalances(entries, data.homeCurrency)[f.id] ?? 0;
            const myPerspective = -friendBal;
            return (
              <ListItem
                key={f.id}
                title={f.displayName}
                subtitle={f.friendUserId ? 'Claimed' : 'Placeholder'}
                left={<Avatar name={f.displayName} />}
                testID={`friend-item-${idx}`}
                right={
                  <Amount
                    amountMinor={myPerspective}
                    currency={data.homeCurrency}
                    direction={myPerspective > 0 ? 'owed' : myPerspective < 0 ? 'owe' : 'neutral'}
                    label={myPerspective === 0 ? 'settled' : undefined}
                  />
                }
                onPress={() => onSelectFriend(f.id)}
              />
            );
          })}
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.md,
  },
  screenTitle: {
    fontSize: tokens.typography.sizes.display,
    fontWeight: tokens.typography.weights.bold,
  },
  sectionTitle: {
    fontSize: tokens.typography.sizes.title,
    fontWeight: tokens.typography.weights.bold,
    marginBottom: tokens.spacing.sm,
  },
  muted: {
    fontSize: tokens.typography.sizes.body,
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: tokens.spacing.md,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
  },
  flexBtn: {
    flex: 1,
  },
});
