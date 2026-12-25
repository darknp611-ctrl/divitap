import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Snackbar, tokens } from '@divitap/ui';
import { t, type AppLocale, type TranslationKey } from '../i18n';

const UNDO_MS = 5000;

export interface UndoOffer {
  readonly id: number;
  readonly message: TranslationKey;
  readonly undo: () => void;
  /** For an action that only happens once the time to undo it is over. */
  readonly commit?: () => void;
}

/** Says what was just done and offers to undo it for five seconds. Mount it once per offer (key). */
export function UndoBar({ offer, locale, onClose }: { offer: UndoOffer; locale: AppLocale; onClose: (id: number) => void }) {
  const undone = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => onClose(offer.id), UNDO_MS);
    return () => {
      clearTimeout(timer);
      if (!undone.current) offer.commit?.();
    };
  }, [offer, onClose]);

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Snackbar
        visible
        message={t(locale, offer.message)}
        actionLabel={t(locale, 'undoBtn')}
        onAction={() => {
          undone.current = true;
          offer.undo();
          onClose(offer.id);
        }}
        testID="undo-bar"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: tokens.spacing.lg,
    right: tokens.spacing.lg,
    bottom: tokens.layout.bottomBarSpace + tokens.spacing.xxl * 2,
    // Above an open sheet: a payment can be deleted from the Trash sheet.
    zIndex: 1001,
    elevation: 1001,
  },
});
