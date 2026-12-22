import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { ONE_SIZE, cleanSize, sizesForCategory } from '../lib/sizes';
import { t } from '../i18n';

/**
 * Pick one size: buttons that fit the category, or type any other size.
 * A typed size counts right away, so nothing is lost if Save is tapped next.
 */
export default function SizePicker({ category, value, onChange }: {
  category?: string | null;
  value: string;
  onChange: (size: string) => void;
}) {
  const presets = sizesForCategory(category);
  const [typed, setTyped] = useState(value && !presets.includes(value) ? value : '');
  // A size picked before the category changed stays visible (and can be tapped off).
  const isExtra = Boolean(value) && !presets.includes(value) && cleanSize(typed) !== value;
  const choices = isExtra ? [value, ...presets] : presets;

  return (
    <View>
      <View style={styles.row}>
        {choices.map((size) => {
          const selected = size === value;
          return (
            <TouchableOpacity
              key={size}
              style={[styles.chip, selected && styles.chipOn]}
              onPress={() => { setTyped(''); onChange(selected ? '' : size); }}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.chipText, selected && styles.chipTextOn]}>{size === ONE_SIZE ? t('One size') : size}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <TextInput
        style={[styles.input, Boolean(typed.trim()) && cleanSize(typed) === value && styles.inputOn]}
        value={typed}
        onChangeText={(text) => { setTyped(text); onChange(cleanSize(text)); }}
        placeholder={t('Other size (e.g. 38, 2X)')}
        placeholderTextColor={Colors.mediumGray}
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="done"
        maxLength={20}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { minWidth: 46, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  chipOn: { backgroundColor: Colors.black, borderColor: Colors.black },
  chipText: { color: Colors.textPrimary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  chipTextOn: { color: Colors.white },
  input: { minHeight: 46, marginTop: Spacing.sm, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  inputOn: { borderColor: Colors.black, borderWidth: 1.5 },
});
