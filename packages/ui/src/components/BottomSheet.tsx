import React, { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export interface BottomSheetProps {
  visible: boolean;
  title: string;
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

/** Renders open bottom sheets over the whole app. Put it once, as the last child of the app's root view. */
export function BottomSheetHost() {
  const list = useSyncExternalStore(subscribe, () => sheets);
  return (
    <>
      {list.map((s) => (
        <React.Fragment key={s.id}>{s.node}</React.Fragment>
      ))}
    </>
  );
}

function SheetLayer({ title, onClose, children, hideDone, testID }: Omit<BottomSheetProps, 'visible'>) {
  const { colors } = useTheme();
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
    <View ref={layerRef} style={styles.backdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" style={styles.scrim} onPress={onClose} />
      <View
        testID={testID}
        style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border, marginBottom: lift }]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {title}
          </Text>
          {hideDone ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.closeBtn}>
              <Text style={[styles.closeText, { color: colors.primary }]}>Done</Text>
            </Pressable>
          )}
        </View>
        {children}
      </View>
    </View>
  );
}

export function BottomSheet({ visible, title, onClose, children, hideDone, testID }: BottomSheetProps) {
  const id = useId();
  // Runs on every render so the sheet shows the screen's current state; it only re-renders the host.
  useLayoutEffect(() => {
    setSheet(id, visible ? <SheetLayer title={title} onClose={onClose} hideDone={hideDone} testID={testID}>{children}</SheetLayer> : null);
  });
  useLayoutEffect(() => () => setSheet(id, null), [id]);
  return null;
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
    zIndex: 1000,
    elevation: 1000,
  },
  scrim: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: tokens.radius.xl,
    borderTopRightRadius: tokens.radius.xl,
    borderWidth: 1,
    paddingHorizontal: tokens.spacing.lg,
    paddingTop: tokens.spacing.sm,
    paddingBottom: tokens.spacing.lg,
    gap: tokens.spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: tokens.radius.pill,
    marginBottom: tokens.spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeBtn: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: tokens.typography.sizes.body,
    fontWeight: tokens.typography.weights.semibold,
  },
  title: {
    fontSize: tokens.typography.sizes.subtitle,
    fontWeight: tokens.typography.weights.bold,
  },
});
