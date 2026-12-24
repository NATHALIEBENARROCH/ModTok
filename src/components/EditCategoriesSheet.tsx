import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AppModal from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { useCategories } from '../context/CategoryContext';
import { t } from '../i18n';

type Props = { visible: boolean; onClose: () => void };

export default function EditCategoriesSheet({ visible, onClose }: Props) {
  const { allCategories, customCategories, isHidden, setHidden, addCustom, removeCustom, applyPreset, categoriesWithItems } = useCategories();
  const [newName, setNewName] = useState('');

  const add = () => {
    const added = addCustom(newName);
    if (added) setNewName('');
  };

  const isCustom = (category: string) => customCategories.some((c) => c.toLowerCase() === category.toLowerCase());
  const hasItems = (category: string) => categoriesWithItems.some((c) => c.toLowerCase() === category.toLowerCase());

  const remove = (category: string) => {
    Alert.alert(
      t('Delete “{category}”?', { category: category }),
      hasItems(category)
        ? t('Your pieces in it stay in your closet. You can find them under Browse everything.')
        : undefined,
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Delete'), style: 'destructive', onPress: () => removeCustom(category) },
      ],
    );
  };

  return (
    <AppModal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <View style={{ width: 60 }} />
            <Text style={styles.title}>{t('Edit categories')}</Text>
            <TouchableOpacity onPress={onClose} style={{ width: 60, alignItems: 'flex-end' }} accessibilityRole="button">
              <Text style={styles.done}>{t('Done')}</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.help}>{t('Turn off the categories you don’t wear. They disappear from your Sort tab and from the list when you add a piece.')}</Text>

            <Text style={styles.section}>{t('Quick set')}</Text>
            <View style={styles.presets}>
              {([['women', t('Womenswear'), 'woman-outline'], ['men', t('Menswear'), 'man-outline'], ['all', t('Show all'), 'apps-outline']] as const).map(([key, label, icon]) => (
                <TouchableOpacity key={key} style={styles.preset} onPress={() => applyPreset(key)} activeOpacity={0.8}>
                  <Ionicons name={icon} size={18} color={Colors.textPrimary} />
                  <Text style={styles.presetText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.section}>{t('Add your own')}</Text>
            <View style={styles.addRow}>
              <TextInput
                style={styles.input}
                placeholder={t('Like Ties, Hats or Swimwear')}
                placeholderTextColor={Colors.mediumGray}
                value={newName}
                onChangeText={setNewName}
                onSubmitEditing={add}
                returnKeyType="done"
                maxLength={24}
                autoCapitalize="words"
              />
              <TouchableOpacity style={[styles.addButton, !newName.trim() && { opacity: 0.4 }]} onPress={add} disabled={!newName.trim()}>
                <Text style={styles.addButtonText}>{t('Add')}</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.section}>{t('Your categories')}</Text>
            <View style={styles.list}>
              {allCategories.map((category, index) => (
                <View key={category} style={[styles.row, index < allCategories.length - 1 && styles.rowBorder]}>
                  <Text style={[styles.rowText, isHidden(category) && styles.rowTextOff]} numberOfLines={1}>{t(category)}</Text>
                  {isCustom(category) && (
                    <TouchableOpacity onPress={() => remove(category)} style={styles.trash} accessibilityLabel={t('Delete {category}', { category: category })}>
                      <Ionicons name="trash-outline" size={18} color={Colors.primaryDark} />
                    </TouchableOpacity>
                  )}
                  <Switch
                    value={!isHidden(category)}
                    onValueChange={(on) => setHidden(category, !on)}
                    trackColor={{ false: Colors.lightGray, true: Colors.primary }}
                    thumbColor={Colors.white}
                    ios_backgroundColor={Colors.lightGray}
                    accessibilityLabel={t('Show {category}', { category: category })}
                  />
                </View>
              ))}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.md },
  title: { fontSize: Typography.fontSize.md, fontWeight: '800', color: Colors.textPrimary },
  done: { fontSize: Typography.fontSize.base, fontWeight: '800', color: Colors.primary },
  content: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.xxxl },
  help: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 19, marginBottom: Spacing.md },
  section: { marginTop: Spacing.lg, marginBottom: Spacing.sm, fontSize: Typography.fontSize.sm, fontWeight: '800', color: Colors.textPrimary, textTransform: 'uppercase', letterSpacing: 0.5 },
  presets: { flexDirection: 'row', gap: Spacing.sm },
  preset: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: Spacing.md, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.textPrimary, backgroundColor: Colors.white },
  presetText: { fontSize: Typography.fontSize.sm, fontWeight: '800', color: Colors.textPrimary },
  addRow: { flexDirection: 'row', gap: Spacing.sm },
  input: { flex: 1, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, fontSize: Typography.fontSize.base, color: Colors.textPrimary },
  addButton: { backgroundColor: Colors.primary, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.lg, alignItems: 'center', justifyContent: 'center' },
  addButtonText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
  list: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, paddingVertical: Spacing.md, gap: Spacing.sm },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  rowText: { flex: 1, fontSize: Typography.fontSize.base, fontWeight: '600', color: Colors.textPrimary },
  rowTextOff: { color: Colors.mediumGray },
  trash: { padding: 6 },
});
