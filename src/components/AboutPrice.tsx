import React from 'react';
import { StyleProp, StyleSheet, Text, TextStyle } from 'react-native';
import { t } from '../i18n';
import { useCurrency } from '../lib/currency';
import { Colors, Spacing, Typography } from '../theme';

/** Under an exact price: about how much that is in the person's own currency. Nothing when it's the same. */
export default function AboutPrice({ cents, currency, paying = false, style }: {
  cents: number;
  currency: string;
  paying?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const { about } = useCurrency();
  const amount = Number.isFinite(cents) && cents > 0 ? about(cents, currency) : null;
  if (!amount) return null;
  return (
    <Text style={[styles.text, style]}>
      {paying ? t('About {amount}. Your bank sets the final exchange rate.', { amount }) : t('About {amount} today', { amount })}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
});
