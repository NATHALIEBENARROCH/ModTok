import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { getBidder, saveBidder } from '../lib/liveAuctions';
import CountryToggle from '../components/CountryToggle';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import { addressLabels, addressProblem, Country, hasRegion, normalizePostalCode, toCountry } from '../lib/address';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t } from '../i18n';

function Field({ label, value, onChangeText, placeholder, keyboardType, autoCapitalize }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'phone-pad';
  autoCapitalize?: 'none' | 'words' | 'characters';
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.mediumGray}
        keyboardType={keyboardType ?? 'default'}
        inputAccessoryViewID={keyboardType === 'phone-pad' ? KEYBOARD_DONE_ID : undefined}
        autoCapitalize={autoCapitalize ?? 'words'}
      />
    </View>
  );
}

/** Saves a card and shipping address once, so winners of live auctions are charged automatically. */
export default function BidderSetupScreen() {
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cardLabel, setCardLabel] = useState<string | null>(null);
  const [country, setCountry] = useState<Country>('CA');
  const [name, setName] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [postal, setPostal] = useState('');
  const [phone, setPhone] = useState('');

  useEffect(() => {
    getBidder()
      .then((bidder) => {
        setCardLabel(bidder.ready ? bidder.card_label : null);
        const address = bidder.shipping_address;
        if (address) {
          setCountry(toCountry(address.country));
          setName(address.name ?? '');
          setLine1(address.line1 ?? '');
          setLine2(address.line2 ?? '');
          setCity(address.city ?? '');
          setRegion(address.state ?? '');
          setPostal(address.postal_code ?? '');
          setPhone(address.phone ?? '');
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    const required = hasRegion(country) ? [name, line1, city, region, postal] : [name, line1, city, postal];
    if (required.some((value) => !value.trim())) {
      Alert.alert(t('Shipping address'), t('Please fill in your full shipping address.'));
      return;
    }
    const problem = addressProblem(country, region, postal);
    if (problem) {
      Alert.alert(problem.title, problem.message);
      return;
    }
    setSaving(true);
    try {
      const ready = await saveBidder({
        name: name.trim(),
        line1: line1.trim(),
        line2: line2.trim() || undefined,
        city: city.trim(),
        state: hasRegion(country) ? region.trim().toUpperCase() : '',
        postal_code: normalizePostalCode(country, postal),
        country,
        phone: phone.trim() || undefined,
      });
      if (ready) {
        Alert.alert(t('You are ready to bid'), t('Good luck! If you win, we charge this card when the show ends.'), [
          { text: t('OK'), onPress: () => navigation.goBack() },
        ]);
      }
    } catch (error: any) {
      Alert.alert(t('Could not save'), error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const labels = addressLabels(country);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('Bidding')}</Text>
        <View style={styles.back} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? <ActivityIndicator style={{ marginTop: Spacing.xl }} color={Colors.primary} /> : (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.info}>
              <Ionicons name="shield-checkmark-outline" size={20} color={Colors.green} />
              <Text style={styles.infoText}>
                {t('When you win live, we charge your card once at the end of the show for everything you won from that seller, with one shipping fee and Buyer Protection. Your card is kept safely by Stripe, never by ModTok.')}
              </Text>
            </View>
            {cardLabel && (
              <View style={styles.card}>
                <Ionicons name="card" size={20} color={Colors.textPrimary} />
                <Text style={styles.cardText}>{t('Saved card: {card}', { card: cardLabel })}</Text>
              </View>
            )}
            <Text style={styles.section}>{t('Shipping address')}</Text>
            <CountryToggle value={country} onChange={setCountry} />
            <Field label={t('Full name')} value={name} onChangeText={setName} placeholder={t('Name on the delivery')} />
            <Field label={t('Street address')} value={line1} onChangeText={setLine1} placeholder={t('123 Main Street')} />
            <Field label={t('Apartment, suite (optional)')} value={line2} onChangeText={setLine2} placeholder={t('Apt 4B')} />
            <Field label={t('City')} value={city} onChangeText={setCity} placeholder={t('City')} />
            {hasRegion(country) && (
              <Field label={labels.region} value={region} onChangeText={setRegion} placeholder={labels.regionPlaceholder} autoCapitalize="characters" />
            )}
            <Field label={labels.postal} value={postal} onChangeText={setPostal} placeholder={labels.postalPlaceholder} autoCapitalize="characters" />
            <Field label={t('Phone (optional)')} value={phone} onChangeText={setPhone} placeholder={t('For delivery updates')} keyboardType="phone-pad" />

            <TouchableOpacity style={[styles.save, saving && { opacity: 0.7 }]} onPress={save} disabled={saving}>
              {saving ? <ActivityIndicator color={Colors.white} /> : (
                <Text style={styles.saveText}>{cardLabel ? t('Save and change card') : t('Save and add card')}</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.fontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  content: { padding: Spacing.base, paddingBottom: Spacing.xxxl },
  info: { flexDirection: 'row', gap: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md },
  infoText: { flex: 1, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
  cardText: { color: Colors.textPrimary, fontWeight: '600' },
  section: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  field: { marginTop: Spacing.sm },
  label: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginBottom: 4 },
  input: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, padding: Spacing.md, fontSize: Typography.fontSize.base, color: Colors.textPrimary },
  save: { height: 52, borderRadius: 26, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.xl },
  saveText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
});
