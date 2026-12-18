import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { AccountType } from '../context/SocialContext';
import { ACCOUNT_TYPE_LABELS } from '../context/PortalContext';

const ORDER: AccountType[] = ['member', 'stylist', 'influencer', 'brand'];

/** "Who is ModTok for?" — shown when creating an account and in Settings. */
export default function AccountTypePicker({
  value,
  onChange,
  disabled,
}: {
  value: AccountType;
  onChange: (type: AccountType) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.list}>
      {ORDER.map((type) => {
        const label = ACCOUNT_TYPE_LABELS[type];
        const selected = value === type;
        return (
          <TouchableOpacity
            key={type}
            style={[styles.option, selected && styles.optionSelected]}
            onPress={() => onChange(type)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
          >
            <View style={[styles.iconWrap, selected && styles.iconWrapSelected]}>
              <Ionicons name={label.icon as any} size={18} color={selected ? Colors.white : Colors.darkGray} />
            </View>
            <View style={styles.textWrap}>
              <Text style={styles.title}>{label.title}</Text>
              <Text style={styles.subtitle}>{label.subtitle}</Text>
            </View>
            <Ionicons
              name={selected ? 'radio-button-on' : 'radio-button-off'}
              size={20}
              color={selected ? Colors.primary : Colors.mediumGray}
            />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    padding: Spacing.md,
  },
  optionSelected: { borderColor: Colors.primary },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.lightGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSelected: { backgroundColor: Colors.primary },
  textWrap: { flex: 1 },
  title: { fontSize: Typography.fontSize.base, fontWeight: '600', color: Colors.textPrimary },
  subtitle: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 2 },
});
