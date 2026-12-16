import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { COUNTRY_NAMES, Country } from '../lib/address';

/** Country switch for address forms (Canada / United States, and France where offered). */
export default function CountryToggle({ value, onChange, options = ['CA', 'US'] }: {
  value: Country;
  onChange: (country: Country) => void;
  options?: Country[];
}) {
  return (
    <View style={styles.wrap}>
      {options.map((country) => {
        const selected = value === country;
        return (
          <TouchableOpacity
            key={country}
            style={[styles.option, selected && styles.selected]}
            onPress={() => onChange(country)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
          >
            <Text style={[styles.text, selected && styles.selectedText]}>{COUNTRY_NAMES[country]}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: Spacing.xs, padding: 4, borderRadius: BorderRadius.pill, backgroundColor: Colors.lightGray, marginBottom: Spacing.md },
  option: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill },
  selected: { backgroundColor: Colors.white },
  text: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  selectedText: { color: Colors.textPrimary },
});
