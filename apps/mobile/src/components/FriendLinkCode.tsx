import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { Button, tokens, useTheme } from '@divitap/ui';
import type { LocalFriend } from '../data/localDb';
import { createFriendInvite, flushOutboxToSupabase } from '../data/repository';
import { t, type AppLocale } from '../i18n';
import { inviteLink } from '../utils/inviteLink';

/** Friend profile: a one-time code that connects the friend's own account, so 1:1 expenses reach both people. */
export function FriendLinkCode({ friend, locale, signedIn }: { friend: LocalFriend; locale: AppLocale; signedIn: boolean }) {
  const { colors } = useTheme();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true);
    setMessage(null);
    try {
      // The server only makes codes for friends it already has.
      await flushOutboxToSupabase();
      const code = await createFriendInvite(friend.id);
      setMessage(t(locale, 'inviteCodeReady').replace('{code}', () => code));
      await Share.share({ message: t(locale, 'friendLinkMessage').replace('{link}', () => inviteLink(code)).replace('{code}', () => code) });
    } catch {
      setMessage(t(locale, 'inviteFailed'));
    } finally {
      setBusy(false);
    }
  };

  if (friend.friendUserId || !signedIn) {
    return (
      <Text style={[styles.text, { color: colors.textMuted }]} testID="friend-link-status">
        {t(locale, friend.friendUserId ? 'friendLinked' : 'inviteSignIn')}
      </Text>
    );
  }
  return (
    <View style={styles.stack}>
      <Text style={[styles.text, { color: colors.textMuted }]}>{t(locale, 'friendLinkHint')}</Text>
      <Button label={t(locale, 'friendLinkBtn')} variant="secondary" disabled={busy} onPress={() => void share()} testID="friend-link-code-btn" />
      {message ? (
        <Text style={[styles.text, { color: colors.text }]} selectable testID="friend-link-message">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: tokens.spacing.sm, marginTop: tokens.spacing.sm },
  text: { fontSize: tokens.typography.sizes.body, marginTop: tokens.spacing.xs },
});
