import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import AccountTypePicker from '../components/AccountTypePicker';
import { usePortal } from '../context/PortalContext';
import { AccountType } from '../context/SocialContext';
import { t } from '../i18n';

// Settings > Account type. Anyone can become a stylist, influencer or brand (or go back) at any time.
export default function AccountTypeScreen({ navigation }: { navigation: any }) {
  const { accountType, setAccountType } = usePortal();
  const [choice, setChoice] = useState<AccountType>(accountType);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    try {
      setSaving(true);
      await setAccountType(choice);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(t('Not saved'), /account_type/.test(e?.message ?? '')
        ? (choice === 'brand' ? t('The brand setup for the database has not been run yet.') : t('The stylist setup for the database has not been run yet.'))
        : e?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('Account type')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          {t('Stylists, influencers and brands get their own studio in ModTok, and keep their own closet too. You can switch back any time.')}
        </Text>
        <AccountTypePicker value={choice} onChange={setChoice} disabled={saving} />
        <TouchableOpacity
          style={[styles.saveBtn, (saving || choice === accountType) && { opacity: 0.5 }]}
          onPress={save}
          disabled={saving || choice === accountType}
        >
          {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.saveText}>{t('Save')}</Text>}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.base },
  intro: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.base, lineHeight: 19 },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.xl },
  saveText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
});
