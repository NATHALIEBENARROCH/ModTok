import React, { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSocial } from '../context/SocialContext';
import { MODTOK_STYLING_SHARE, dollars, getServices, saveMyServices } from '../lib/stylingPayments';
import { t } from '../i18n';

const DEFAULT_INCLUDES = t('One live session each month (video call or home visit), plus new outfits from your closet.');

const toCents = (text: string) => {
  const value = Number(text.replace(/[^0-9.]/g, ''));
  return text.trim() === '' || !Number.isFinite(value) ? null : Math.round(value * 100);
};

// Stylist sets their closet setup fee and monthly plan, and their payout account.
export default function StylistPricesScreen({ navigation }: { navigation: any }) {
  const { myUserId } = useSocial();
  const { sellerStatus, refreshSellerStatus, startSellerOnboarding, openSellerDashboard } = useMarketplace();
  const [setup, setSetup] = useState('');
  const [monthly, setMonthly] = useState('');
  const [includes, setIncludes] = useState(DEFAULT_INCLUDES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const payoutsReady = sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled;

  useEffect(() => {
    void refreshSellerStatus().catch(() => undefined);
    if (!myUserId) return;
    getServices(myUserId)
      .then((s) => {
        if (s?.setup_fee_cents) setSetup(String(s.setup_fee_cents / 100));
        if (s?.monthly_cents) setMonthly(String(s.monthly_cents / 100));
        if (s?.monthly_includes) setIncludes(s.monthly_includes);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [myUserId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const setupCents = toCents(setup);
    const monthlyCents = toCents(monthly);
    for (const cents of [setupCents, monthlyCents]) {
      if (cents != null && (cents < 1000 || cents > 1000000)) {
        return Alert.alert(t('Check your prices'), t('Prices can be from $10 to $10,000.'));
      }
    }
    if (monthlyCents && !/live|video|call|visit|session/i.test(includes)) {
      return Alert.alert(
        t('Include a live session'),
        t('Please say that the monthly plan includes a live session with you (a video call or a home visit). This is what lets clients pay you through ModTok.'),
      );
    }
    try {
      setSaving(true);
      await saveMyServices({ setup_fee_cents: setupCents, monthly_cents: monthlyCents, monthly_includes: includes.trim() || null });
      Alert.alert(t('Prices saved'), t('Your clients can now pay you in the app.'));
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(t('Not saved'), e?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const openPayouts = async () => {
    try {
      const url = payoutsReady ? await openSellerDashboard() : await startSellerOnboarding();
      await Linking.openURL(url);
    } catch (e: any) {
      Alert.alert(t('Could not open'), e?.message ?? t('Please try again.'));
    }
  };

  const youGet = (text: string) => {
    const cents = toCents(text);
    return cents ? t('You get {amount} (ModTok keeps 10%)', { amount: dollars(Math.round(cents * (1 - MODTOK_STYLING_SHARE))) }) : ' ';
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('Prices and payouts')} onBack={() => navigation.goBack()} />
      {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xl }} /> : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TouchableOpacity style={styles.payoutCard} onPress={openPayouts}>
            <Ionicons name={payoutsReady ? 'checkmark-circle' : 'card-outline'} size={22} color={payoutsReady ? Colors.green : Colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.payoutTitle}>{payoutsReady ? t('Payouts are set up') : t('Set up payouts')}</Text>
              <Text style={styles.payoutText}>
                {payoutsReady ? t('Client payments go to your bank account.') : t('Needed before clients can pay you. Same as selling in ModTok.')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.mediumGray} />
          </TouchableOpacity>

          <Text style={styles.label}>{t('Closet setup fee')}</Text>
          <Text style={styles.help}>{t('One-time fee to photograph and add your client\'s wardrobe.')}</Text>
          <View style={styles.moneyRow}>
            <Text style={styles.dollar}>$</Text>
            <TextInput style={styles.moneyInput} keyboardType="decimal-pad" placeholder="e.g. 250" placeholderTextColor={Colors.mediumGray} value={setup} onChangeText={setSetup} />
          </View>
          <Text style={styles.youGet}>{youGet(setup)}</Text>

          <Text style={styles.label}>{t('Monthly plan')}</Text>
          <Text style={styles.help}>{t('Charged every month until the client cancels.')}</Text>
          <View style={styles.moneyRow}>
            <Text style={styles.dollar}>$</Text>
            <TextInput style={styles.moneyInput} keyboardType="decimal-pad" placeholder="e.g. 99" placeholderTextColor={Colors.mediumGray} value={monthly} onChangeText={setMonthly} />
            <Text style={styles.perMonth}>{t('/ month')}</Text>
          </View>
          <Text style={styles.youGet}>{youGet(monthly)}</Text>

          <Text style={styles.label}>{t('What the monthly plan includes')}</Text>
          <TextInput style={styles.includes} multiline value={includes} onChangeText={setIncludes} />

          <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.saveText}>{t('Save prices')}</Text>}
          </TouchableOpacity>
          <Text style={styles.note}>{t('Leave a price empty if you don\'t offer it.')}</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.base, paddingBottom: 80 },
  payoutCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, marginBottom: Spacing.lg },
  payoutTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  payoutText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  label: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary, marginTop: Spacing.base },
  help: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 2, marginBottom: Spacing.sm },
  moneyRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, paddingHorizontal: Spacing.md },
  dollar: { fontSize: Typography.fontSize.lg, color: Colors.textSecondary, marginRight: 4 },
  moneyInput: { flex: 1, fontSize: Typography.fontSize.lg, paddingVertical: 12, color: Colors.textPrimary },
  perMonth: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary },
  youGet: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginTop: 4 },
  includes: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, padding: Spacing.md, minHeight: 80, textAlignVertical: 'top', fontSize: Typography.fontSize.sm, color: Colors.textPrimary, marginTop: Spacing.sm },
  saveBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.xl },
  saveText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
  note: { fontSize: Typography.fontSize.xs, color: Colors.textLight, textAlign: 'center', marginTop: Spacing.sm },
});
