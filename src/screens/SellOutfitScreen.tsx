import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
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
import { useNavigation, useRoute } from '@react-navigation/native';
import { ClothingItem, useCloset } from '../context/ClosetContext';
import { Outfit, useOutfit } from '../context/OutfitContext';
import { useMarketplace } from '../context/MarketplaceContext';
import SizePicker from '../components/SizePicker';
import PackageSizePicker from '../components/PackageSizePicker';
import {
  CONDITION_LABELS,
  ListingCondition,
  MarketplaceListing,
  PackageSize,
  defaultPackageSize,
  formatMoney,
} from '../types/marketplace';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import { t } from '../i18n';
import { sizeText } from '../lib/sizes';
import AboutPrice from '../components/AboutPrice';
import { CURRENCY_SYMBOLS } from '../lib/currency';

function itemImage(item: ClothingItem) {
  return item.image_url ?? item.image;
}

function toCents(text: string): number {
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) ? Math.round(value * 100) : NaN;
}

type PieceState = {
  item: ClothingItem;
  existing: MarketplaceListing | null; // already listed on its own
  blockedReason: string | null;
  price: string;
  packageSize: PackageSize;
  size: string;
};

export default function SellOutfitScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // Opened from an outfit's page ("Sell Outfit"): skip the picker and go straight to that outfit.
  const startOutfitId: string | undefined = route.params?.outfitId;
  const startHandled = useRef(false);
  const { items, loading: itemsLoading, updateItem } = useCloset();
  const { outfits, loading: outfitsLoading } = useOutfit();
  const { myListings, sellerStatus, shipFrom, createOutfitListing, setListingSize, sellerCurrency } = useMarketplace();
  const money = (cents: number) => formatMoney(cents, sellerCurrency);
  const [outfit, setOutfit] = useState<Outfit | null>(null);
  const [pieces, setPieces] = useState<PieceState[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState<ListingCondition>('good');
  const [packageSize, setPackageSize] = useState<PackageSize>('large');
  const [allowSeparate, setAllowSeparate] = useState(false);
  const [sizingId, setSizingId] = useState<string | null>(null); // the piece whose sizes are open
  const [saving, setSaving] = useState(false);

  const sellerReady = sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled;
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  const openOutfitListings = useMemo(
    () => myListings.filter((listing) => listing.listing_kind === 'outfit' && ['draft', 'active', 'reserved'].includes(listing.status)),
    [myListings],
  );
  const listedOutfitIds = useMemo(() => new Set(openOutfitListings.map((listing) => listing.outfit_id)), [openOutfitListings]);

  const sellableOutfits = useMemo(
    () => outfits.filter((candidate) => candidate.item_ids.filter((id) => itemsById.has(id)).length >= 2),
    [itemsById, outfits],
  );

  const chooseOutfit = (chosen: Outfit, fromOutfitPage = false) => {
    if (listedOutfitIds.has(chosen.id)) {
      Alert.alert(
        t('Already for sale'),
        t('This outfit is already listed. You can find it on the Sell page.'),
        fromOutfitPage ? [{ text: t('OK'), onPress: () => navigation.goBack() }] : undefined,
      );
      return;
    }
    const piecesInOtherOutfits = new Set(
      openOutfitListings.flatMap((listing) => (listing.pieces ?? []).map((piece) => piece.closet_item_id)),
    );
    const next: PieceState[] = chosen.item_ids
      .map((id) => itemsById.get(id))
      .filter((item): item is ClothingItem => Boolean(item))
      .map((item) => {
        const existing = myListings.find(
          (listing) => listing.closet_item_id === item.id && ['draft', 'active', 'reserved'].includes(listing.status),
        ) ?? null;
        let blockedReason: string | null = null;
        if (!itemImage(item) || !item.image_url) blockedReason = t('Needs a saved photo');
        else if (piecesInOtherOutfits.has(item.id)) blockedReason = t('In another outfit listing');
        else if (existing?.status === 'reserved') blockedReason = t('In a checkout right now');
        return {
          item,
          existing,
          blockedReason,
          price: existing ? (existing.price_cents / 100).toFixed(2) : item.salePrice ? String(item.salePrice) : '',
          packageSize: existing?.package_size ?? defaultPackageSize(item.category),
          size: item.size || existing?.size || '',
        };
      });
    setOutfit(chosen);
    setPieces(next);
    setSizingId(next.find((piece) => !piece.size)?.item.id ?? null);
    setTitle(chosen.name);
    setDescription('');
    setAllowSeparate(next.some((piece) => piece.existing));
    const separateTotal = next.reduce((sum, piece) => sum + (piece.existing?.price_cents ?? 0), 0);
    setPrice(separateTotal > 0 ? (Math.round(separateTotal * 0.85) / 100).toFixed(2) : '');
  };

  const updatePiece = (itemId: string, changes: Partial<PieceState>) => {
    setPieces((current) => current.map((piece) => (piece.item.id === itemId ? { ...piece, ...changes } : piece)));
  };

  const separateTotalCents = pieces.reduce((sum, piece) => {
    const cents = piece.existing ? piece.existing.price_cents : toCents(piece.price);
    return sum + (Number.isFinite(cents) ? cents : 0);
  }, 0);

  const publish = async () => {
    if (!outfit) return;
    if (!sellerReady) {
      Alert.alert(t('Complete seller setup'), t('Connect your Stripe payout account on the Sell page first.'));
      return;
    }
    if (!shipFrom) {
      Alert.alert(t('Add your ship-from address'), t('ModTok prints it on the prepaid shipping label.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Add address'), onPress: () => navigation.navigate('SellerShipping') },
      ]);
      return;
    }
    const blocked = pieces.find((piece) => piece.blockedReason);
    if (blocked) {
      Alert.alert(t('One piece cannot be sold yet'), `${blocked.item.name}: ${blocked.blockedReason}.`);
      return;
    }
    if (pieces.length < 2) {
      Alert.alert(t('Add more pieces'), t('An outfit needs at least 2 pieces from your wardrobe.'));
      return;
    }
    const noSize = pieces.find((piece) => !piece.size);
    if (noSize) {
      setSizingId(noSize.item.id);
      Alert.alert(t('Add a size'), t('Choose a size for {name}. If it has no size, tap One size.', { name: noSize.item.name }));
      return;
    }
    const outfitCents = toCents(price);
    if (!Number.isFinite(outfitCents) || outfitCents < 100) {
      Alert.alert(t('Add a price'), t('Enter an outfit price of at least {amount}.', { amount: money(100) }));
      return;
    }
    if (!allowSeparate) {
      const listedAlone = pieces.find((piece) => piece.existing);
      if (listedAlone) {
        Alert.alert(
          t('A piece is already listed on its own'),
          t('{name} is for sale by itself. Turn on "Pieces can also sell separately", or unlist it first.', { name: listedAlone.item.name }),
        );
        return;
      }
    } else {
      const missing = pieces.find((piece) => !piece.existing && !(toCents(piece.price) >= 100));
      if (missing) {
        Alert.alert(t('Add a price for each piece'), t('Enter a price of at least {amount} for {name}.', { amount: money(100), name: missing.item.name }));
        return;
      }
    }

    setSaving(true);
    try {
      // The outfit listing copies each size from the closet, so save the sizes there first.
      for (const piece of pieces) {
        if (piece.size !== (piece.item.size ?? '') && !(await updateItem(piece.item.id, { size: piece.size }))) {
          throw new Error(t('The size of {name} could not be saved. Please try again.', { name: piece.item.name }));
        }
        if (piece.existing && piece.size !== (piece.existing.size ?? '')) await setListingSize(piece.existing.id, piece.size);
      }
      await createOutfitListing({
        outfit_id: outfit.id,
        title: title.trim() || outfit.name,
        description: description.trim(),
        condition,
        package_size: packageSize,
        price_cents: outfitCents,
        allow_separate_sale: allowSeparate,
        pieces: pieces.map((piece) => ({
          closet_item_id: piece.item.id,
          ...(allowSeparate && !piece.existing
            ? { price_cents: toCents(piece.price), package_size: piece.packageSize, condition }
            : {}),
        })),
      });
      Alert.alert(
        t('Outfit is live'),
        allowSeparate
          ? t('Buyers can get the whole look, or pick single pieces. When one sells, the other comes off the marketplace automatically.')
          : t('Buyers can get the whole look in one order.'),
        [{ text: t('Done'), onPress: () => navigation.goBack() }],
      );
    } catch (error: any) {
      Alert.alert(t('Could not publish outfit'), error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!startOutfitId || startHandled.current || itemsLoading || outfitsLoading) return;
    startHandled.current = true;
    const start = outfits.find((candidate) => candidate.id === startOutfitId);
    if (!start) return; // fall back to the normal outfit picker
    const ownedPieces = start.item_ids.filter((id) => itemsById.has(id)).length;
    if (ownedPieces < 2) {
      Alert.alert(
        t('Add more pieces'),
        t('An outfit needs at least 2 pieces from your wardrobe.'),
        [{ text: t('OK'), onPress: () => navigation.goBack() }],
      );
      return;
    }
    chooseOutfit(start, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOutfitId, itemsLoading, outfitsLoading, outfits, itemsById]);

  const goBack = () => {
    if (outfit && !startOutfitId) {
      setOutfit(null);
      return;
    }
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={goBack} disabled={saving}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{outfit ? t('Sell this outfit') : t('Choose an outfit')}</Text>
        <View style={styles.backButton} />
      </View>

      {!outfit && (
        <FlatList
          data={sellableOutfits}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.intro}>
              <Text style={styles.introTitle}>{t('Sell a whole look')}</Text>
              <Text style={styles.introText}>{t('Pick one of your saved outfits. You decide whether the pieces can also be bought on their own.')}</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="albums-outline" size={46} color={Colors.mediumGray} />
              <Text style={styles.emptyTitle}>{t('No outfits to sell yet')}</Text>
              <Text style={styles.emptyText}>{t('Save an outfit with at least 2 wardrobe pieces in the Style tab, then come back.')}</Text>
            </View>
          }
          renderItem={({ item: candidate }) => {
            const outfitItems = candidate.item_ids.map((id) => itemsById.get(id)).filter(Boolean) as ClothingItem[];
            const listed = listedOutfitIds.has(candidate.id);
            return (
              <TouchableOpacity style={[styles.outfitRow, listed && styles.outfitRowListed]} onPress={() => chooseOutfit(candidate)} activeOpacity={0.82}>
                <View style={styles.thumbStrip}>
                  {(candidate.look_image_url ? [candidate.look_image_url] : outfitItems.slice(0, 3).map(itemImage))
                    .filter(Boolean)
                    .map((uri, index) => (
                      <Image key={`${uri}-${index}`} source={{ uri: uri! }} style={styles.thumb} resizeMode="contain" />
                    ))}
                </View>
                <View style={styles.outfitCopy}>
                  <Text style={styles.outfitName} numberOfLines={1}>{candidate.name}</Text>
                  <Text style={styles.outfitMeta}>{listed ? t('Already for sale') : t('{count} pieces', { count: outfitItems.length })}</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
              </TouchableOpacity>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.sm }} />}
          ListFooterComponent={<View style={{ height: 110 }} />}
        />
      )}

      {outfit && (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
            <Text style={styles.fieldLabel}>{t('TITLE')}</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder={t('Outfit name')} placeholderTextColor={Colors.mediumGray} maxLength={120} />

            <Text style={styles.fieldLabel}>{t('PIECES ({count})', { count: pieces.length })}</Text>
            <View style={styles.pieceCard}>
              {pieces.map((piece, index) => (
                <View key={piece.item.id} style={index > 0 && styles.pieceDivider}>
                <View style={styles.pieceRow}>
                  <Image source={{ uri: itemImage(piece.item) }} style={styles.pieceImage} resizeMode="contain" />
                  <View style={styles.pieceCopy}>
                    <Text style={styles.pieceName} numberOfLines={1}>{piece.item.name}</Text>
                    <Text style={styles.pieceMeta} numberOfLines={1}>{t(piece.item.category)}</Text>
                    <TouchableOpacity
                      style={[styles.sizeButton, !piece.size && styles.sizeButtonEmpty]}
                      onPress={() => setSizingId((open) => (open === piece.item.id ? null : piece.item.id))}
                    >
                      <Text style={[styles.sizeButtonText, !piece.size && styles.sizeButtonTextEmpty]}>{sizeText(piece.size) ?? t('Add size')}</Text>
                      <Ionicons name={sizingId === piece.item.id ? 'chevron-up' : 'chevron-down'} size={13} color={piece.size ? Colors.textPrimary : Colors.primary} />
                    </TouchableOpacity>
                    {piece.blockedReason ? (
                      <Text style={styles.pieceBlocked}>{piece.blockedReason}</Text>
                    ) : piece.existing ? (
                      <Text style={styles.pieceListed}>{t('Listed on its own')} · {formatMoney(piece.existing.price_cents, piece.existing.currency)}</Text>
                    ) : null}
                  </View>
                  {allowSeparate && !piece.existing && !piece.blockedReason && (
                    <View style={styles.piecePrice}>
                      <Text style={styles.piecePriceSymbol}>{sellerCurrency === 'eur' ? '€' : '$'}</Text>
                      <TextInput
                        style={styles.piecePriceInput}
                        value={piece.price}
                        onChangeText={(value) => updatePiece(piece.item.id, { price: value })}
                        placeholder="0.00"
                        placeholderTextColor={Colors.mediumGray}
                        keyboardType="decimal-pad"
                        inputAccessoryViewID={KEYBOARD_DONE_ID}
                      />
                    </View>
                  )}
                </View>
                {sizingId === piece.item.id && (
                  <View style={styles.sizeBlock}>
                    <SizePicker category={piece.item.category} value={piece.size} onChange={(size) => updatePiece(piece.item.id, { size })} />
                  </View>
                )}
                </View>
              ))}
            </View>

            <View style={styles.toggleCard}>
              <View style={styles.flex}>
                <Text style={styles.toggleTitle}>{t('Pieces can also sell separately')}</Text>
                <Text style={styles.toggleText}>
                  {allowSeparate
                    ? t('Each piece gets its own listing too. Whichever sells first, the other comes off the marketplace.')
                    : t('Buyers can only buy the complete outfit.')}
                </Text>
              </View>
              <Switch value={allowSeparate} onValueChange={setAllowSeparate} trackColor={{ true: Colors.primary, false: Colors.lightGray }} />
            </View>

            <Text style={styles.fieldLabel}>{t('OUTFIT PRICE ({currency})', { currency: sellerCurrency.toUpperCase() })}</Text>
            <View style={styles.priceField}>
              <Text style={styles.priceSymbol}>{CURRENCY_SYMBOLS[sellerCurrency === 'eur' ? 'EUR' : 'USD']}</Text>
              <TextInput style={styles.priceInput} value={price} onChangeText={setPrice} placeholder="0.00" placeholderTextColor={Colors.mediumGray} keyboardType="decimal-pad" inputAccessoryViewID={KEYBOARD_DONE_ID} />
            </View>
            <AboutPrice cents={toCents(price)} currency={sellerCurrency} />
            {allowSeparate && separateTotalCents > 0 && (
              <Text style={styles.hint}>{t('Pieces bought one by one add up to {amount}. A lower outfit price makes the whole look tempting.', { amount: money(separateTotalCents) })}</Text>
            )}

            <Text style={styles.fieldLabel}>{t('CONDITION')}</Text>
            <View style={styles.conditionGrid}>
              {(Object.keys(CONDITION_LABELS) as ListingCondition[]).map((value) => (
                <TouchableOpacity key={value} style={[styles.conditionButton, condition === value && styles.conditionButtonActive]} onPress={() => setCondition(value)}>
                  <Text style={[styles.conditionText, condition === value && styles.conditionTextActive]}>{CONDITION_LABELS[value]}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>{t('DESCRIPTION')}</Text>
            <TextInput
              style={[styles.input, styles.description]}
              multiline
              value={description}
              onChangeText={setDescription}
              placeholder={t('How you styled it, fit, occasions, anything the buyer should know.')}
              placeholderTextColor={Colors.mediumGray}
              textAlignVertical="top"
              maxLength={2000}
            />

            <Text style={styles.fieldLabel}>{t('PACKAGE SIZE FOR THE WHOLE OUTFIT')}</Text>
            <PackageSizePicker value={packageSize} onChange={setPackageSize} />
            {allowSeparate && (
              <Text style={styles.hint}>{t('Single pieces get a size from their category. You can change those later from each listing.')}</Text>
            )}
            <Text style={styles.hint}>{t('The buyer pays shipping and you get a prepaid label when it sells. No seller fees: you keep 100% of your price.')}</Text>
            <View style={{ height: 24 }} />
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelButton} onPress={goBack} disabled={saving}>
              <Text style={styles.cancelText}>{t('Back')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.saveButton, saving && styles.disabled]} onPress={publish} disabled={saving}>
              <Ionicons name="checkmark" size={19} color={Colors.white} />
              <Text style={styles.saveText}>{saving ? t('Publishing...') : t('List outfit')}</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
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
  list: { paddingHorizontal: Spacing.base },
  intro: { paddingTop: Spacing.lg, paddingBottom: Spacing.base },
  introTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.xl, fontWeight: '800', textAlign: 'center' },
  introText: { marginTop: Spacing.xs, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20, textAlign: 'center' },
  empty: { alignItems: 'center', paddingTop: Spacing.xxl, paddingHorizontal: Spacing.xl, gap: Spacing.sm },
  emptyTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  emptyText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20, textAlign: 'center' },
  outfitRow: { minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  outfitRowListed: { opacity: 0.55 },
  thumbStrip: { flexDirection: 'row', gap: 2 },
  thumb: { width: 44, height: 70, borderRadius: BorderRadius.sm, backgroundColor: '#FFFDF9' },
  outfitCopy: { flex: 1, minWidth: 0 },
  outfitName: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  outfitMeta: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  content: { padding: Spacing.base },
  fieldLabel: { marginTop: Spacing.lg, marginBottom: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6 },
  input: { minHeight: 52, paddingHorizontal: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  description: { minHeight: 100, paddingTop: Spacing.md, paddingBottom: Spacing.md },
  pieceCard: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, paddingHorizontal: Spacing.md },
  pieceRow: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm },
  sizeButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder },
  sizeButtonEmpty: { borderColor: Colors.primary },
  sizeButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  sizeButtonTextEmpty: { color: Colors.primary },
  sizeBlock: { paddingBottom: Spacing.md },
  pieceDivider: { borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  pieceImage: { width: 48, height: 60, borderRadius: BorderRadius.sm, backgroundColor: '#FFFDF9' },
  pieceCopy: { flex: 1, minWidth: 0 },
  pieceName: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  pieceMeta: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  pieceListed: { marginTop: 3, color: Colors.green, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  pieceBlocked: { marginTop: 3, color: Colors.primaryDark, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  piecePrice: { width: 92, minHeight: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  piecePriceSymbol: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800', marginRight: 2 },
  piecePriceInput: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700', paddingVertical: 6 },
  toggleCard: { marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: '#F9E5E1' },
  toggleTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  toggleText: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 17 },
  priceField: { flexDirection: 'row', alignItems: 'center', minHeight: 55, paddingHorizontal: Spacing.base, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  priceSymbol: { color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800', marginRight: Spacing.xs },
  priceInput: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '700', paddingVertical: Spacing.sm },
  hint: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  conditionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  conditionButton: { minHeight: 42, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  conditionButtonActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  conditionText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  conditionTextActive: { color: Colors.white },
  footer: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  cancelButton: { flex: 0.85, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder },
  cancelText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  saveButton: { flex: 1.5, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  disabled: { backgroundColor: Colors.mediumGray },
  saveText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
