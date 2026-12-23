import React, { useEffect, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { type } from '../theme/typography';
import { Chip } from './Chip';
import { Input } from './Input';

export interface SearchPickOption {
  readonly id: string;
  readonly label: string;
}

export interface SearchPickProps {
  label: string;
  placeholder: string;
  /** Said when nothing matches what was typed. */
  emptyText: string;
  selected: SearchPickOption | null;
  /** The options for what was typed; '' means nothing was typed. */
  search: (query: string) => readonly SearchPickOption[];
  onPick: (id: string) => void;
  /** Keeps the sliding bar in view before anything is typed, as for a group's members. */
  alwaysShow?: boolean;
  testID: string;
}

/** One search box with a sliding bar of matches under it. Used for a currency and for a person. */
export function SearchPick({ label, placeholder, emptyText, selected, search, onPick, alwaysShow = false, testID }: SearchPickProps) {
  const { colors } = useTheme();
  // Null while not typing: the box then shows the choice.
  const [query, setQuery] = useState<string | null>(null);
  const typing = query !== null;
  // Back hides the keyboard first; the bar goes with it, so the next Back leaves the screen.
  useEffect(() => {
    if (!typing) return;
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setQuery(null);
      Keyboard.dismiss();
    });
    return () => hide.remove();
  }, [typing]);
  const open = alwaysShow || typing;
  const options = open ? search(query ?? '') : [];
  return (
    <View>
      <Input
        label={label}
        value={query ?? selected?.label ?? ''}
        placeholder={selected?.label ?? placeholder}
        onChangeText={setQuery}
        onFocus={() => setQuery('')}
        onBlur={() => setQuery(null)}
        autoCapitalize="none"
        testID={`${testID}-search`}
      />
      {open ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          style={styles.bar}
          contentContainerStyle={styles.row}
          testID={`${testID}-bar`}
        >
          {options.map((o, idx) => (
            <Chip
              key={o.id}
              label={o.label}
              selected={selected?.id === o.id}
              testID={`${testID}-${idx}`}
              onPress={() => {
                onPick(o.id);
                setQuery(null);
                Keyboard.dismiss();
              }}
            />
          ))}
          {options.length === 0 ? <Text style={[type.bodySm, { color: colors.textMuted }]}>{emptyText}</Text> : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Pulls the bar up into the space every Input leaves below itself.
  bar: { marginTop: -tokens.spacing.sm, marginBottom: tokens.spacing.md },
  row: { gap: tokens.spacing.sm, alignItems: 'center', minHeight: 40 },
});
