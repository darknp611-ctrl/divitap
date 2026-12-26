import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
} from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';
import { type } from '../theme/typography';

export interface InputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  multiline?: boolean;
  numberOfLines?: number;
  editable?: boolean;
  error?: string;
  helperText?: string;
  rightElement?: React.ReactNode;
  onFocus?: () => void;
  onBlur?: () => void;
  testID?: string;
}

export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  secureTextEntry = false,
  autoCapitalize = 'sentences',
  multiline = false,
  numberOfLines,
  editable = true,
  error,
  helperText,
  rightElement,
  onFocus,
  onBlur,
  testID,
}: InputProps) {
  const { colors } = useTheme();
  const borderColor = error ? colors.negative : colors.border;

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, type.labelLg, { color: colors.textMuted }]}>{label}</Text>
      <View
        style={[
          styles.inputBox,
          multiline ? styles.multilineBox : null,
          {
            backgroundColor: editable ? colors.background : colors.disabledBg,
            borderColor,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize}
          editable={editable}
          keyboardType={keyboardType}
          multiline={multiline}
          numberOfLines={numberOfLines}
          onBlur={onBlur}
          onChangeText={onChangeText}
          onFocus={onFocus}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={secureTextEntry}
          testID={testID}
          value={value}
          style={[
            styles.input,
            type.bodyMd,
            multiline ? styles.multiline : null,
            { color: editable ? colors.text : colors.textMuted },
          ]}
        />
        {rightElement ? <View style={styles.right}>{rightElement}</View> : null}
      </View>
      {error ? (
        <Text
          testID={testID ? `${testID}-error` : undefined}
          style={[styles.feedback, { color: colors.negative }]}
        >
          {error}
        </Text>
      ) : helperText ? (
        <Text style={[styles.feedback, { color: colors.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: tokens.spacing.md,
  },
  label: {
    fontSize: tokens.typography.sizes.caption,
    fontWeight: tokens.typography.weights.semibold,
    marginBottom: tokens.spacing.xs,
  },
  inputBox: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: tokens.radius.card,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: tokens.spacing.md,
  },
  multilineBox: {
    minHeight: 96,
    alignItems: 'flex-start',
    paddingVertical: tokens.spacing.sm,
  },
  input: {
    flex: 1,
    minHeight: 46,
    fontSize: tokens.typography.sizes.body,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  right: {
    marginLeft: tokens.spacing.sm,
    justifyContent: 'center',
  },
  feedback: {
    fontSize: tokens.typography.sizes.caption,
    marginTop: tokens.spacing.xs,
  },
});
