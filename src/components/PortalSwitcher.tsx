import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { Portal, studioName, usePortal } from '../context/PortalContext';
import { t } from '../i18n';

/** "My closet | Stylist studio" switch. Only pros see it. */
export default function PortalSwitcher() {
  const { isPro, portal, setPortal, accountType } = usePortal();
  if (!isPro) return null;
  const options: { key: Portal; label: string; icon: string }[] = [
    { key: 'me', label: t('My closet'), icon: 'shirt-outline' },
    { key: 'pro', label: studioName(accountType), icon: accountType === 'stylist' ? 'people-outline' : accountType === 'brand' ? 'storefront-outline' : 'star-outline' },
  ];
  return (
    <View style={styles.wrap}>
      {options.map((option) => {
        const active = portal === option.key;
        return (
          <TouchableOpacity
            key={option.key}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => setPortal(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Ionicons name={option.icon as any} size={15} color={active ? Colors.white : Colors.darkGray} />
            <Text style={[styles.label, active && styles.labelActive]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    marginHorizontal: Spacing.base,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.lightGray,
    borderRadius: BorderRadius.pill,
    padding: 3,
  },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: BorderRadius.pill,
  },
  optionActive: { backgroundColor: Colors.black },
  label: { fontSize: Typography.fontSize.sm, fontWeight: '600', color: Colors.darkGray },
  labelActive: { color: Colors.white },
});
