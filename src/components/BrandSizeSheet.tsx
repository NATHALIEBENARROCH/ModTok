import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppModal from './AppModal';
import { Ionicons } from '@expo/vector-icons';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import SizePicker from './SizePicker';
import { ONE_SIZE } from '../lib/sizes';
import { useMarketplace } from '../context/MarketplaceContext';
import { MarketplaceListing } from '../types/marketplace';
import { t } from '../i18n';

/** Brands: change one size of a piece that is for sale, or add another size to it. */
export default function BrandSizeSheet({ rows, editing, onClose }: {
  /** Every size of the piece that is for sale. */
  rows: MarketplaceListing[];
  /** The size to change, or null to add one. */
  editing: MarketplaceListing | null;
  onClose: () => void;
}) {
  const { setListingSize, addListingSize } = useMarketplace();
  const [size, setSize] = useState(editing ? editing.size || ONE_SIZE : '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!size) return Alert.alert(t('Add a size'), t('Tap a size, or type another one.'));
    if (editing && size === (editing.size || ONE_SIZE)) return onClose();
    if (rows.some((row) => row.id !== editing?.id && (row.size || ONE_SIZE) === size)) {
      return Alert.alert(t('This size is already for sale'), t('Use + and − to change how many you have.'));
    }
    const saved = size === ONE_SIZE ? '' : size; // brand listings keep "One size" empty
    try {
      setSaving(true);
      if (editing) await setListingSize(editing.id, saved);
      else await addListingSize(rows[0], saved);
      onClose();
    } catch (e: any) {
      Alert.alert(t('Not saved'), e?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal visible animationType="slide" presentationStyle="pageSheet" padTop onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.sheet} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Text style={styles.title}>{editing ? t('Change size') : t('Add a size')}</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel={t('Close')} hitSlop={10}>
            <Ionicons name="close" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.piece}>{rows[0].title}</Text>
          <SizePicker category={rows[0].category} value={size} likeSize={rows[rows.length - 1].size} onChange={setSize} />
          <TouchableOpacity style={[styles.save, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            <Text style={styles.saveText}>{saving ? t('Saving...') : t('Save')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.base },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '800', color: Colors.textPrimary },
  content: { paddingHorizontal: Spacing.base, paddingBottom: 40 },
  piece: { fontSize: Typography.fontSize.base, color: Colors.textSecondary, marginBottom: Spacing.md },
  save: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.lg, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill },
  saveText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
