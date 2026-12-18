import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Typography } from '../theme';
import { openLink, PRIVACY_URL, TERMS_URL } from '../lib/legal';
import { t } from '../i18n';

// The "I agree to the Terms of Use and Privacy Policy" box shown when creating an account.
// Creating an account is blocked until it is ticked.
export default function TermsAgreement({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <TouchableOpacity
        onPress={() => onChange(!checked)}
        disabled={disabled}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={t('I agree to the Terms of Use and Privacy Policy')}
      >
        <Ionicons
          name={checked ? 'checkbox' : 'square-outline'}
          size={22}
          color={checked ? Colors.black : Colors.mediumGray}
        />
      </TouchableOpacity>
      <Text style={styles.text} onPress={() => !disabled && onChange(!checked)}>
        {t('I am 18 or older and I agree to the ')}
        <Text style={styles.link} onPress={() => openLink(TERMS_URL)}>{t('Terms of Use')}</Text>
        {t(' and the ')}
        <Text style={styles.link} onPress={() => openLink(PRIVACY_URL)}>{t('Privacy Policy')}</Text>
        .
      </Text>
    </View>
  );
}

/** Small line under "Try it without an account": using ModTok as a guest also follows the Terms. */
export function GuestTermsNote() {
  return (
    <Text style={styles.note}>
      {t('By continuing, you agree to the ')}
      <Text style={styles.noteLink} onPress={() => openLink(TERMS_URL)}>{t('Terms of Use')}</Text>
      {t(' and the ')}
      <Text style={styles.noteLink} onPress={() => openLink(PRIVACY_URL)}>{t('Privacy Policy')}</Text>
      .
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.md, gap: Spacing.sm },
  text: { flex: 1, fontSize: Typography.fontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  link: { color: Colors.textPrimary, fontWeight: '700', textDecorationLine: 'underline' },
  note: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, textAlign: 'center', marginBottom: Spacing.lg },
  noteLink: { textDecorationLine: 'underline' },
});
