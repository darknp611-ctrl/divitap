import React, { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useUiText } from '../theme/uiText';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { type } from '../theme/typography';
import { MaterialIcons } from '@expo/vector-icons';

export interface BottomSheetProps {
  visible: boolean;
  title: string;
  /** Small grey line under the title (mockup sheets have one). */
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Hide the Done link; the sheet still closes from the scrim or the back button. */
  hideDone?: boolean;
  testID?: string;
}

// Sheets are drawn by <BottomSheetHost/> in the app's main window, not in a Modal: on Android an
// edge-to-edge Modal is a separate window that neither resizes for the keyboard nor reports its height,
// so a sheet with a text field ended up behind the keyboard.
let sheets: ReadonlyArray<{ id: string; node: React.ReactNode }> = [];
const listeners = new Set<() => void>();
function setSheet(id: string, node: React.ReactNode | null) {
  const rest = sheets.filter((s) => s.id !== id);
  sheets = node === null ? rest : [...rest, { id, node }];
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** What a screen reader must skip while something covers it. */
const covered = (on: boolean) => ({ importantForAccessibility: on ? 'no-hide-descendants' : 'auto', accessibilityElementsHidden: on }) as const;

/** Wraps everything a sheet can cover, so a screen reader stays inside the open sheet. */
export function BehindSheets({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const open = useSyncExternalStore(subscribe, () => sheets.length > 0);
  return (
    <View style={style} {...covered(open)}>
      {children}
    </View>
  );
}

/** Renders open bottom sheets over the whole app. Put it once, after BehindSheets in the app's root view. */
export function BottomSheetHost() {
  const list = useSyncExternalStore(subscribe, () => sheets);
  return (
    <>
      {list.map((s, i) => (
        <View key={s.id} style={styles.layer} pointerEvents="box-none" {...covered(i < list.length - 1)}>
          {s.node}
        </View>
      ))}
    </>
  );
}

function SheetLayer({ title, subtitle, onClose, children, hideDone, testID }: Omit<BottomSheetProps, 'visible'>) {
  const { colors } = useTheme();
  const words = useUiText();
  const layerRef = useRef<React.ComponentRef<typeof View>>(null);
  const [lift, setLift] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    // Lift the sheet so its bottom sits on the keyboard's top edge, measured in window coordinates.
    const show = Keyboard.addListener(showEvent, (e) => {
      layerRef.current?.measureInWindow((_x, y, _w, h) => setLift(Math.max(0, y + h - e.endCoordinates.screenY)));
    });
    const hide = Keyboard.addListener(hideEvent, () => setLift(0));
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      show.remove();
      hide.remove();
      back.remove();
    };
  }, [onClose]);

  return (
    <View ref={layerRef} style={styles.backdrop} accessibilityViewIsModal>
      <Pressable accessibilityRole="button" accessibilityLabel={words.closeSheet} style={styles.scrim} onPress={onClose} />
      <View
        testID={testID}
        style={[
          styles.sheet,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border, marginBottom: 20 + lift },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.outlineMuted }]} />
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text accessibilityRole="header" style={[type.headlineSm, { color: colors.text }]}>
              {title}
            </Text>
            {subtitle ? <Text style={[type.bodySm, { color: colors.textMuted }]}>{subtitle}</Text> : null}
          </View>
          {hideDone ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={words.close}
              testID="sheet-close-btn"
              hitSlop={8}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceHigh }]}
            >
              <MaterialIcons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        {children}
      </View>
    </View>
  );
}

export function BottomSheet({ visible, title, subtitle, onClose, children, hideDone, testID }: BottomSheetProps) {
  const id = useId();
  // Runs on every render so the sheet shows the screen's current state; it only re-renders the host.
  useLayoutEffect(() => {
    setSheet(id, visible ? <SheetLayer title={title} subtitle={subtitle} onClose={onClose} hideDone={hideDone} testID={testID}>{children}</SheetLayer> : null);
  });
  useLayoutEffect(() => () => setSheet(id, null), [id]);
  return null;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 1000 },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(9,11,14,0.8)',
    zIndex: 1000,
    elevation: 1000,
  },
  scrim: {
    flex: 1,
  },
  // Mockup: scrim surface/80, card p-4 rounded-lg (24) with a 20px page margin, border outline-variant.
  sheet: {
    marginHorizontal: 20,
    maxWidth: 384,
    width: '100%',
    alignSelf: 'center',
    borderRadius: tokens.radius.sheet,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: tokens.radius.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerCopy: {
    flex: 1,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
