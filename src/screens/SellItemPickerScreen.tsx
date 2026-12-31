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
import { useNavigation } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import { ClothingItem, useCloset } from '../context/ClosetContext';
import { useMarketplace } from '../context/MarketplaceContext';
import SizePicker from '../components/SizePicker';
import PackageSizePicker from '../components/PackageSizePicker';
import { CONDITION_LABELS, ListingCondition, PackageSize, defaultPackageSize, formatMoney } from '../types/marketplace';
import { t } from '../i18n';
import { sizeText } from '../lib/sizes';
import AboutPrice from '../components/AboutPrice';
import { CURRENCY_SYMBOLS } from '../lib/currency';

type SellCategory = { name: string; icon: keyof typeof Ionicons.glyphMap };

const SELL_CATEGORIES: SellCategory[] = [
  { name: 'Dresses', icon: 'woman-outline' },
  { name: 'Jackets', icon: 'shirt-outline' },
  { name: 'Sweaters', icon: 'layers-outline' },
  { name: 'Tops', icon: 'shirt-outline' },
  { name: 'Pants', icon: 'color-palette-outline' },
  { name: 'Skirts', icon: 'sparkles-outline' },
  { name: 'Shoes', icon: 'footsteps-outline' },
  { name: 'Boots', icon: 'walk-outline' },
  { name: 'Sneakers', icon: 'footsteps-outline' },
  { name: 'Bags', icon: 'bag-handle-outline' },
  { name: 'Jewelry', icon: 'diamond-outline' },
  { name: 'Accessories', icon: 'watch-outline' },
];

function itemImage(item: ClothingItem) {
  return item.image_url ?? item.image;
}

