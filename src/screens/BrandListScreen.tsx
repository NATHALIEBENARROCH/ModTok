import React, { useMemo, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Alert,
  FlatList,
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
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import PackageSizePicker from '../components/PackageSizePicker';
import { ClothingItem, useCloset } from '../context/ClosetContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { useSocial } from '../context/SocialContext';
import { PackageSize, defaultPackageSize, formatMoney } from '../types/marketplace';
import { BRAND_FEE_PERCENT, brandFreeUntil, useBrandSince } from '../lib/brand';
import { t } from '../i18n';

const LETTER_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const NUMBER_SIZES = ['0', '2', '4', '6', '8', '10', '12', '14'];
const SHOE_SIZES = ['5', '6', '7', '8', '9', '10', '11'];
const ONE_SIZE = 'One size';

function presetsFor(category: string): string[] {
  if (/shoe|boot|sneaker|heel|sandal/i.test(category)) return SHOE_SIZES;
  if (/pant|jean|skirt|short/i.test(category)) return [...LETTER_SIZES, ...NUMBER_SIZES];
  if (/bag|jewel|accessor|hat|belt|scar/i.test(category)) return [ONE_SIZE];
  return LETTER_SIZES;
}

const imageOf = (item: ClothingItem) => item.image_url ?? item.image;

// Brands: choose a piece from the collection, then list it new in every size, with stock.
export default function BrandListScreen({ navigation }: { navigation: any }) {
  const { items } = useCloset();
  const { myProfile } = useSocial();
  const { myListings, createBrandListing, sellerStatus, sellerCurrency, shipFrom } = useMarketplace();
  const brandSince = useBrandSince();
  const [piece, setPiece] = useState<ClothingItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [packageSize, setPackageSize] = useState<PackageSize>('medium');
  const [stock, setStock] = useState<Record<string, number>>({});
  const [customSize, setCustomSize] = useState('');
  const [saving, setSaving] = useState(false);

  // Pieces of the collection that are not on sale yet.
  const listedIds = useMemo(() => new Set(
    myListings
      .filter((l) => ['draft', 'active', 'reserved'].includes(l.status))
      .flatMap((l) => [l.source_item_id, l.closet_item_id])
      .filter(Boolean) as string[],
  ), [myListings]);
  const available = useMemo(() => items.filter((item) => imageOf(item) && !listedIds.has(item.id)), [items, listedIds]);

  const choose = (item: ClothingItem) => {
    setPiece(item);
    setTitle(item.name === item.category ? '' : item.name);
    setDescription(item.notes ?? '');
    setPrice(item.salePrice ? String(item.salePrice) : item.price ? String(item.price) : '');
    setPackageSize(defaultPackageSize(item.category));
    setStock(item.size ? { [item.size]: 1 } : {});
  };

  const sizes = piece ? Array.from(new Set([...presetsFor(piece.category), ...Object.keys(stock)])) : [];
  const toggleSize = (size: string) => setStock((current) => {
    const next = { ...current };
    if (next[size]) delete next[size];
    else next[size] = 1;
    return next;
  });
  const changeStock = (size: string, delta: number) => setStock((current) => {
    const value = Math.max(0, Math.min(999, (current[size] ?? 0) + delta));
    const next = { ...current };
    if (value === 0) delete next[size];
    else next[size] = value;
    return next;
  });
  const addCustomSize = () => {
    const size = customSize.trim().toUpperCase();
    if (!size) return;
    setStock((current) => ({ ...current, [size]: current[size] ?? 1 }));
    setCustomSize('');
  };

  const priceValue = Number(price.replace(',', '.'));
  const priceCents = Number.isFinite(priceValue) ? Math.round(priceValue * 100) : 0;
  const freeUntil = brandFreeUntil(brandSince);
  const inFreePeriod = !freeUntil || freeUntil.getTime() > Date.now();
  const youReceive = inFreePeriod ? priceCents : Math.round(priceCents * (100 - BRAND_FEE_PERCENT) / 100);
  const totalUnits = Object.values(stock).reduce((sum, n) => sum + n, 0);

  const publish = async () => {
    if (!piece) return;
    if (!(sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled)) {
      Alert.alert(t('Set up payouts first'), t('On the Sell tab, do Step 1 (ship-from address) and Step 2 (payouts). Then come back to list your pieces.'));
      return;
    }
    if (!shipFrom) {
      Alert.alert(t('Add your ship-from address'), t('ModTok prints it on the prepaid shipping label when this item sells.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Add address'), onPress: () => navigation.navigate('SellerShipping') },
      ]);
      return;
    }
    if (!title.trim()) return Alert.alert(t('Add a name'), t('Give this piece the name shoppers will see.'));
    if (priceCents < 100) return Alert.alert(t('Add a price'), t('Enter a sale price of at least {amount}.', { amount: formatMoney(100, sellerCurrency) }));
    if (totalUnits === 0) return Alert.alert(t('Add sizes'), t('Tap the sizes you have and how many of each.'));

    setSaving(true);
    try {
      await createBrandListing({
        source_item_id: piece.id,
        title: title.trim().slice(0, 120),
        description: description.trim(),
        category: piece.category,
        brand: piece.brand || myProfile?.display_name || undefined,
        image_urls: [imageOf(piece)!],
        price_cents: priceCents,
        package_size: packageSize,
        sizes: Object.entries(stock).map(([size, count]) => ({ size: size === ONE_SIZE ? '' : size, stock: count })),
      });
      Alert.alert(t('Listing is live'), t('{name} is now available in the ModTok marketplace.', { name: title.trim() }), [
        { text: t('List another'), onPress: () => setPiece(null) },
        { text: t('Done'), onPress: () => navigation.goBack() },
      ]);
    } catch (error: any) {
      Alert.alert(t('Could not publish listing'), /stock|size_group|source_item_id/.test(error?.message ?? '')
        ? t('The brand setup for the database has not been run yet.')
        : error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  if (!piece) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScreenHeader title={t('List a piece for sale')} onBack={() => navigation.goBack()} />
        <FlatList
          data={available}
          keyExtractor={(item) => item.id}
          numColumns={3}
          columnWrapperStyle={{ gap: Spacing.sm }}
          contentContainerStyle={styles.grid}
          ListHeaderComponent={<Text style={styles.intro}>{t('Choose a piece from your collection. You can sell it in several sizes.')}</Text>}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="shirt-outline" size={40} color={Colors.mediumGray} />
              <Text style={styles.emptyText}>{t('Everything in your collection is already for sale. Add more pieces first.')}</Text>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.replace('ClientBulkAdd', { own: true, name: '', brandName: myProfile?.display_name ?? '' })}>
                <Text style={styles.secondaryBtnText}>{t('Add to your collection')}</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.tile} onPress={() => choose(item)}>
              <Image source={{ uri: imageOf(item) }} style={styles.tileImage} resizeMode="contain" />
              <Text style={styles.tileText} numberOfLines={1}>{item.name}</Text>
            </TouchableOpacity>
          )}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('List a piece for sale')} onBack={() => setPiece(null)} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.pieceCard}>
            <Image source={{ uri: imageOf(piece) }} style={styles.pieceImage} resizeMode="contain" />
            <View style={{ flex: 1 }}>
              <Text style={styles.pieceCategory}>{t(piece.category)}</Text>
              <Text style={styles.newTag}>{t('New with tags')}</Text>
            </View>
          </View>

          <Text style={styles.label}>{t('NAME')}</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder={t('e.g. Linen wrap dress')} placeholderTextColor={Colors.mediumGray} maxLength={120} />

          <Text style={styles.label}>{t('DESCRIPTION')}</Text>
          <TextInput style={[styles.input, styles.multiline]} multiline value={description} onChangeText={setDescription} placeholder={t('Fabric, fit, care, made in...')} placeholderTextColor={Colors.mediumGray} textAlignVertical="top" maxLength={2000} />

          <Text style={styles.label}>{t('PRICE ({currency})', { currency: sellerCurrency.toUpperCase() })}</Text>
          <View style={styles.priceField}>
            <Text style={styles.priceSymbol}>{sellerCurrency === 'eur' ? '€' : '$'}</Text>
            <TextInput style={styles.priceInput} placeholder="0.00" placeholderTextColor={Colors.mediumGray} keyboardType="decimal-pad" inputAccessoryViewID={KEYBOARD_DONE_ID} value={price} onChangeText={setPrice} />
          </View>

          <Text style={styles.label}>{t('SIZES AND STOCK')}</Text>
          <View style={styles.sizeRow}>
            {sizes.map((size) => (
              <TouchableOpacity key={size} style={[styles.sizeChip, stock[size] ? styles.sizeChipOn : null]} onPress={() => toggleSize(size)}>
                <Text style={[styles.sizeChipText, stock[size] ? styles.sizeChipTextOn : null]}>{size === ONE_SIZE ? t('One size') : size}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.customRow}>
            <TextInput style={[styles.input, { flex: 1 }]} value={customSize} onChangeText={setCustomSize} placeholder={t('Other size (e.g. 38, 2X)')} placeholderTextColor={Colors.mediumGray} autoCapitalize="characters" onSubmitEditing={addCustomSize} returnKeyType="done" />
            <TouchableOpacity style={styles.addBtn} onPress={addCustomSize}><Ionicons name="add" size={20} color={Colors.white} /></TouchableOpacity>
          </View>
          {Object.keys(stock).map((size) => (
            <View key={size} style={styles.stockRow}>
              <Text style={styles.stockSize}>{size === ONE_SIZE ? t('One size') : t('Size {size}', { size })}</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => changeStock(size, -1)} accessibilityLabel={t('One less')}><Ionicons name="remove" size={18} color={Colors.textPrimary} /></TouchableOpacity>
              <Text style={styles.stockCount}>{stock[size]}</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => changeStock(size, 1)} accessibilityLabel={t('One more')}><Ionicons name="add" size={18} color={Colors.textPrimary} /></TouchableOpacity>
            </View>
          ))}

          <Text style={styles.label}>{t('PACKAGE SIZE')}</Text>
          <PackageSizePicker value={packageSize} onChange={setPackageSize} />

          <View style={styles.feeCard}>
            <Ionicons name="pricetag-outline" size={18} color={Colors.primary} />
            <Text style={styles.feeText}>
              {inFreePeriod
                ? (freeUntil
                  ? t('Free for your first 3 months (until {date}). After that, ModTok keeps {percent}% of the item price.', { date: freeUntil.toLocaleDateString(), percent: BRAND_FEE_PERCENT })
                  : t('Free for your first 3 months. After that, ModTok keeps {percent}% of the item price.', { percent: BRAND_FEE_PERCENT }))
                : t('ModTok keeps {percent}% of the item price. The buyer pays shipping and Buyer Protection.', { percent: BRAND_FEE_PERCENT })}
              {priceCents >= 100 ? ` ${t('You receive {amount} per piece.', { amount: formatMoney(youReceive, sellerCurrency) })}` : ''}
            </Text>
          </View>
          <View style={{ height: 24 }} />
        </ScrollView>
        <View style={styles.footer}>
          <TouchableOpacity style={[styles.publishBtn, saving && { opacity: 0.6 }]} onPress={publish} disabled={saving}>
            <Ionicons name="checkmark" size={19} color={Colors.white} />
            <Text style={styles.publishText}>
              {saving ? t('Publishing...') : totalUnits > 0 ? t('List {n} pieces for sale', { n: totalUnits }) : t('List for sale')}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  intro: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginBottom: Spacing.base, lineHeight: 19 },
  grid: { padding: Spacing.base, paddingBottom: 120 },
  tile: { flex: 1 / 3, maxWidth: '31.5%', backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: 6, marginBottom: Spacing.sm, borderWidth: 1, borderColor: Colors.cardBorder },
  tileImage: { width: '100%', aspectRatio: 0.85, backgroundColor: '#FFFDF9', borderRadius: BorderRadius.sm },
  tileText: { fontSize: Typography.fontSize.xs, color: Colors.textPrimary, fontWeight: '600', marginTop: 4, textAlign: 'center' },
  empty: { alignItems: 'center', gap: Spacing.sm, paddingTop: Spacing.xl, paddingHorizontal: Spacing.lg },
  emptyText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, textAlign: 'center', lineHeight: 19 },
  secondaryBtn: { borderWidth: 1.5, borderColor: Colors.primary, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, marginTop: Spacing.sm },
  secondaryBtnText: { color: Colors.primary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  content: { padding: Spacing.base },
  pieceCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.md, borderWidth: 1, borderColor: Colors.cardBorder },
  pieceImage: { width: 74, height: 94, borderRadius: BorderRadius.sm, backgroundColor: '#FFFDF9' },
  pieceCategory: { fontSize: Typography.fontSize.lg, fontWeight: '800', color: Colors.textPrimary },
  newTag: { marginTop: 4, alignSelf: 'flex-start', backgroundColor: Colors.black, color: Colors.white, fontSize: Typography.fontSize.xs, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: BorderRadius.pill, overflow: 'hidden' },
  label: { marginTop: Spacing.lg, marginBottom: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6 },
  input: { minHeight: 48, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  multiline: { minHeight: 96, paddingTop: Spacing.md },
  priceField: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: Spacing.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  priceSymbol: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800', marginRight: Spacing.xs },
  priceInput: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '700', paddingVertical: Spacing.sm },
  sizeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  sizeChip: { minWidth: 46, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  sizeChipOn: { backgroundColor: Colors.black, borderColor: Colors.black },
  sizeChipText: { color: Colors.textPrimary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  sizeChipTextOn: { color: Colors.white },
  customRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, alignItems: 'center' },
  addBtn: { width: 48, height: 48, borderRadius: 24, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  stockRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.sm, paddingLeft: Spacing.md, marginTop: Spacing.sm, borderWidth: 1, borderColor: Colors.cardBorder },
  stockSize: { flex: 1, fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  stepBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: Colors.cardBorder, alignItems: 'center', justifyContent: 'center' },
  stockCount: { minWidth: 32, textAlign: 'center', fontSize: Typography.fontSize.base, fontWeight: '800', color: Colors.textPrimary },
  feeCard: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start', marginTop: Spacing.lg, padding: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: '#F9E5E1' },
  feeText: { flex: 1, fontSize: Typography.fontSize.sm, color: Colors.textPrimary, lineHeight: 19 },
  footer: { paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  publishBtn: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill },
  publishText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
