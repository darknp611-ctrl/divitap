import React, { useEffect, useState } from 'react';
import { Keyboard, Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { authErrorKey, cleanDisplayName, parseAvatar, type AvatarVisibility } from '@divitap/core';
import { AvatarPicker, Banner, BottomSheet, Button, Chip, Input, tokens, type, useTheme } from '@divitap/ui';
import type { ProfileChange } from '../../data/repository';
import { t, type TranslationKey } from '../../i18n';
import { reportError } from '../../observability';
import type { AppDataSnapshot } from '../../types/navigation';
import { ProfileBadge } from '../ProfileBadge';

const SIDE = 512;
const VISIBILITY: ReadonlyArray<{ readonly id: AvatarVisibility; readonly label: TranslationKey }> = [
  { id: 'private', label: 'profileVisPrivate' },
  { id: 'contacts', label: 'profileVisContacts' },
  { id: 'chosen', label: 'profileVisChosen' },
];

/** A centred square of at most 512x512, as JPEG in base64. The new file carries no location or camera details. */
async function toSquareJpeg(uri: string): Promise<string> {
  const full = await ImageManipulator.manipulate(uri).renderAsync();
  const side = Math.min(full.width, full.height);
  const square = ImageManipulator.manipulate(full).crop({
    originX: Math.floor((full.width - side) / 2),
    originY: Math.floor((full.height - side) / 2),
    width: side,
    height: side,
  });
  const small = await (side > SIDE ? square.resize({ width: SIDE, height: SIDE }) : square).renderAsync();
  const { base64 } = await small.saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG });
  if (!base64) throw new Error('Picture could not be converted');
  return base64;
}

export interface ProfileEditSheetProps {
  data: AppDataSnapshot;
  onSave: (change: ProfileChange) => Promise<void>;
  onClose: () => void;
}

/** Name, picture and who may see it. Mounted only while open, so it always starts from what is saved. */
export function ProfileEditSheet({ data, onSave, onClose }: ProfileEditSheetProps) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  // The sheet rises with the keyboard, so its content has to shrink or the title leaves the screen.
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const locale = data.locale;
  const [name, setName] = useState(data.currentUserName);
  const [picture, setPicture] = useState<ProfileChange['picture']>({ kind: 'keep' });
  const [visibility, setVisibility] = useState<AvatarVisibility>(data.profile.visibility);
  const [viewers, setViewers] = useState<readonly string[]>(data.profile.viewers);
  const [problem, setProblem] = useState<TranslationKey | null>(null);
  const [busy, setBusy] = useState(false);

  const shown =
    picture.kind === 'keep'
      ? data.profile.picture
      : picture.kind === 'preset'
      ? picture.value
      : picture.kind === 'photo'
      ? `data:image/jpeg;base64,${picture.base64}`
      : null;
  const preset = parseAvatar(shown);
  const people = [
    ...new Map(
      data.groupMembers.flatMap((m) =>
        m.userId && m.userId !== data.currentUserId && m.leftAtMs === null ? [[m.userId, m.displayName] as const] : []
      )
    ),
  ];

  const pickPhoto = async () => {
    setProblem(null);
    setBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setProblem('profilePhotoDenied');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
      if (picked.canceled || !picked.assets[0]) return;
      setPicture({ kind: 'photo', base64: await toSquareJpeg(picked.assets[0].uri) });
    } catch (err) {
      reportError(err, 'profile-photo');
      setProblem('profilePhotoFailed');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const clean = cleanDisplayName(name);
    if (!clean) {
      setProblem('profileNameError');
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      await onSave({ name: clean, picture, visibility, viewers: visibility === 'chosen' ? viewers : [] });
      onClose();
    } catch (err) {
      reportError(err, 'save-profile');
      setProblem(authErrorKey(err));
      setBusy(false);
    }
  };

  return (
    <BottomSheet visible title={t(locale, 'profileEditTitle')} onClose={onClose} testID="profile-edit-sheet">
      <ScrollView style={{ maxHeight: Math.max(120, height * 0.62 - keyboard) }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.preview}>
          <ProfileBadge name={name || data.currentUserName} live={false} picture={shown} />
        </View>
        <Input
          label={t(locale, 'profileNameLabel')}
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
          error={problem === 'profileNameError' ? t(locale, problem) : undefined}
          testID="profile-name-input"
        />
        <Text style={[type.labelLg, { color: colors.textMuted }]}>{t(locale, 'profilePictureLabel')}</Text>
        <AvatarPicker
          selected={preset?.kind === 'preset' ? preset.index : null}
          onPreset={(index) => setPicture({ kind: 'preset', value: `preset:${index}` })}
          onGallery={() => void pickPhoto()}
          onRemove={shown ? () => setPicture({ kind: 'none' }) : undefined}
          disabled={busy}
          labels={{ gallery: t(locale, 'profileGalleryBtn'), remove: t(locale, 'profileRemovePictureBtn'), preset: t(locale, 'profilePresetLabel') }}
        />
        <Text style={[type.labelLg, { color: colors.textMuted }]}>{t(locale, 'profileWhoSees')}</Text>
        <View style={styles.chips}>
          {VISIBILITY.map((v) => (
            <Chip key={v.id} label={t(locale, v.label)} selected={visibility === v.id} onPress={() => setVisibility(v.id)} testID={`profile-visibility-${v.id}`} />
          ))}
        </View>
        {visibility === 'chosen' ? (
          people.length === 0 ? (
            <Text style={[type.bodyMd, { color: colors.textMuted }]}>{t(locale, 'profileNobodyYet')}</Text>
          ) : (
            <View style={styles.chips}>
              {people.map(([id, label], idx) => (
                <Chip
                  key={id}
                  label={label}
                  selected={viewers.includes(id)}
                  onPress={() => setViewers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
                  testID={`profile-viewer-${idx}`}
                />
              ))}
            </View>
          )
        ) : null}
      </ScrollView>
      {problem && problem !== 'profileNameError' ? (
        <Banner
          tone="error"
          title={t(locale, problem)}
          testID="profile-error-banner"
          action={
            problem === 'profilePhotoDenied' ? (
              <Button label={t(locale, 'profileOpenSettingsBtn')} variant="text" onPress={() => void Linking.openSettings()} testID="profile-open-settings-btn" />
            ) : undefined
          }
        />
      ) : null}
      <Button label={t(locale, 'profileSaveBtn')} disabled={busy} onPress={() => void save()} testID="profile-save-btn" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: tokens.spacing.sm },
  preview: { alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.spacing.sm },
});
