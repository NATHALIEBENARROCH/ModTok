import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CommonActions, useNavigation, useRoute } from '@react-navigation/native';
import {
  confirmPlatformPayPayment,
  initPaymentSheet,
  initStripe,
  isPlatformPaySupported,
  openPlatformPaySetup,
  PlatformPay,
  PlatformPayButton,
  presentPaymentSheet,
} from '../lib/stripeNative';
import { functionError, useMarketplace } from '../context/MarketplaceContext';
import { supabase } from '../lib/supabase';
import {
  BundleDiscount,
  PACKAGE_SIZE_LABELS,
  ShippingAddress,
  BUYER_PROTECTION_INFO,
  bundleDiscountBps,
  bundlePackageSize,
  buyerProtectionCents,
  formatMoney,
  RETURN_DAYS,
  SellerType,
  shippingPriceFor,
} from '../types/marketplace';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import CountryToggle from '../components/CountryToggle';
import { addressLabels, addressProblem, countriesServedFrom, Country, hasRegion, normalizePostalCode, toCountry } from '../lib/address';
import { t, tn } from '../i18n';
import { sizeText } from '../lib/sizes';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import AboutPrice from '../components/AboutPrice';

function CheckoutField({ label, value, onChangeText, placeholder, half = false, keyboardType, autoCapitalize }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  half?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'number-pad';
  autoCapitalize?: 'none' | 'words' | 'characters';
}) {
  return (
    <View style={[styles.fieldWrap, half && styles.halfField]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.mediumGray}
        keyboardType={keyboardType ?? 'default'}
        inputAccessoryViewID={keyboardType && keyboardType !== 'default' ? KEYBOARD_DONE_ID : undefined}
        autoCapitalize={autoCapitalize ?? (label === 'Email' ? 'none' : 'words')}
        returnKeyType="next"
      />
    </View>
  );
}

