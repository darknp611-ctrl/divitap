import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Button, useTheme } from '@divitap/ui';
import { checkPassword } from '@divitap/core';
import { t, type AppLocale } from '../../i18n';
import { styles } from './styles';

/** Creating an account: what the password needs, and agreeing to the terms. */
export function SignUpTerms({ locale, password, acceptedTerms, consentError, onToggleTerms, onOpenPolicy }: {
  locale: AppLocale;
  password: string;
  acceptedTerms: boolean;
  consentError?: string;
  onToggleTerms: () => void;
  onOpenPolicy: (which: 'privacy' | 'terms') => void;
}) {
  const { colors } = useTheme();
  const { meetsLength, meetsComplexity } = checkPassword(password);
  return (
    <View style={styles.rulesWrap} testID="auth-password-rules">
      <Text
        style={[
          styles.ruleText,
          { color: meetsLength ? colors.positive : colors.textMuted },
        ]}
      >
        {meetsLength ? '✓ ' : '• '}
        {t(locale, 'authPasswordRuleLength')}
      </Text>
      <Text
        style={[
          styles.ruleText,
          { color: meetsComplexity ? colors.positive : colors.textMuted },
        ]}
      >
        {meetsComplexity ? '✓ ' : '• '}
        {t(locale, 'authPasswordRuleComplexity')}
      </Text>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: acceptedTerms }}
        accessibilityLabel={t(locale, 'authConsentLabel')}
        onPress={onToggleTerms}
        testID="auth-consent-checkbox"
        style={styles.consentRow}
      >
        <View
          style={[
            styles.checkbox,
            {
              backgroundColor: acceptedTerms ? colors.primaryFill : colors.surface,
              borderColor: consentError
                ? colors.negative
                : acceptedTerms
                ? colors.primary
                : colors.border,
            },
          ]}
        >
          {acceptedTerms ? <Check color={colors.onPrimary} size={16} /> : null}
        </View>
        <Text style={[styles.consentCopy, { color: colors.text }]}>
          {t(locale, 'authConsentLabel')}
        </Text>
      </Pressable>
      {consentError ? (
        <Text style={[styles.errorText, { color: colors.negative }]}>{consentError}</Text>
      ) : null}
      <View style={styles.legalLinksRow}>
        <Button
          label={t(locale, 'authPrivacyLink')}
          variant="text"
          testID="auth-privacy-link-btn"
          onPress={() => onOpenPolicy('privacy')}
        />
        <Button
          label={t(locale, 'authTermsLink')}
          variant="text"
          testID="auth-terms-link-btn"
          onPress={() => onOpenPolicy('terms')}
        />
      </View>
    </View>
  );
}
