import React, { useState } from 'react';
import { StyleProp, StyleSheet, Text, TextInput, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import CurrencySheet from './CurrencySheet';
import { KEYBOARD_DONE_ID } from './KeyboardDoneBar';
import { t } from '../i18n';
import { CURRENCY_NAMES, CURRENCY_SYMBOLS, CurrencyCode, useCurrency } from '../lib/currency';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';

/** What a piece cost: the amount, with a button to say in which currency. */
export default function PriceInput({ value, onChange, currency, onChangeCurrency, style }: {
  value: string;
  onChange: (text: string) => void;
  currency: CurrencyCode;
  onChangeCurrency: (currency: CurrencyCode) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { currency: mine } = useCurrency();
  const [choosing, setChoosing] = useState(false);
  return (
    <View style={[styles.field, style]}>
      <TouchableOpacity
        style={styles.currency}
        onPress={() => setChoosing(true)}
        accessibilityRole="button"
        accessibilityLabel={`${t('Choose currency')}: ${CURRENCY_NAMES[currency]}`}
      >
        <Text style={styles.symbol}>{CURRENCY_SYMBOLS[currency]}</Text>
        <Ionicons name="chevron-down" size={13} color={Colors.primary} />
      </TouchableOpacity>
      <TextInput
        style={styles.input}
        placeholder="0.00"
        placeholderTextColor={Colors.mediumGray}
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        inputAccessoryViewID={KEYBOARD_DONE_ID}
      />
      {choosing && <CurrencySheet value={currency} first={mine} onChange={onChangeCurrency} onClose={() => setChoosing(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'stretch', backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  currency: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: Spacing.md, paddingRight: Spacing.sm, borderRightWidth: 1, borderRightColor: Colors.cardBorder },
  symbol: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  input: { flex: 1, minWidth: 0, padding: Spacing.sm, color: Colors.textPrimary, fontSize: Typography.fontSize.sm },
});
