import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AppModal from './AppModal';
import { t } from '../i18n';
import { CURRENCIES, CURRENCY_NAMES, CURRENCY_SYMBOLS, CurrencyCode } from '../lib/currency';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';

/** List of currencies to choose from. The person's own currency comes first. */
export default function CurrencySheet({ value, first, note, onChange, onClose }: {
  value: CurrencyCode;
  first?: CurrencyCode;
  note?: string;
  onChange: (currency: CurrencyCode) => void;
  onClose: () => void;
}) {
  const choices = first ? [first, ...CURRENCIES.filter((code) => code !== first)] : CURRENCIES;
  return (
    <AppModal visible animationType="slide" presentationStyle="pageSheet" padTop onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title}>{t('Choose currency')}</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel={t('Close')} hitSlop={10}>
            <Ionicons name="close" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {!!note && <Text style={styles.note}>{note}</Text>}
          <View style={styles.card}>
            {choices.map((code, index) => {
              const selected = code === value;
              return (
                <TouchableOpacity
                  key={code}
                  style={[styles.row, index > 0 && styles.rowBorder]}
                  onPress={() => { onChange(code); onClose(); }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.symbol}>{CURRENCY_SYMBOLS[code]}</Text>
                  <Text style={[styles.name, selected && styles.nameSelected]}>{CURRENCY_NAMES[code]}</Text>
                  {selected && <Ionicons name="checkmark" size={20} color={Colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.base },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '800', color: Colors.textPrimary },
  content: { paddingHorizontal: Spacing.base, paddingBottom: 40 },
  note: { marginBottom: Spacing.md, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  card: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: Spacing.base },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  symbol: { width: 56, color: Colors.textSecondary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  name: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.base },
  nameSelected: { color: Colors.primary, fontWeight: '700' },
});
