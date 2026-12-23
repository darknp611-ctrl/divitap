import React, { useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { cleanGroupName, parseGroupLogo } from '@divitap/core';
import { Banner, BottomSheet, Button, GroupIconPicker, Input, tokens, type, useTheme } from '@divitap/ui';
import type { LocalGroup } from '../data/localDb';
import type { GroupChange } from '../data/repository';
import { t, type AppLocale, type TranslationKey } from '../i18n';
import { reportError } from '../observability';
import { pickSquarePhoto } from '../utils/photo';
import { GroupBadge } from './GroupBadge';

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
  const [picture, setPicture] = useState<GroupChange['picture']>({ kind: 'keep' });
  const [problem, setProblem] = useState<TranslationKey | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = cleanGroupName(name);

  const logo =
    picture.kind === 'keep' ? group.logo : picture.kind === 'icon' ? picture.value : picture.kind === 'photo' ? `${group.id}/g0.jpg` : null;
  const shownPhoto = picture.kind === 'photo' ? `data:image/jpeg;base64,${picture.base64}` : photo;
  const parsed = parseGroupLogo(group.id, logo);

  const choose = (next: GroupChange['picture']) => {
    setProblem(null);
    setPicture(next);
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
      else if (picked) setPicture({ kind: 'photo', base64: picked.base64 });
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
      <View style={styles.preview}>
        <GroupBadge group={{ id: group.id, name: name.trim() || group.name, logo }} photo={shownPhoto} />
      </View>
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
        selected={parsed?.kind === 'icon' ? parsed.index : null}
        onPick={(i) => choose({ kind: 'icon', value: `icon:${i}` })}
        disabled={busy}
        label={t(locale, 'groupIconOption')}
      />
      <View style={styles.actions}>
        <Button label={t(locale, 'profileGalleryBtn')} variant="secondary" style={styles.flex} disabled={busy} onPress={() => void pickPhoto()} testID="group-edit-gallery-btn" />
        {parsed ? (
          <Button label={t(locale, 'groupUseLetter')} variant="secondary" style={styles.flex} disabled={busy} onPress={() => choose({ kind: 'none' })} testID="group-edit-letter-btn" />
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
  actions: { flexDirection: 'row', gap: tokens.spacing.sm },
});
