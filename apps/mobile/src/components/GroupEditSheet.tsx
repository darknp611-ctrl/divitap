import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { cleanGroupName, groupMark, parseGroupLogo } from '@divitap/core';
import { Banner, BottomSheet, Button, ColorStrip, GroupIconPicker, Input, tokens, type, useTheme } from '@divitap/ui';
import type { LocalGroup } from '../data/localDb';
import type { GroupChange } from '../data/repository';
import { t, type AppLocale, type TranslationKey } from '../i18n';
import { reportError } from '../observability';
import { pickSquarePhoto } from '../utils/photo';
import { defaultGroupColor, GroupBadge } from './GroupBadge';

export interface GroupEditSheetProps {
  group: LocalGroup;
  photo?: string;
  locale: AppLocale;
  signedIn: boolean;
  onSave: (change: GroupChange) => Promise<void>;
  onClose: () => void;
}

/** Mounted only while open, so it always starts from what is saved. */
export function GroupEditSheet({ group, photo, locale, signedIn, onSave, onClose }: GroupEditSheetProps) {
  const { colors } = useTheme();
  const [name, setName] = useState(group.name);
  const saved = parseGroupLogo(group.id, group.logo);
  const [icon, setIcon] = useState(saved?.kind === 'icon' ? saved.index : null);
  const [color, setColor] = useState(saved && saved.kind !== 'photo' && saved.color !== undefined ? saved.color : defaultGroupColor(group.name));
  /** 'saved': the group's photo as it is. Otherwise a new one as base64, or null for the icon or letter. */
  const [newPhoto, setNewPhoto] = useState<string | null>(saved?.kind === 'photo' ? 'saved' : null);
  const [problem, setProblem] = useState<TranslationKey | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = cleanGroupName(name);

  const picture: GroupChange['picture'] =
    newPhoto === 'saved' ? { kind: 'keep' } : newPhoto !== null ? { kind: 'photo', base64: newPhoto } : { kind: 'mark', value: groupMark(icon, color) };
  const badge = (logo: string | null, shown?: string) => <GroupBadge group={{ id: group.id, name: name.trim() || group.name, logo }} photo={shown} />;

  const chooseMark = (next: number | null) => {
    setProblem(null);
    setNewPhoto(null);
    setIcon(next);
  };
  const pickPhoto = async () => {
    if (!signedIn) {
      setProblem('groupPhotoSignIn');
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const picked = await pickSquarePhoto();
      if (picked === 'denied') setProblem('groupPhotoDenied');
      else if (picked) setNewPhoto(picked.base64);
    } catch (err) {
      reportError(err, 'group-photo');
      setProblem('profilePhotoFailed');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!clean) return;
    setProblem(null);
    setBusy(true);
    try {
      await onSave({ name: clean, picture });
      onClose();
    } catch (err) {
      reportError(err, 'save-group');
      setProblem(picture.kind === 'photo' ? 'groupPhotoUploadFailed' : 'saveFailedBody');
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible title={t(locale, 'groupEditTitle')} onClose={onClose} hideDone testID="group-edit-sheet">
      {newPhoto !== null ? (
        <View style={styles.preview}>{newPhoto === 'saved' ? badge(group.logo, photo) : badge(`${group.id}/g0.jpg`, `data:image/jpeg;base64,${newPhoto}`)}</View>
      ) : (
        <View>
          <ColorStrip selected={color} onSelect={setColor} renderItem={(i) => badge(groupMark(icon, i))} label={t(locale, 'groupColorOption')} />
          <Text style={[type.bodySm, styles.hint, { color: colors.textMuted }]}>{t(locale, 'groupColorHint')}</Text>
        </View>
      )}
      <Input
        label={t(locale, 'groupNameLabel')}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        error={clean ? undefined : t(locale, 'groupNameError')}
        testID="group-edit-name-input"
      />
      <Text style={[type.labelLg, { color: colors.textMuted }]}>{t(locale, 'groupIconLabel')}</Text>
      <GroupIconPicker
        selected={newPhoto === null ? icon : null}
        onPick={chooseMark}
        disabled={busy}
        label={t(locale, 'groupIconOption')}
      />
      <View style={styles.actions}>
        <Button label={t(locale, 'profileGalleryBtn')} variant="secondary" style={styles.flex} disabled={busy} onPress={() => void pickPhoto()} testID="group-edit-gallery-btn" />
        {newPhoto !== null || icon !== null ? (
          <Button label={t(locale, 'groupUseLetter')} variant="secondary" style={styles.flex} disabled={busy} onPress={() => chooseMark(null)} testID="group-edit-letter-btn" />
        ) : null}
      </View>
      {problem ? (
        <Banner
          tone="error"
          title={t(locale, problem)}
          testID="group-edit-error"
          action={
            problem === 'groupPhotoDenied' ? (
              <Button label={t(locale, 'profileOpenSettingsBtn')} variant="text" onPress={() => void Linking.openSettings()} testID="group-edit-open-settings-btn" />
            ) : undefined
          }
        />
      ) : null}
      <Button label={t(locale, 'profileSaveBtn')} disabled={busy || !clean} onPress={() => void save()} testID="group-edit-save-btn" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  preview: { alignItems: 'center' },
  hint: { textAlign: 'center' },
  actions: { flexDirection: 'row', gap: tokens.spacing.sm },
});
