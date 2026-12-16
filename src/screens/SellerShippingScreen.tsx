import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMarketplace } from '../context/MarketplaceContext';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import CountryToggle from '../components/CountryToggle';
import { addressLabels, addressProblem, Country, hasRegion, normalizePostalCode, toCountry } from '../lib/address';
import { deviceRegion, t } from '../i18n';
import { SellerType } from '../types/marketplace';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';

const DISCOUNT_CHOICES = [0, 5, 10, 15, 20, 25, 30];

function Field({ label, value, onChangeText, placeholder, half = false, keyboardType, autoCapitalize = 'words' }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  half?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'number-pad';
  autoCapitalize?: 'none' | 'words' | 'characters';
}) {
  return (
    <View style={[styles.fieldWrap, half && styles.half]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.mediumGray}
        keyboardType={keyboardType ?? 'default'}
        inputAccessoryViewID={keyboardType && keyboardType !== 'default' ? KEYBOARD_DONE_ID : undefined}
        autoCapitalize={autoCapitalize}
      />
    </View>
  );
}

function DiscountRow({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <View style={styles.discountRow}>
      <Text style={styles.discountLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.discountChoices}>
        {DISCOUNT_CHOICES.map((percent) => (
          <TouchableOpacity
            key={percent}
            style={[styles.discountChip, value === percent && styles.discountChipActive]}
            onPress={() => onChange(percent)}
          >
            <Text style={[styles.discountChipText, value === percent && styles.discountChipTextActive]}>
              {percent === 0 ? t('None') : `${percent}%`}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

/** Seller's ship-from address (printed on prepaid labels) and bundle discounts. */
export default function SellerShippingScreen() {
  const navigation = useNavigation<any>();
  const { shipFrom, saveShipFrom, myBundleDiscount, saveBundleDiscount, sellerProfile, saveSellerProfile, franceReady } = useMarketplace();
  const [sellerType, setSellerType] = useState<SellerType>('private');
  const [businessName, setBusinessName] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [name, setName] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState<Country>(deviceRegion === 'FR' ? 'FR' : deviceRegion === 'US' ? 'US' : 'CA');
  const [phone, setPhone] = useState('');
  const [bundlesOn, setBundlesOn] = useState(true);
  const [two, setTwo] = useState(10);
  const [three, setThree] = useState(15);
  const [five, setFive] = useState(20);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (shipFrom) {
      setName(shipFrom.name ?? '');
      setLine1(shipFrom.line1 ?? '');
      setLine2(shipFrom.line2 ?? '');
      setCity(shipFrom.city ?? '');
      setState(shipFrom.state ?? '');
      setPostalCode(shipFrom.postal_code ?? '');
      setCountry(toCountry(shipFrom.country));
      setPhone(shipFrom.phone ?? '');
    }
  }, [shipFrom]);

  useEffect(() => {
    setSellerType(sellerProfile.seller_type);
    setBusinessName(sellerProfile.business_name ?? '');
    setBusinessId(sellerProfile.business_id ?? '');
  }, [sellerProfile]);

  useEffect(() => {
    if (myBundleDiscount) {
      setBundlesOn(myBundleDiscount.enabled);
      setTwo(Math.round(myBundleDiscount.two_items_bps / 100));
      setThree(Math.round(myBundleDiscount.three_items_bps / 100));
      setFive(Math.round(myBundleDiscount.five_items_bps / 100));
    }
  }, [myBundleDiscount]);

  const save = async () => {
    const labels = addressLabels(country);
    const required = hasRegion(country) ? [name, line1, city, state, postalCode] : [name, line1, city, postalCode];
    if (!required.every((value) => value.trim())) {
      Alert.alert(
        t('Complete your address'),
        hasRegion(country)
          ? t('Name, street, city, {region} and {postal} are needed for the shipping label.', { region: labels.region.toLowerCase(), postal: labels.postal.toLowerCase() })
          : t('Name, street, city and {postal} are needed for the shipping label.', { postal: labels.postal.toLowerCase() }),
      );
      return;
    }
    const professional = country === 'FR' && sellerType === 'professional';
    if (professional && (!businessName.trim() || !/^\d{14}$/.test(businessId.replace(/\s/g, '')))) {
      Alert.alert(t('Business details'), t('Professional sellers show their business name and 14-digit SIRET number to buyers (EU law).'));
      return;
    }
    const problem = addressProblem(country, state, postalCode);
    if (problem) {
      Alert.alert(problem.title, problem.message);
      return;
    }
    try {
      setSaving(true);
      await saveShipFrom({
        name: name.trim(),
        line1: line1.trim(),
        line2: line2.trim() || undefined,
        city: city.trim(),
        state: hasRegion(country) ? state.trim().toUpperCase() : '',
        postal_code: normalizePostalCode(country, postalCode),
        country,
        phone: phone.trim() || undefined,
      });
      await saveSellerProfile({
        seller_type: professional ? 'professional' : 'private',
        business_name: professional ? businessName : null,
        business_id: professional ? businessId : null,
      });
      await saveBundleDiscount({
        enabled: bundlesOn,
        two_items_bps: two * 100,
        three_items_bps: three * 100,
        five_items_bps: five * 100,
      });
      Alert.alert(t('Saved'), t('Your shipping and bundle settings are up to date.'), [
        { text: t('Done'), onPress: () => navigation.goBack() },
      ]);
    } catch (error: any) {
      Alert.alert(t('Could not save'), error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} disabled={saving}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Shipping & bundles')}</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
          <View style={styles.infoCard}>
            <Ionicons name="print-outline" size={24} color={Colors.primary} />
            <View style={styles.infoCopy}>
              <Text style={styles.infoTitle}>{t('Prepaid shipping labels')}</Text>
              <Text style={styles.infoText}>
                {t('When something sells, a prepaid label appears in My Sales. Print it (or show it at the post office), pack the item, and drop it off. The buyer already paid for shipping.')}
              </Text>
            </View>
          </View>

          <Text style={styles.sectionTitle}>{t('Ship-from address')}</Text>
          <Text style={styles.sectionNote}>{t('Printed on your shipping labels as the return address.')}</Text>
          <CountryToggle value={country} onChange={setCountry} options={franceReady || country === 'FR' ? ['CA', 'US', 'FR'] : ['CA', 'US']} />
          {country === 'FR' && (
            <Text style={styles.countryNote}>{t('From France you sell to buyers in France, in euros, with Colissimo labels. Payouts go to a French Stripe account.')}</Text>
          )}
          <Field label={t('Full name')} value={name} onChangeText={setName} placeholder={t('Name for the label')} />
          <Field label={t('Street address')} value={line1} onChangeText={setLine1} placeholder={t('123 Main Street')} />
          <Field label={t('Apartment, suite (optional)')} value={line2} onChangeText={setLine2} placeholder={t('Apt 4B')} />
          <Field label={t('City')} value={city} onChangeText={setCity} placeholder={t('City')} />
          <View style={styles.row}>
            {hasRegion(country) && (
              <Field label={addressLabels(country).region} value={state} onChangeText={setState} placeholder={addressLabels(country).regionPlaceholder} half autoCapitalize="characters" />
            )}
            <Field
              label={addressLabels(country).postal}
              value={postalCode}
              onChangeText={setPostalCode}
              placeholder={addressLabels(country).postalPlaceholder}
              half
              autoCapitalize="characters"
              keyboardType={country === 'CA' ? 'default' : 'number-pad'}
            />
          </View>
          <Field
            label={t('Phone (for the carrier)')}
            value={phone}
            onChangeText={setPhone}
            placeholder={country === 'FR' ? t('For delivery updates') : t('Needed for Canada ↔ US labels')}
            keyboardType="phone-pad"
          />

          {country === 'FR' && (
            <>
              <Text style={styles.sectionTitle}>{t('You sell as')}</Text>
              <Text style={styles.sectionNote}>{t('EU law: buyers must see whether you are a private person or a business. Buying from a business comes with a 14-day right to return.')}</Text>
              <View style={styles.typeRow}>
                {(['private', 'professional'] as SellerType[]).map((type) => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.typeOption, sellerType === type && styles.typeOptionActive]}
                    onPress={() => setSellerType(type)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: sellerType === type }}
                  >
                    <Ionicons name={type === 'private' ? 'person-outline' : 'storefront-outline'} size={20} color={sellerType === type ? Colors.white : Colors.textPrimary} />
                    <Text style={[styles.typeTitle, sellerType === type && styles.typeTextActive]}>{type === 'private' ? t('Private person') : t('Professional')}</Text>
                    <Text style={[styles.typeText, sellerType === type && styles.typeTextActive]}>
                      {type === 'private' ? t('Selling my own clothes') : t('Shop, brand or reseller (SIRET)')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {sellerType === 'professional' && (
                <>
                  <Field label={t('Business name')} value={businessName} onChangeText={setBusinessName} placeholder={t('As registered')} />
                  <Field label={t('SIRET number')} value={businessId} onChangeText={setBusinessId} placeholder="123 456 789 00012" keyboardType="number-pad" autoCapitalize="none" />
                  <Text style={styles.countryNote}>{t('Buyers can return your items within 14 days of delivery. When the item comes back, refund the order from My Sales.')}</Text>
                </>
              )}
            </>
          )}

          <View style={styles.bundleHeader}>
            <View style={styles.flex}>
              <Text style={styles.sectionTitle}>{t('Bundle discounts')}</Text>
              <Text style={styles.sectionNote}>{t('Buyers can pick several of your items and pay one shipping. Reward them for buying more.')}</Text>
            </View>
            <Switch value={bundlesOn} onValueChange={setBundlesOn} trackColor={{ true: Colors.primary, false: Colors.lightGray }} />
          </View>
          {bundlesOn && (
            <View style={styles.discountCard}>
              <DiscountRow label={t('2 items')} value={two} onChange={setTwo} />
              <DiscountRow label={t('3–4 items')} value={three} onChange={setThree} />
              <DiscountRow label={t('5+ items')} value={five} onChange={setFive} />
            </View>
          )}
          <View style={{ height: 110 }} />
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={[styles.saveButton, saving && styles.disabled]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="checkmark" size={19} color={Colors.white} />}
            <Text style={styles.saveText}>{saving ? t('Saving...') : t('Save')}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  content: { padding: Spacing.base },
  infoCard: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, padding: Spacing.base, borderRadius: BorderRadius.lg, backgroundColor: '#F9E5E1' },
  infoCopy: { flex: 1 },
  infoTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  infoText: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  sectionTitle: { marginTop: Spacing.xl, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  sectionNote: { marginTop: 4, marginBottom: Spacing.base, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  fieldWrap: { marginBottom: Spacing.md },
  half: { flex: 1 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  fieldLabel: { marginBottom: 6, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.4 },
  input: { minHeight: 50, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  countryNote: { marginTop: -Spacing.xs, marginBottom: Spacing.md, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  typeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  typeOption: { flex: 1, gap: 4, padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  typeOptionActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  typeTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  typeText: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 16 },
  typeTextActive: { color: Colors.white },
  bundleHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  discountCard: { padding: Spacing.md, gap: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  discountRow: { gap: Spacing.sm },
  discountLabel: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  discountChoices: { gap: Spacing.xs },
  discountChip: { minHeight: 34, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  discountChipActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  discountChipText: { color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  discountChipTextActive: { color: Colors.white },
  footer: { paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  saveButton: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  disabled: { backgroundColor: Colors.mediumGray },
  saveText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
