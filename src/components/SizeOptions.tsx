import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { ONE_SIZE, SizeSystem, formatSize, sizesForCategory, systemLabel } from '../lib/sizes';
import { t } from '../i18n';

/** The size buttons for a category, with a drop-down for the number system (US, UK, EU...). */
export default function SizeOptions({ category, system, onSystem, selected, extras = [], onTap }: {
  category?: string | null;
  system: SizeSystem | null;
  onSystem: (system: SizeSystem) => void;
  selected: string[];
  /** Sizes to show even though they are not among the buttons. */
  extras?: string[];
  onTap: (size: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { plain, systems } = sizesForCategory(category);
  const numbers = system ? systems[system] ?? [] : [];

  const chip = (size: string, label: string) => {
    const on = selected.includes(size);
    return (
      <TouchableOpacity
        key={size}
        style={[styles.chip, on && styles.chipOn]}
        onPress={() => onTap(size)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={size === ONE_SIZE ? t('One size') : size}
        accessibilityState={{ selected: on }}
      >
        <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  const plainChoices = [...extras.filter((size) => !plain.includes(size)), ...plain];
  return (
    <View style={styles.wrap}>
      {plainChoices.length > 0 && (
        <View style={styles.row}>{plainChoices.map((size) => chip(size, size === ONE_SIZE ? t('One size') : size))}</View>
      )}
      {system && (
        <View style={[styles.dropdown, open && styles.dropdownOpen]}>
          <TouchableOpacity
            style={styles.dropdownHead}
            onPress={() => setOpen(!open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
          >
            <Text style={styles.dropdownLabel}>{t('Number sizes in')}</Text>
            <Text style={styles.dropdownValue} numberOfLines={1}>{systemLabel(system)}</Text>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textPrimary} />
          </TouchableOpacity>
          {open && (Object.keys(systems) as SizeSystem[]).map((choice) => (
            <TouchableOpacity key={choice} style={styles.dropdownItem} onPress={() => { onSystem(choice); setOpen(false); }}>
              <Text style={[styles.dropdownItemText, choice === system && styles.dropdownItemOn]}>{systemLabel(choice)}</Text>
              {choice === system && <Ionicons name="checkmark" size={18} color={Colors.primary} />}
            </TouchableOpacity>
          ))}
        </View>
      )}
      {system && numbers.length > 0 && (
        <View style={styles.row}>{numbers.map((number) => chip(formatSize(system, number), number))}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { minWidth: 46, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  chipOn: { backgroundColor: Colors.black, borderColor: Colors.black },
  chipText: { color: Colors.textPrimary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  chipTextOn: { color: Colors.white },
  dropdown: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.cardBorder, overflow: 'hidden' },
  dropdownOpen: { borderColor: Colors.black },
  dropdownHead: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md },
  dropdownLabel: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  dropdownValue: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  dropdownItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  dropdownItemText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base },
  dropdownItemOn: { fontWeight: '800' },
});
