import React, { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { friendCode } from '@divitap/core';
import { Button, Card, Input, ListItem, tokens, useTheme } from '@divitap/ui';
import type { LocalGroup } from '../data/localDb';
import {
  acceptFriendInvite,
  acceptGroupInvite,
  createGroupInvite,
  declineGroupInvite,
  flushOutboxToSupabase,
  listMyInvitations,
  type GroupInvitation,
} from '../data/repository';
import { t, type AppLocale, type TranslationKey, useT } from '../i18n';
import { inviteLink } from '../utils/inviteLink';

const fill = (locale: AppLocale, key: TranslationKey, values: Record<string, string>) =>
  t(locale, key).replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');

/** Group detail: invite by shared code or by email (Design 2). The phone channel waits for an SMS provider. */
export function InviteCard({
  group,
  locale,
  signedIn,
  bare = false,
}: {
  group: LocalGroup;
  locale: AppLocale;
  signedIn: boolean;
  /** Content only, for a bottom sheet that has its own title. */
  bare?: boolean;
}) {
  const { colors } = useTheme();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const invite = async (channel: 'link' | 'email') => {
    setBusy(true);
    setMessage(null);
    setCode(null);
    try {
      // The server only accepts invites to groups it already has.
      await flushOutboxToSupabase();
      const created = await createGroupInvite({ groupId: group.id, channel, target: channel === 'email' ? email : null, memberId: null });
      if (channel === 'link' && created) {
        setCode(created);
        setMessage(fill(locale, 'inviteCodeReady', { code: created }));
        await Share.share({ message: fill(locale, 'inviteShareMessage', { group: group.name, link: inviteLink(created), code: created }) });
      } else {
        // Same words whether or not the address has an account: the inviter learns nothing.
        setMessage(t(locale, 'inviteSaved'));
        setEmail('');
      }
    } catch {
      setMessage(t(locale, 'inviteFailed'));
    } finally {
      setBusy(false);
    }
  };

  const Wrap = bare ? View : Card;
  return (
    <Wrap testID="group-invite-card">
      {bare ? null : <Text style={[styles.title, { color: colors.text }]}>{t(locale, 'inviteTitle')}</Text>}
      {!signedIn ? (
        <Text style={[styles.body, { color: colors.textMuted }]}>{t(locale, 'inviteSignIn')}</Text>
      ) : (
        <View style={styles.stack}>
          <Button
            label={t(locale, 'inviteShareCodeBtn')}
            variant="secondary"
            disabled={busy}
            testID="invite-share-code-btn"
            onPress={() => void invite('link')}
          />
          {code ? (
            <Text style={[styles.code, { color: colors.text }]} selectable testID="invite-code">
              {code}
            </Text>
          ) : null}
          <Input
            label={t(locale, 'inviteEmailLabel')}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            testID="invite-email-input"
          />
          <Button
            label={t(locale, 'inviteEmailBtn')}
            variant="secondary"
            disabled={busy || !email.trim()}
            testID="invite-email-btn"
            onPress={() => void invite('email')}
          />
        </View>
      )}
      {message ? (
        <Text style={[styles.body, { color: colors.text }]} testID="invite-message">
          {message}
        </Text>
      ) : null}
    </Wrap>
  );
}

/** Groups list: join with a code, and invitations sent to your email. */
export function JoinCard({
  locale,
  signedIn,
  initialCode,
  onJoined,
  section = 'all',
  onCancel,
}: {
  locale: AppLocale;
  signedIn: boolean;
  initialCode?: string | null;
  onJoined: () => Promise<void>;
  /** 'code': bare code form for a sheet. 'invitations': a card shown only when there are some. */
  section?: 'all' | 'code' | 'invitations';
  /** Shows Cancel next to Join (sheet use). */
  onCancel?: () => void;
}) {
  const tr = useT();
  const { colors } = useTheme();
  const [code, setCode] = useState(initialCode ?? '');
  const [invitations, setInvitations] = useState<GroupInvitation[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!signedIn) return;
    try {
      setInvitations(await listMyInvitations());
    } catch {
      setInvitations([]);
    }
  }, [signedIn]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (initialCode) setCode(initialCode);
  }, [initialCode]);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage(done);
      setCode('');
      await onJoined();
    } catch {
      setMessage(t(locale, 'joinFailed'));
    } finally {
      setBusy(false);
      await load();
    }
  };

  if (!signedIn) {
    return section === 'code' ? (
      <Text style={[styles.body, { color: colors.textMuted }]}>{t(locale, 'inviteSignIn')}</Text>
    ) : null;
  }
  if (section === 'invitations' && invitations.length === 0 && !message) return null;
  const Wrap = section === 'code' ? View : Card;
  return (
    <Wrap testID="join-group-card">
      {section === 'all' ? <Text style={[styles.title, { color: colors.text }]}>{t(locale, 'joinTitle')}</Text> : null}
      {section !== 'invitations' ? (
        <>
          <Input
            label={t(locale, 'joinCodeLabel')}
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            placeholder="ABCD-EFGH-JKMN-PQRS"
            testID="join-code-input"
          />
          <View style={styles.actions}>
            {onCancel ? (
              <Button label={tr('authCancel')} variant="destructive" onPress={onCancel} testID="join-cancel-btn" />
            ) : null}
            <Button
              label={t(locale, 'joinBtn')}
              style={styles.flex}
              disabled={busy || code.trim().length < 16}
              testID="join-code-btn"
              onPress={() => {
                const friend = friendCode(code);
                void (friend
                  ? run(() => acceptFriendInvite(friend), t(locale, 'friendLinkDone'))
                  : run(() => acceptGroupInvite({ code }), t(locale, 'joinDoneNoName')));
              }}
            />
          </View>
        </>
      ) : null}
      {section !== 'code' && invitations.length > 0 ? (
        <View style={styles.stack}>
          <Text style={[styles.title, { color: colors.text }]}>{t(locale, 'invitationsTitle')}</Text>
          {invitations.map((inv, i) => (
            <ListItem
              key={inv.inviteId}
              title={fill(locale, 'invitationFrom', { inviter: inv.inviterName, group: inv.groupName })}
              testID={`invitation-item-${i}`}
              right={
                <View style={styles.chips}>
                  <Button
                    label={t(locale, 'invitationAccept')}
                    disabled={busy}
                    testID={`invitation-accept-${i}`}
                    onPress={() =>
                      void run(
                        () => acceptGroupInvite({ inviteId: inv.inviteId }),
                        fill(locale, 'joinDone', { group: inv.groupName })
                      )
                    }
                  />
                  <Button
                    label={t(locale, 'invitationDecline')}
                    variant="ghost"
                    disabled={busy}
                    testID={`invitation-decline-${i}`}
                    onPress={() => void run(() => declineGroupInvite(inv.inviteId), '')}
                  />
                </View>
              }
            />
          ))}
        </View>
      ) : null}
      {message ? (
        <Text style={[styles.body, { color: colors.text }]} testID="join-message">
          {message}
        </Text>
      ) : null}
    </Wrap>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: tokens.typography.sizes.subtitle, fontWeight: tokens.typography.weights.bold },
  body: { fontSize: tokens.typography.sizes.body, marginTop: tokens.spacing.xs },
  stack: { gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  code: { fontSize: tokens.typography.sizes.title, fontWeight: tokens.typography.weights.bold, marginTop: tokens.spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
  actions: { flexDirection: 'row', gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  flex: { flex: 1 },
});