export default function CheckoutScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const requestedIds: string[] = route.params?.listingIds ?? (route.params?.listingId ? [route.params.listingId] : []);
  const {
    listings,
    runOrderAction,
    refreshOrders,
    refreshListings,
    shippingRate,
    getBundleDiscount,
    getSellerInfo,
    bundle,
    removeFromBundle,
    clearBundle,
  } = useMarketplace();
  // A bundle checkout follows the live bundle, so removing an item here updates it.
  const [isBundleCheckout] = useState(() => Boolean(
    bundle
    && requestedIds.length === bundle.listingIds.length
    && requestedIds.every((id) => bundle.listingIds.includes(id)),
  ));
  const listingIds = isBundleCheckout ? bundle?.listingIds ?? [] : requestedIds;
  const liveItems = useMemo(
    () => listingIds.map((id) => listings.find((item) => item.id === id)).filter(Boolean) as typeof listings,
    [listingIds, listings],
  );
  // Once paid, keep showing what was bought while the lists refresh behind the alert.
  const [paidItems, setPaidItems] = useState<typeof listings | null>(null);
  const items = paidItems ?? liveItems;
  const listing = items[0];
  const [discount, setDiscount] = useState<BundleDiscount | null>(null);
  const [processing, setProcessing] = useState(false);
  const [name, setName] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState<Country>('US');
  // Where the seller ships from decides the shipping price (Canada, US, or cross-border).
  const [sellerCountry, setSellerCountry] = useState<Country>('US');
  const [countryTouched, setCountryTouched] = useState(false);
  const [sellerType, setSellerType] = useState<SellerType>('private');
  // Euros for sellers in France, US dollars in Canada and the US.
  const currency = listing?.currency ?? 'usd';
  const money = (cents: number) => formatMoney(cents, currency);

  useEffect(() => {
    if (!listing?.seller_id) return;
    getSellerInfo(listing.seller_id).then((info) => {
      const from = toCountry(info.country);
      setSellerCountry(from);
      setSellerType(info.seller_type);
      // Most buyers live in the seller's country; France ships within France only.
      if (!countryTouched || !countriesServedFrom(from).includes(country)) setCountry(from);
    }).catch(() => undefined);
  }, [listing?.seller_id]);

  useEffect(() => {
    if (items.length > 1 && listing?.seller_id) {
      getBundleDiscount(listing.seller_id).then(setDiscount);
    } else {
      setDiscount(null);
    }
  }, [getBundleDiscount, items.length, listing?.seller_id]);

  // Same math as the server; the server's numbers are what Stripe charges.
  const quote = useMemo(() => {
    const subtotal = items.reduce((sum, item) => sum + item.price_cents, 0);
    const discountBps = bundleDiscountBps(discount, items.length);
    const discountCents = Math.round((subtotal * discountBps) / 10000);
    const size = items.length > 1 ? bundlePackageSize(items) : listing?.package_size ?? 'medium';
    const shipping = shippingPriceFor(shippingRate(size), sellerCountry, country);
    const protection = buyerProtectionCents(subtotal - discountCents);
    return { subtotal, discountBps, discountCents, size, shipping, protection, total: subtotal - discountCents + shipping + protection };
  }, [discount, items, listing, shippingRate, sellerCountry, country]);
  const total = quote.total;
  const sellerName = listing?.seller?.display_name || listing?.seller?.username || 'this seller';
  // Apple Pay gets its own button on iOS. Without a card in Wallet it becomes "Set up Apple Pay".
  const [applePayReady, setApplePayReady] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    isPlatformPaySupported().then(setApplePayReady).catch(() => setApplePayReady(false));
  }, []);

  const validate = (): ShippingAddress | null => {
    const labels = addressLabels(country);
    const required = hasRegion(country) ? [name, line1, city, state, postalCode] : [name, line1, city, postalCode];
    if (!required.every((value) => value.trim())) {
      Alert.alert(
        t('Complete shipping address'),
        hasRegion(country)
          ? t('Name, address, city, {region} and {postal} are required.', { region: labels.region.toLowerCase(), postal: labels.postal.toLowerCase() })
          : t('Name, address, city and {postal} are required.', { postal: labels.postal.toLowerCase() }),
      );
      return null;
    }
    const problem = addressProblem(country, state, postalCode);
    if (problem) {
      Alert.alert(problem.title, problem.message);
      return null;
    }
    if (country !== sellerCountry && !phone.trim()) {
      Alert.alert(t('Add a phone number'), t('The carrier needs a phone number for packages between Canada and the US.'));
      return null;
    }
    return {
      name: name.trim(),
      line1: line1.trim(),
      line2: line2.trim() || undefined,
      city: city.trim(),
      state: hasRegion(country) ? state.trim().toUpperCase() : '',
      postal_code: normalizePostalCode(country, postalCode),
      country,
      phone: phone.trim() || undefined,
    };
  };

  // Creates the order on the server and returns what Stripe needs to take the payment.
  const startCheckout = async (shippingAddress: ShippingAddress) => {
    const { data, error } = await supabase.functions.invoke('marketplace-checkout', {
      body: { listing_ids: items.map((item) => item.id), shipping_address: shippingAddress },
    });
    if (error) throw await functionError(error, t('Could not start checkout.'));
    if (!data?.payment_intent_client_secret || !data?.publishable_key || !data?.order_id) {
      throw new Error(t('Checkout is not fully configured yet.'));
    }
    await initStripe({
      publishableKey: data.publishable_key,
      merchantIdentifier: 'merchant.com.modtok.app', // Apple Pay
      urlScheme: 'modtok',
    });
    return {
      orderId: data.order_id as string,
      clientSecret: data.payment_intent_client_secret as string,
      // The server's total is what Stripe charges, so Apple Pay shows that amount.
      amountCents: typeof data.amount_cents === 'number' ? data.amount_cents as number : total,
      currency: String(data.currency ?? currency).toUpperCase(),
      // The seller's account takes the payment, so Apple Pay uses the seller's country.
      merchantCountry: String(data.merchant_country ?? (sellerCountry === 'FR' ? 'FR' : 'US')).toUpperCase(),
    };
  };

  // After buying, open My Purchases with the bought item's page and checkout removed from the
  // history, so Back returns to the marketplace instead of an item that is already sold.
  const showPurchases = () => {
    navigation.dispatch((state: any) => {
      const routes = state.routes.filter((route: any) => !['ProductDetail', 'Checkout'].includes(route.name));
      routes.push({ key: `Orders-${Date.now()}`, name: 'Orders', params: { initialTab: 'Purchases' } });
      return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
    });
  };

  const paymentDone = async () => {
    // Refresh listings too, so the item no longer shows as for sale when going back.
    setPaidItems(items);
    if (isBundleCheckout) clearBundle();
    await Promise.all([refreshOrders(), refreshListings()]);
    Alert.alert(t('Payment received'), t('Your purchase is confirmed. You can follow shipping in My Purchases.'), [
      { text: t('View purchases'), onPress: showPurchases },
    ]);
  };

  const paymentFailed = async (orderId: string | null, error: any) => {
    if (orderId) {
      try {
        await runOrderAction({ action: 'cancel_checkout', order_id: orderId });
      } catch {
        // A successful payment cannot be canceled here; the webhook will confirm it.
      }
    }
    Alert.alert(t('Checkout could not continue'), error?.message ?? t('Please try again.'));
  };

  const pay = async () => {
    if (!listing) return;
    if (Platform.OS === 'web') {
      Alert.alert(t('Use ModTok on your phone'), t('Secure card checkout opens in the iOS or Android app.'));
      return;
    }
    const shippingAddress = validate();
    if (!shippingAddress) return;

    setProcessing(true);
    let orderId: string | null = null;
    try {
      const checkout = await startCheckout(shippingAddress);
      orderId = checkout.orderId;

      const { error: initError } = await initPaymentSheet({
        merchantDisplayName: 'ModTok',
        paymentIntentClientSecret: checkout.clientSecret,
        returnURL: 'modtok://stripe-redirect',
        allowsDelayedPaymentMethods: false,
        // Apple Pay also shows at the top of the payment sheet on devices that have it set up.
        applePay: { merchantCountryCode: checkout.merchantCountry },
        defaultBillingDetails: { name: shippingAddress.name, phone: shippingAddress.phone },
        style: 'automatic',
      });
      if (initError) throw new Error(initError.message);

      const { error: paymentError } = await presentPaymentSheet();
      if (paymentError) {
        if (paymentError.code === 'Canceled') {
          if (orderId) await runOrderAction({ action: 'cancel_checkout', order_id: orderId });
          return;
        }
        throw new Error(paymentError.message);
      }
      await paymentDone();
    } catch (error: any) {
      await paymentFailed(orderId, error);
    } finally {
      setProcessing(false);
    }
  };

  const payWithApplePay = async () => {
    if (!listing) return;
    if (!applePayReady) {
      // No card in Wallet yet: Apple's "Set up Apple Pay" flow.
      await openPlatformPaySetup();
      return;
    }
    const shippingAddress = validate();
    if (!shippingAddress) return;

    setProcessing(true);
    let orderId: string | null = null;
    try {
      const checkout = await startCheckout(shippingAddress);
      orderId = checkout.orderId;

      const { error: paymentError } = await confirmPlatformPayPayment(checkout.clientSecret, {
        applePay: {
          merchantCountryCode: checkout.merchantCountry,
          currencyCode: checkout.currency,
          cartItems: [
            { label: t('ModTok'), amount: (checkout.amountCents / 100).toFixed(2), paymentType: PlatformPay.PaymentType.Immediate },
          ],
        },
      });
      if (paymentError) {
        if (paymentError.code === 'Canceled') {
          if (orderId) await runOrderAction({ action: 'cancel_checkout', order_id: orderId });
          return;
        }
        throw new Error(paymentError.message);
      }
      await paymentDone();
    } catch (error: any) {
      await paymentFailed(orderId, error);
    } finally {
      setProcessing(false);
    }
  };

  if (!listing || (!paidItems && items.length !== listingIds.length)) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>{listing ? t('Something in this order is no longer available.') : t('This item is no longer available.')}</Text>
        <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}><Text style={styles.cancelText}>{t('Go back')}</Text></TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()} disabled={processing}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Secure checkout')}</Text>
        <View style={styles.backButton} />
      </View>

      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
          <View style={styles.totalCard}>
            <Text style={styles.totalEyebrow}>{t('PAYMENT TOTAL')}</Text>
            <Text style={styles.total}>{money(total)}</Text>
            <Text style={styles.totalNote}>{currency.toUpperCase()} · {items.length > 1 ? tn(items.length, '{n} item from {seller}', '{n} items from {seller}', { seller: sellerName }) : listing.title}</Text>
            <AboutPrice cents={total} currency={currency} paying style={styles.totalNote} />
          </View>

          <View style={styles.itemsCard}>
            {items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={styles.itemImageFrame}>
                  {item.image_urls?.[0] ? <Image source={{ uri: item.image_urls[0] }} style={styles.itemImage} resizeMode="contain" /> : <Ionicons name="shirt-outline" size={20} color={Colors.mediumGray} />}
                </View>
                <View style={styles.itemCopy}>
                  <Text style={styles.itemTitle} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.itemMeta} numberOfLines={1}>
                    {item.listing_kind === 'outfit' ? t('Outfit · {count} pieces', { count: item.pieces?.length ?? 0 }) : [item.brand, sizeText(item.size)].filter(Boolean).join(' · ') || t(item.category)}
                  </Text>
                </View>
                <Text style={styles.itemPrice}>{money(item.price_cents)}</Text>
                {isBundleCheckout && (
                  <TouchableOpacity style={styles.removeButton} onPress={() => removeFromBundle(item.id)} disabled={processing} accessibilityLabel={t('Remove {title}', { title: item.title })}>
                    <Ionicons name="close" size={16} color={Colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <View style={styles.divider} />
            <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{t('Items')}</Text><Text style={styles.summaryValue}>{money(quote.subtotal)}</Text></View>
            {quote.discountCents > 0 && (
              <View style={styles.summaryRow}><Text style={styles.discountLabel}>{t('Bundle discount ({percent}%)', { percent: Math.round(quote.discountBps / 100) })}</Text><Text style={styles.discountLabel}>−{money(quote.discountCents)}</Text></View>
            )}
            <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{t('Shipping · {size} package, tracked', { size: PACKAGE_SIZE_LABELS[quote.size] })}</Text><Text style={styles.summaryValue}>{money(quote.shipping)}</Text></View>
            <TouchableOpacity style={styles.summaryRow} onPress={() => Alert.alert(t('Buyer Protection'), BUYER_PROTECTION_INFO)} accessibilityRole="button" accessibilityLabel={t('About Buyer Protection')}>
              <View style={styles.protectionLabel}>
                <Ionicons name="shield-checkmark-outline" size={15} color={Colors.green} />
                <Text style={styles.summaryLabel}>{t('Buyer Protection')}</Text>
                <Ionicons name="information-circle-outline" size={15} color={Colors.textSecondary} />
              </View>
              <Text style={styles.summaryValue}>{money(quote.protection)}</Text>
            </TouchableOpacity>
          </View>

          {isBundleCheckout && (
            <TouchableOpacity style={styles.addMore} onPress={() => navigation.navigate('Marketplace', { sellerId: listing.seller_id })} disabled={processing}>
              <Ionicons name="add-circle-outline" size={18} color={Colors.primaryDark} />
              <Text style={styles.addMoreText}>{t('Add more from {name} · one shipping', { name: sellerName })}</Text>
            </TouchableOpacity>
          )}

          {sellerCountry === 'FR' && (
            <View style={styles.rightsCard}>
              <Ionicons name={sellerType === 'professional' ? 'return-down-back-outline' : 'information-circle-outline'} size={18} color={Colors.textPrimary} />
              <Text style={styles.rightsText}>
                {sellerType === 'professional'
                  ? t('Professional seller: you can return this order within {days} days of delivery for a refund (right of withdrawal).', { days: RETURN_DAYS })
                  : t('Private seller: the 14-day right of withdrawal does not apply. Buyer Protection still covers items that never arrive or are not as described.')}
              </Text>
            </View>
          )}

          <Text style={styles.sectionTitle}>{t('Shipping address')}</Text>
          <Text style={styles.sectionNote}>{sellerCountry === 'FR' ? t('This seller ships within France.') : t('Delivery in Canada and the United States.')}</Text>
          {countriesServedFrom(sellerCountry).length > 1 && (
            <CountryToggle
              value={country}
              options={countriesServedFrom(sellerCountry)}
              onChange={(next) => { setCountry(next); setCountryTouched(true); }}
            />
          )}

          <CheckoutField label={t('Full name')} value={name} onChangeText={setName} placeholder={t('Name on the delivery')} />
          <CheckoutField label={t('Street address')} value={line1} onChangeText={setLine1} placeholder={t('123 Main Street')} />
          <CheckoutField label={t('Apartment, suite (optional)')} value={line2} onChangeText={setLine2} placeholder={t('Apt 4B')} />
          <CheckoutField label={t('City')} value={city} onChangeText={setCity} placeholder={t('City')} />
          <View style={styles.fieldRow}>
            {hasRegion(country) && (
              <CheckoutField label={addressLabels(country).region} value={state} onChangeText={setState} placeholder={addressLabels(country).regionPlaceholder} half autoCapitalize="characters" />
            )}
            <CheckoutField
              label={addressLabels(country).postal}
              value={postalCode}
              onChangeText={setPostalCode}
              placeholder={addressLabels(country).postalPlaceholder}
              half
              autoCapitalize="characters"
              keyboardType={country === 'CA' ? 'default' : 'number-pad'}
            />
          </View>
          <CheckoutField label={country !== sellerCountry ? t('Phone') : t('Phone (optional)')} value={phone} onChangeText={setPhone} placeholder={t('For delivery updates')} keyboardType="phone-pad" />

          {Platform.OS === 'ios' && (
            <View style={styles.applePayWrap}>
              <PlatformPayButton
                type={applePayReady ? PlatformPay.ButtonType.Buy : PlatformPay.ButtonType.SetUp}
                appearance={PlatformPay.ButtonStyle.Black}
                borderRadius={BorderRadius.pill}
                onPress={payWithApplePay}
                disabled={processing}
                style={styles.applePayButton}
              />
              <Text style={styles.applePayNote}>
                {applePayReady ? t('Pay instantly with Apple Pay.') : t('Add a card to Wallet to pay with Apple Pay.')}
              </Text>
            </View>
          )}

          <View style={styles.paymentCard}>
            <Ionicons name="card-outline" size={24} color={Colors.primary} />
            <View style={styles.paymentCopy}>
              <Text style={styles.paymentTitle}>{Platform.OS === 'ios' ? t('Or pay by card') : t('Pay by card')}</Text>
              <Text style={styles.paymentText}>{t('Tap Pay below to use a card on Stripe’s secure payment sheet. ModTok never stores your card number.')}</Text>
            </View>
          </View>
          <View style={{ height: 118 }} />
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()} disabled={processing}>
            <Text style={styles.cancelText}>{t('Cancel')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.payButton, processing && styles.disabled]} onPress={pay} disabled={processing}>
            {processing ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="lock-closed" size={17} color={Colors.white} />}
            <Text style={styles.payText}>{processing ? t('Opening payment...') : t('Pay {amount}', { amount: money(total) })}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, backgroundColor: Colors.background },
  keyboard: { flex: 1 },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  content: { padding: Spacing.base },
  rightsCard: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginTop: Spacing.base, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  rightsText: { flex: 1, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  totalCard: { alignItems: 'center', padding: Spacing.xl, backgroundColor: Colors.black, borderRadius: BorderRadius.xl },
  totalEyebrow: { color: Colors.primaryLight, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 1 },
  total: { marginTop: 4, color: Colors.white, fontSize: 38, fontWeight: '800' },
  totalNote: { marginTop: 4, color: Colors.lightGray, fontSize: Typography.fontSize.sm, textAlign: 'center' },
  itemsCard: { marginTop: Spacing.md, padding: Spacing.md, gap: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  itemImageFrame: { width: 44, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.sm, backgroundColor: Colors.background, overflow: 'hidden' },
  itemImage: { width: '100%', height: '100%' },
  itemCopy: { flex: 1, minWidth: 0 },
  itemTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  itemMeta: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  itemPrice: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  removeButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: Colors.cardBorder },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  summaryLabel: { flexShrink: 1, color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  protectionLabel: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
  summaryValue: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  discountLabel: { color: Colors.green, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  addMore: { marginTop: Spacing.sm, alignSelf: 'center', minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md },
  addMoreText: { color: Colors.primaryDark, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  sectionTitle: { marginTop: Spacing.xl, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  sectionNote: { marginTop: 4, marginBottom: Spacing.base, color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  fieldWrap: { marginBottom: Spacing.md },
  halfField: { flex: 1 },
  fieldRow: { flexDirection: 'row', gap: Spacing.sm },
  fieldLabel: { marginBottom: 6, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.4 },
  input: { minHeight: 50, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  applePayWrap: { marginTop: Spacing.sm, marginBottom: Spacing.md },
  applePayButton: { width: '100%', height: 54 },
  applePayNote: { marginTop: 6, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, textAlign: 'center' },
  paymentCard: { marginTop: Spacing.sm, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, padding: Spacing.base, backgroundColor: '#F9E5E1', borderRadius: BorderRadius.lg },
  paymentCopy: { flex: 1 },
  paymentTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  paymentText: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  footer: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  cancelButton: { flex: 0.8, minHeight: 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.lg, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder },
  cancelText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  payButton: { flex: 1.55, minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  disabled: { backgroundColor: Colors.mediumGray },
  payText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  title: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800', textAlign: 'center' },
});
