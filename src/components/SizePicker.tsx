import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import SizeOptions from './SizeOptions';
import { SizeSystem, cleanSize, formatSize, parseSize, sizeText, sizesForCategory, useSizeSystem } from '../lib/sizes';
import { t } from '../i18n';

/** True when this size is one of the buttons of its category. */
function isButton(category: string | null | undefined, size: string): boolean {
  const { plain, systems } = sizesForCategory(category);
  const { system, number } = parseSize(size);
  return plain.includes(size) || Boolean(system && systems[system]?.includes(number));
}

/**
 * Pick one size: buttons that fit the category, a drop-down for US, UK, EU and so on, or
 * type any other size. A typed size counts right away, so nothing is lost if Save is next.
 */
export default function SizePicker({ category, value, likeSize, onChange }: {
  category?: string | null;
  value: string;
  /** Start in the same system as this size (another size of the same piece). */
  likeSize?: string | null;
  onChange: (size: string) => void;
}) {
  const [system, setSystem] = useSizeSystem(category, value || likeSize || '');
  const [typed, setTyped] = useState(value && !isButton(category, value) ? value : '');

  const type = (text: string) => {
    setTyped(text);
    const typedSystem = parseSize(text.trim()).system;
    if (typedSystem) setSystem(typedSystem);
    onChange(cleanSize(text, system));
  };

  const changeSystem = (next: SizeSystem) => {
    setSystem(next);
    if (typed.trim()) {
      // "38" typed by hand moves to the new system; letters stay as they are.
      const number = parseSize(typed.trim()).number;
      if (number !== typed) setTyped(number);
      onChange(cleanSize(number, next));
      return;
    }
    const current = parseSize(value);
    if (!current.system) return;
    // Keep the number only if it exists in the new system (EU 38 is not a UK size).
    onChange(sizesForCategory(category).systems[next]?.includes(current.number) ? formatSize(next, current.number) : '');
  };

  // A size picked before the category changed stays visible (and can be tapped off).
  const extras = value && !isButton(category, value) && cleanSize(typed, system) !== value ? [value] : [];
  return (
    <View>
      <SizeOptions
        category={category}
        system={system}
        onSystem={changeSystem}
        selected={value ? [value] : []}
        extras={extras}
        onTap={(size) => { setTyped(''); onChange(size === value ? '' : size); }}
      />
      <TextInput
        style={[styles.input, Boolean(typed.trim()) && styles.inputOn]}
        value={typed}
        onChangeText={type}
        placeholder={t('Other size (e.g. 38, 2X)')}
        placeholderTextColor={Colors.mediumGray}
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="done"
        maxLength={20}
      />
      {!!value && <Text style={styles.result}>{t('Saved as: {size}', { size: sizeText(value) ?? '' })}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 46, marginTop: Spacing.sm, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  inputOn: { borderColor: Colors.black, borderWidth: 1.5 },
  result: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '600' },
});