export default function SellItemPickerScreen() {
  const navigation = useNavigation<any>();
  const { items, updateItem } = useCloset();
  const { createListing, myListings, sellerStatus, shipFrom, sellerCurrency } = useMarketplace();
  const minPrice = formatMoney(100, sellerCurrency);
  const [step, setStep] = useState<'category' | 'item' | 'details'>('category');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<ClothingItem | null>(null);
  const [listingPrice, setListingPrice] = useState('');
  const [packageSize, setPackageSize] = useState<PackageSize>('medium');
  const [size, setSize] = useState('');
  const [description, setDescription] = useState('');
  const [condition, setCondition] = useState<ListingCondition>('good');
  const [saving, setSaving] = useState(false);

  const sellerReady = sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled;
  // Hide pieces that are already listed, and pieces of outfits that sell only as a whole.
  const openItemIds = useMemo(() => {
    const ids = new Set<string | null>();
    for (const listing of myListings) {
      if (!['draft', 'active', 'reserved'].includes(listing.status)) continue;
      if (listing.closet_item_id) ids.add(listing.closet_item_id);
      if (listing.listing_kind === 'outfit') {
        for (const piece of listing.pieces ?? []) {
          if (!piece.piece_listing_id && piece.closet_item_id) ids.add(piece.closet_item_id);
        }
      }
    }
    return ids;
  }, [myListings]);
  const categoryItems = useMemo(
    () => selectedCategory ? items.filter((item) => item.category === selectedCategory && !openItemIds.has(item.id)) : [],
    [items, openItemIds, selectedCategory],
  );

  const chooseCategory = (category: string) => {
    setSelectedCategory(category);
    setStep('item');
  };

  const chooseItem = (item: ClothingItem) => {
    setSelectedItem(item);
    setListingPrice(item.salePrice ? String(item.salePrice) : '');
    setDescription(item.notes ?? '');
    setSize(item.size ?? '');
    setPackageSize(defaultPackageSize(item.category));
    setStep('details');
  };

  const saveListing = async () => {
    if (!selectedItem) return;
    const price = Number(listingPrice.replace(',', '.'));
    const imageUrl = itemImage(selectedItem);
    if (!sellerReady) {
      Alert.alert(t('Complete seller setup'), t('Connect your Stripe payout account on the Sell page before publishing an item.'));
      return;
    }
    if (!imageUrl) {
      Alert.alert(t('Add a photo'), t('This wardrobe item needs a photo before it can be listed.'));
      return;
    }
    if (!size) {
      Alert.alert(t('Add a size'), t('Buyers need to know the size. If it has no size, tap One size.'));
      return;
    }
    if (!Number.isFinite(price) || price < 1) {
      Alert.alert(t('Add a price'), t('Enter a sale price of at least {amount}.', { amount: minPrice }));
      return;
    }
    if (!shipFrom) {
      Alert.alert(t('Add your ship-from address'), t('ModTok prints it on the prepaid shipping label when this item sells.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Add address'), onPress: () => navigation.navigate('SellerShipping') },
      ]);
      return;
    }

    setSaving(true);
    try {
      await createListing({
        closet_item_id: selectedItem.id,
        title: selectedItem.name,
        description: description.trim(),
        category: selectedItem.category,
        brand: selectedItem.brand,
        size,
        condition,
        image_urls: [imageUrl],
        price_cents: Math.round(price * 100),
        package_size: packageSize,
      });
      // Remember the size in the closet too.
      if (size !== (selectedItem.size ?? '')) await updateItem(selectedItem.id, { size });
      Alert.alert(t('Listing is live'), t('{name} is now available in the ModTok marketplace.', { name: selectedItem.name }), [
        { text: t('Done'), onPress: () => navigation.goBack() },
      ]);
    } catch (error: any) {
      Alert.alert(t('Could not publish listing'), error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const goBack = () => {
    if (step === 'details') return setStep('item');
    if (step === 'item') return setStep('category');
    navigation.goBack();
  };

  const title = step === 'category' ? t('Choose a category') : step === 'item' ? (selectedCategory ? t('Choose: {category}', { category: t(selectedCategory) }) : t('Choose a piece')) : t('Create listing');

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={goBack}><Ionicons name="chevron-back" size={25} color={Colors.textPrimary} /></TouchableOpacity>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.headerSpacer} />
      </View>

      {step === 'category' && (
        <FlatList
          data={SELL_CATEGORIES}
          keyExtractor={(item) => item.name}
          numColumns={2}
          contentContainerStyle={styles.categoryList}
          columnWrapperStyle={styles.categoryRow}
          ListHeaderComponent={
            <View style={styles.introBlock}>
              <Text style={styles.introTitle}>{t('What would you like to sell?')}</Text>
              <Text style={styles.introText}>{t('Choose a category, then select the exact piece from your wardrobe.')}</Text>
            </View>
          }
          renderItem={({ item: category }) => {
            const count = items.filter((closetItem) => closetItem.category === category.name && !openItemIds.has(closetItem.id)).length;
            return (
              <TouchableOpacity style={styles.categoryCard} onPress={() => chooseCategory(category.name)} activeOpacity={0.82}>
                <View style={styles.categoryIconCircle}><Ionicons name={category.icon} size={25} color={Colors.primary} /></View>
                <Text style={styles.categoryName}>{t(category.name)}</Text>
                <Text style={styles.categoryCount}>{count === 1 ? t('1 available piece') : t('{count} available pieces', { count: count })}</Text>
                <Ionicons name="chevron-forward" size={17} color={Colors.textSecondary} style={styles.categoryArrow} />
              </TouchableOpacity>
            );
          }}
          ListFooterComponent={<View style={{ height: 116 }} />}
          showsVerticalScrollIndicator={false}
        />
      )}

      {step === 'item' && (
        <FlatList
          data={categoryItems}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.itemList}
          ListHeaderComponent={<View style={styles.introBlock}><Text style={styles.introTitle}>{t('Your {category}', { category: t(selectedCategory ?? '') })}</Text><Text style={styles.introText}>{t('Already-listed pieces are hidden here.')}</Text></View>}
          ListEmptyComponent={<View style={styles.emptyState}><Ionicons name="shirt-outline" size={48} color={Colors.mediumGray} /><Text style={styles.emptyTitle}>{t('No available {category}', { category: t(selectedCategory ?? '') })}</Text><Text style={styles.emptyText}>{t('Choose another category or add a piece to your wardrobe first.')}</Text><TouchableOpacity style={styles.chooseAnotherButton} onPress={() => setStep('category')}><Text style={styles.chooseAnotherText}>{t('Choose another category')}</Text></TouchableOpacity></View>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.itemRow} onPress={() => chooseItem(item)} activeOpacity={0.82}>
              <Image source={{ uri: itemImage(item) }} style={styles.itemImage} resizeMode="contain" />
              <View style={styles.itemCopy}><Text style={styles.itemName} numberOfLines={1}>{item.name}</Text><Text style={styles.itemMeta} numberOfLines={1}>{[t(item.category), item.color, sizeText(item.size)].filter(Boolean).join(' · ')}</Text>{item.brand ? <Text style={styles.itemBrand} numberOfLines={1}>{item.brand}</Text> : null}</View>
              <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
          ListFooterComponent={<View style={{ height: 116 }} />}
          showsVerticalScrollIndicator={false}
        />
      )}

      {step === 'details' && selectedItem && (
        <KeyboardAvoidingView style={styles.detailsKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.detailsContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
            <View style={styles.selectedItemCard}>
              <Image source={{ uri: itemImage(selectedItem) }} style={styles.selectedImage} resizeMode="contain" />
              <View style={styles.selectedItemCopy}><Text style={styles.selectedItemName}>{selectedItem.name}</Text><Text style={styles.selectedItemMeta}>{selectedItem.category}{selectedItem.color ? ` · ${selectedItem.color}` : ''}</Text></View>
            </View>

            <Text style={styles.fieldLabel}>{t('SIZE')}</Text>
            <SizePicker key={selectedItem.id} category={selectedItem.category} value={size} onChange={setSize} />

            <Text style={styles.fieldLabel}>{t('CONDITION')}</Text>
            <View style={styles.conditionGrid}>
              {(Object.keys(CONDITION_LABELS) as ListingCondition[]).map((value) => (
                <TouchableOpacity key={value} style={[styles.conditionButton, condition === value && styles.conditionButtonActive]} onPress={() => setCondition(value)}>
                  <Text style={[styles.conditionText, condition === value && styles.conditionTextActive]}>{CONDITION_LABELS[value]}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>{t('DESCRIPTION')}</Text>
            <TextInput style={[styles.input, styles.descriptionInput]} multiline value={description} onChangeText={setDescription} placeholder={t('Describe condition, fit, materials, or anything the buyer should know.')} placeholderTextColor={Colors.mediumGray} textAlignVertical="top" maxLength={2000} />

            <Text style={styles.fieldLabel}>{t('SALE PRICE ({currency})', { currency: sellerCurrency.toUpperCase() })}</Text>
            <View style={styles.priceField}><Text style={styles.priceSymbol}>{CURRENCY_SYMBOLS[sellerCurrency === 'eur' ? 'EUR' : 'USD']}</Text><TextInput style={styles.priceInput} placeholder="0.00" placeholderTextColor={Colors.mediumGray} keyboardType="decimal-pad" inputAccessoryViewID={KEYBOARD_DONE_ID} value={listingPrice} onChangeText={setListingPrice} returnKeyType="done" /></View>
            <AboutPrice cents={Math.round(Number(listingPrice.replace(',', '.')) * 100)} currency={sellerCurrency} />

            <Text style={styles.fieldLabel}>{t('PACKAGE SIZE')}</Text>
            <PackageSizePicker value={packageSize} onChange={setPackageSize} />
            <Text style={styles.priceHint}>
              {t('The buyer pays shipping. When it sells, ModTok sends you a prepaid label: print it, pack the item, and drop it off.')}
            </Text>
            <Text style={styles.priceHint}>
              {t('No seller fees: you keep 100% of your price.')}
              {Number(listingPrice.replace(',', '.')) >= 1
                ? ` ${t('You receive {amount}.', { amount: formatMoney(Math.round(Number(listingPrice.replace(',', '.')) * 100), sellerCurrency) })}`
                : ''}
            </Text>
            <View style={{ height: 20 }} />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelButton} onPress={goBack} disabled={saving}><Text style={styles.cancelButtonText}>{t('Cancel')}</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.saveButton, saving && styles.saveButtonDisabled]} onPress={saveListing} disabled={saving}><Ionicons name="checkmark" size={19} color={Colors.white} /><Text style={styles.saveButtonText}>{saving ? t('Publishing...') : t('List for sale')}</Text></TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  headerSpacer: { width: 42 },
  introBlock: { paddingHorizontal: Spacing.base, paddingTop: Spacing.lg, paddingBottom: Spacing.base },
  introTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.xl, fontWeight: '800', textAlign: 'center' },
  introText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, textAlign: 'center', marginTop: Spacing.xs, lineHeight: 20 },
  categoryList: { paddingHorizontal: Spacing.base },
  categoryRow: { gap: Spacing.sm },
  categoryCard: { flex: 1, minHeight: 132, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, padding: Spacing.base, marginBottom: Spacing.sm },
  categoryIconCircle: { width: 45, height: 45, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9E5E1' },
  categoryName: { marginTop: Spacing.sm, color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  categoryCount: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '500' },
  categoryArrow: { position: 'absolute', right: Spacing.base, bottom: Spacing.base },
  itemList: { paddingHorizontal: Spacing.base },
  itemRow: { minHeight: 86, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  itemImage: { width: 62, height: 70, borderRadius: BorderRadius.sm, backgroundColor: '#FFFDF9' },
  itemCopy: { flex: 1 },
  itemName: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  itemMeta: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  itemBrand: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  emptyState: { alignItems: 'center', paddingHorizontal: Spacing.xl, paddingTop: Spacing.xxxl, gap: Spacing.sm },
  emptyTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  emptyText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, textAlign: 'center', lineHeight: 20 },
  chooseAnotherButton: { marginTop: Spacing.sm, paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill, borderColor: Colors.primary, borderWidth: 1.5 },
  chooseAnotherText: { color: Colors.primary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  detailsKeyboard: { flex: 1 },
  detailsContent: { padding: Spacing.base, paddingBottom: Spacing.lg },
  selectedItemCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  selectedImage: { width: 74, height: 94, borderRadius: BorderRadius.sm, backgroundColor: '#FFFDF9' },
  selectedItemCopy: { flex: 1 },
  selectedItemName: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  selectedItemMeta: { marginTop: 4, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  fieldLabel: { marginTop: Spacing.lg, marginBottom: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6 },
  conditionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  conditionButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  conditionButtonActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  conditionText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  conditionTextActive: { color: Colors.white },
  input: { minHeight: 52, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  descriptionInput: { minHeight: 110, paddingTop: Spacing.md, paddingBottom: Spacing.md },
  priceField: { flexDirection: 'row', alignItems: 'center', minHeight: 55, paddingHorizontal: Spacing.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  priceSymbol: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800', marginRight: Spacing.xs },
  priceInput: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '700', paddingVertical: Spacing.sm },
  priceHint: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  footer: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  cancelButton: { flex: 0.85, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder },
  cancelButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  saveButton: { flex: 1.5, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill },
  saveButtonDisabled: { backgroundColor: Colors.mediumGray },
  saveButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
