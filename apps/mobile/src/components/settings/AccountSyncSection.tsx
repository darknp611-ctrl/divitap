import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { User } from 'lucide-react-native';
import type { OutboxMutation } from '@divitap/core';
import { Button, Card, ListItem, Toggle, tokens, useTheme } from '@divitap/ui';
import { t } from '../../i18n';
import { reportError } from '../../observability';
import { confirmDestructive } from '../../utils/confirm';
import type { AppDataSnapshot, Route } from '../../types/navigation';
import { SettingsSection } from '../SettingsSection';

function conflictLabel(data: AppDataSnapshot, item: OutboxMutation): string {
  const fill = (key: 'conflictGroup' | 'conflictMember' | 'conflictFriend', name: string) =>
    t(data.locale, key).replace('{name}', name);
  if (item.entityType === 'group_update')
    return fill('conflictGroup', data.groups.find((g) => g.id === item.entityId)?.name ?? '');
  if (item.entityType === 'group_member_update')
    return fill('conflictMember', data.groupMembers.find((m) => m.id === item.entityId)?.displayName ?? '');
  return fill('conflictFriend', data.friends.find((f) => f.id === item.entityId)?.displayName ?? '');
}

export interface AccountSyncSectionProps {
  data: AppDataSnapshot;
  onSyncNow: () => Promise<void>;
  onTogglePersonalSync: (on: boolean) => Promise<void>;
  onResolveConflict: (item: OutboxMutation, choice: 'mine' | 'theirs') => Promise<void>;
  onRetryFailed: (id: string) => Promise<void>;
  onNavigate: (route: Route) => void;
}

/** Account & Sync card (always open) plus the conflicts card when there are conflicts. */
export function AccountSyncSection({ data, onSyncNow, onTogglePersonalSync, onResolveConflict, onRetryFailed, onNavigate }: AccountSyncSectionProps) {
  const { colors } = useTheme();
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const applyPersonalSync = async (on: boolean) => {
    setSyncBusy(true);
    setSyncError(null);
    try {
      await onTogglePersonalSync(on);
    } catch (err) {
      reportError(err, 'personal-sync');
      setSyncError(
        on
          ? 'Personal sync is still off. Check your connection and try again.'
          : 'The copy was not deleted, so personal sync is still on. Check your connection and try again.'
      );
    } finally {
      setSyncBusy(false);
    }
  };
  const handlePersonalSync = (on: boolean) => {
    if (syncBusy) return;
    if (on) {
      void applyPersonalSync(true);
      return;
    }
    confirmDestructive(
      data.locale,
      'Turn off personal sync?',
      'This deletes the copy in your account for all your devices. Everything on this phone stays.',
      'Turn off and delete',
      () => void applyPersonalSync(false)
    );
  };
  return (
    <>
      <SettingsSection
        testID="settings-account-card"
        title="Account & Sync"
        subtitle={`${data.authEmail ? `Signed in: ${data.authEmail}` : 'Offline local-first mode'} • Outbox: ${data.pendingOutboxCount}`}
        icon={User}
        badge={data.authEmail ? 'Cloud' : 'Local'}
        open
      >
        <Text style={[styles.body, { color: colors.textMuted }]}>
          Pending outbox: {data.pendingOutboxCount} | Conflicts: {data.conflictOutboxCount}
        </Text>
        {data.lastSync ? (
          <Text
            style={[styles.body, { color: data.lastSync.ok ? colors.textMuted : colors.negative }]}
            testID="settings-last-sync"
          >
            {data.lastSync.ok
              ? t(data.locale, 'syncLastOk').replace('{time}', new Date(data.lastSync.atMs).toLocaleString())
              : t(data.locale, 'syncLastFailed').replace('{error}', data.lastSync.error ?? '')}
          </Text>
        ) : null}
        {data.failedItems.map((item, idx) => (
          <ListItem
            key={item.id}
            title={t(data.locale, 'syncFailedItem')}
            subtitle={item.lastError ?? undefined}
            testID={`sync-failed-item-${idx}`}
            right={
              <Button
                label={t(data.locale, 'syncTryAgain')}
                variant="ghost"
                testID={`sync-failed-retry-${idx}`}
                onPress={() => void onRetryFailed(item.id)}
              />
            }
          />
        ))}
        {data.authEmail ? (
          <Toggle
            label="Sync personal entries"
            description={
              syncBusy
                ? 'Working...'
                : 'Keeps a private copy of your profiles, expenses and earnings in your account, for your other devices. Friends and groups never see it.'
            }
            value={data.personalSyncOn}
            onValueChange={handlePersonalSync}
            testID="settings-personal-sync-toggle"
          />
        ) : (
          <Text style={[styles.body, { color: colors.textMuted }]} testID="settings-personal-sync-hint">
            Personal entries stay on this phone. Sign in if you want a private copy for your other devices.
          </Text>
        )}
        {syncError ? (
          <Text style={[styles.body, { color: colors.negative }]} testID="settings-personal-sync-error" accessibilityLiveRegion="polite">
            {syncError}
          </Text>
        ) : null}
        <View style={styles.btnRow}>
          <View style={styles.rowBtn}>
            <Button
              label={data.authEmail ? 'Manage Account' : 'Sign In / Create'}
              variant="primary"
              testID="settings-auth-btn"
              onPress={() => onNavigate({ name: 'auth' })}
            />
          </View>
          <View style={styles.rowBtn}>
            <Button label="Sync Outbox Now" variant="secondary" testID="settings-sync-btn" onPress={() => void onSyncNow()} />
          </View>
        </View>
      </SettingsSection>

      {data.conflictItems.length > 0 ? (
        <Card testID="settings-conflicts-card">
          <Text style={[styles.sectionTitle, { color: colors.text }]}>{t(data.locale, 'conflictsTitle')}</Text>
          <Text style={[styles.body, { color: colors.textMuted }]}>{t(data.locale, 'conflictsHint')}</Text>
          {data.conflictItems.map((item, idx) => (
            <ListItem
              key={item.id}
              title={conflictLabel(data, item)}
              testID={`conflict-item-${idx}`}
              right={
                <View style={styles.btnStack}>
                  <Button
                    label={t(data.locale, 'conflictKeepMine')}
                    variant="secondary"
                    testID={`conflict-keep-mine-${idx}`}
                    onPress={() => void onResolveConflict(item, 'mine')}
                  />
                  <Button
                    label={t(data.locale, 'conflictUseTheirs')}
                    variant="ghost"
                    testID={`conflict-use-theirs-${idx}`}
                    onPress={() => void onResolveConflict(item, 'theirs')}
                  />
                </View>
              }
            />
          ))}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  btnRow: { flexDirection: 'row', gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  rowBtn: { flex: 1 },
  sectionTitle: { fontSize: tokens.typography.sizes.title, fontWeight: tokens.typography.weights.bold, marginBottom: tokens.spacing.xs },
  body: { fontSize: tokens.typography.sizes.body, marginBottom: tokens.spacing.xs },
  btnStack: { gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
});
