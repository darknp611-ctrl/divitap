import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { LINK_VISIBLE_MS, linkVisible } from '@divitap/core';
import { Button, tokens, type, useTheme } from '@divitap/ui';
import { t, type AppLocale } from '../i18n';

/**
 * Where a link opens. Null until the owner has a web address with a page behind it; before that no link may be
 * made, because whoever owned the address could read every balance shared.
 */
const LINK_BASE: string | null = null;
/** `.example` can never be registered, so a test link cannot reach anyone. */
const TEST_LINK_BASE = 'https://divitap.example/s/';
const COPIED_MS = 2_000;

export interface BalanceLinkCardProps {
  locale: AppLocale;
  signedIn: boolean;
  isDebugBuild: boolean;
  /** Returns the link's token; the same one while the link still works. */
  onOpen: () => Promise<string>;
}

export function BalanceLinkCard({ locale, signedIn, isDebugBuild, onOpen }: BalanceLinkCardProps) {
  const { colors } = useTheme();
  const base = LINK_BASE ?? (isDebugBuild ? TEST_LINK_BASE : null);
  const [shown, setShown] = useState<{ readonly token: string; readonly atMs: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const opening = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Only this view of the link ends; whoever has it can still open it.
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(null), Math.max(0, shown.atMs + LINK_VISIBLE_MS - Date.now()));
    return () => clearTimeout(id);
  }, [shown]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);

  const open = async () => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    try {
      const token = await onOpen();
      if (mounted.current) setShown({ token, atMs: Date.now() });
    } catch {
      // The app already said that it failed.
    } finally {
      opening.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const note = !base ? 'linkNotReady' : !signedIn ? 'linkSignIn' : null;
  // A timer can be late after the phone slept, so the time is checked when drawing too.
  const url = base && shown && linkVisible(shown.atMs, Date.now()) ? base + shown.token : null;
  return (
    <>
      <Button label={t(locale, 'readonlyLinkBtn')} variant="secondary" disabled={busy || note !== null} testID="group-create-link-btn" onPress={() => void open()} />
      {note ? (
        <Text style={[type.bodySm, { color: colors.textMuted }]} testID="balance-link-note">
          {t(locale, note)}
        </Text>
      ) : null}
      {url ? (
        <>
          <Text style={[type.bodyMd, styles.url, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]} selectable testID="balance-link-item-0">
            {url}
          </Text>
          <Button
            label={t(locale, copied ? 'linkCopied' : 'linkCopy')}
            testID="balance-link-copy-0"
            onPress={() => void Clipboard.setStringAsync(url).then((ok) => mounted.current && setCopied(ok))}
          />
          <Text style={[type.bodySm, { color: colors.textMuted }]}>{t(locale, 'linkHides')}</Text>
          {LINK_BASE ? null : <Text style={[type.bodySm, { color: colors.warning }]}>{t(locale, 'linkTestOnly')}</Text>}
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  url: { borderWidth: 1, borderRadius: tokens.radius.md, padding: tokens.spacing.sm + tokens.spacing.xs },
});
