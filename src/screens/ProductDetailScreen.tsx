import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigationBarInset } from '../hooks/useNavigationBarInset';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { LISTING_SELECT, useMarketplace } from '../context/MarketplaceContext';
import { supabase } from '../lib/supabase';
import { BUYER_PROTECTION_INFO, CONDITION_LABELS, MarketplaceListing, PACKAGE_SIZE_LABELS, RETURN_DAYS, SellerPublicInfo, buyerProtectionCents, formatMoney, regionOfCurrency } from '../types/marketplace';
import { originalOfFilledPhoto } from '../lib/cleanPhoto';
import { t } from '../i18n';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import TryOnSheet from '../components/TryOnSheet';
import { tryOnCategory } from '../lib/tryOn';
import { sizeText } from '../lib/sizes';
import { sortSizes } from '../lib/brand';
import AboutPrice from '../components/AboutPrice';
import { useCurrency } from '../lib/currency';

export default function ProductDetailScreen() {
  const navigationBarInset = useNavigationBarInset();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const listingId = route.params?.listingId as string;
  const {
    listings,
    myListings,
    reportListing,
    blockSeller,
    bundle,
    addToBundle,
    startBundleWith,
    getSellerInfo,
    shopRegion,
  } = useMarketplace();
  const [sellerInfo, setSellerInfo] = useState<SellerPublicInfo | null>(null);
  const [listing, setListing] = useState<MarketplaceListing | null>(
    [...listings, ...myListings].find((item) => item.id === listingId) ?? null,
  );
  const [loading, setLoading] = useState(!listing);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [parentOutfit, setParentOutfit] = useState<MarketplaceListing | null>(null);
  const [showTryOn, setShowTryOn] = useState(false);
  // Brands: the other sizes of this piece that are for sale.
  const [sizeOptions, setSizeOptions] = useState<MarketplaceListing[]>([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setViewerId(data.user?.id ?? null));
    if (listing) return;
    supabase
      .from('marketplace_listings')
      .select(LISTING_SELECT)
      .eq('id', listingId)
      .single()
      .then(({ data, error }) => {
        if (error) console.error('Product detail load failed:', error);
        const row = (data as unknown as MarketplaceListing) ?? null;
        if (row?.pieces) row.pieces = row.pieces.slice().sort((a, b) => a.position - b.position);
        setListing(row);
        setLoading(false);
      });
  }, [listing, listingId]);

  // If this piece is also part of an outfit for sale, offer the whole look.
  useEffect(() => {
    if (!listing || listing.listing_kind === 'outfit') return;
    supabase
      .from('marketplace_outfit_pieces')
      .select('outfit_listing_id')
      .eq('piece_listing_id', listing.id)
      .then(({ data }) => {
        const outfitIds = new Set((data ?? []).map((row: any) => row.outfit_listing_id));
        setParentOutfit(listings.find((item) => outfitIds.has(item.id) && item.status === 'active') ?? null);
      });
  }, [listing, listings]);

  // Reload when coming back to this screen (for example after buying it), so a sold item
  // never still shows "Buy".
  useFocusEffect(useCallback(() => {
    supabase
      .from('marketplace_listings')
      .select(LISTING_SELECT)
      .eq('id', listingId)
      .single()
      .then(({ data }) => {
        const row = (data as unknown as MarketplaceListing) ?? null;
        if (!row) return;
        if (row.pieces) row.pieces = row.pieces.slice().sort((a, b) => a.position - b.position);
        setListing(row);
      });
  }, [listingId]));

  const sizeGroup = listing?.size_group ?? null;
  useEffect(() => {
    if (!sizeGroup) {
      setSizeOptions([]);
      return;
    }
    supabase
      .from('marketplace_listings')
      .select(LISTING_SELECT)
      .eq('size_group', sizeGroup)
      .eq('status', 'active')
      .then(({ data }) => {
        const rows = sortSizes((data ?? []) as unknown as MarketplaceListing[]);
        setSizeOptions(rows);
        // This size sold out or went into someone's checkout: show the same size if it is
        // still for sale under another listing.
        if (listing && listing.status !== 'active') {
          const same = rows.find((row) => (row.size ?? '') === (listing.size ?? ''));
          if (same) {
            setListing(same);
            navigation.setParams({ listingId: same.id });
          }
        }
      });
  }, [sizeGroup, listing?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseSize = (option: MarketplaceListing) => {
    setListing(option);
    navigation.setParams({ listingId: option.id });
  };

  useEffect(() => {
    if (!listing?.seller_id) return;
    getSellerInfo(listing.seller_id).then(setSellerInfo).catch(() => setSellerInfo(null));
  }, [getSellerInfo, listing?.seller_id]);

  const money = (cents: number) => formatMoney(cents, listing?.currency ?? 'usd');
  const { about, show } = useCurrency();
  const inFrance = regionOfCurrency(listing?.currency) === 'FR';
  const otherMarket = Boolean(listing) && regionOfCurrency(listing?.currency) !== shopRegion;
  const protection = listing ? buyerProtectionCents(listing.price_cents) : 0;
  const total = useMemo(
    () => listing ? listing.price_cents + listing.shipping_price_cents + buyerProtectionCents(listing.price_cents) : 0,
    [listing],
  );

  const report = () => {
    if (!listing) return;
    Alert.alert(t('Report this listing'), t('Why are you reporting it?'), [
      { text: t('Counterfeit'), onPress: () => submitReport('counterfeit') },
      { text: t('Fraud or scam'), onPress: () => submitReport('fraud') },
      { text: t('Inappropriate'), onPress: () => submitReport('inappropriate') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const submitReport = async (reason: string) => {
    try {
      await reportListing(listingId, reason);
      Alert.alert(t('Report received'), t('Thank you. ModTok will review this listing.'));
    } catch (error: any) {
      Alert.alert(t('Could not report'), error?.message ?? t('Please try again.'));
    }
  };

  const block = () => {
    if (!listing?.seller_id) return;
    Alert.alert(t('Block this seller?'), t('Their listings will no longer appear for you.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Block'),
        style: 'destructive',
        onPress: async () => {
          try {
            await blockSeller(listing.seller_id!);
            navigation.goBack();
          } catch (error: any) {
            Alert.alert(t('Could not block seller'), error?.message ?? t('Please try again.'));
          }
        },
      },
    ]);
  };

  if (loading) {
    return <SafeAreaView style={styles.center}><ActivityIndicator color={Colors.primary} /></SafeAreaView>;
  }

  if (!listing) {
    return (
      <SafeAreaView style={styles.center}>
        <Ionicons name="bag-remove-outline" size={46} color={Colors.mediumGray} />
        <Text style={styles.unavailableTitle}>{t('Listing unavailable')}</Text>
        <TouchableOpacity style={styles.secondaryButton} onPress={() => navigation.goBack()}><Text style={styles.secondaryButtonText}>{t('Go back')}</Text></TouchableOpacity>
      </SafeAreaView>
    );
  }

  const isOwner = viewerId === listing.seller_id;
  const isOutfit = listing.listing_kind === 'outfit';
  const inBundle = Boolean(bundle?.listingIds.includes(listing.id));

  const onAddToBundle = () => {
    const result = addToBundle(listing);
    if (result === 'other_seller') {
      Alert.alert(
        t('Start a new bundle?'),
        t('A bundle holds items from one seller, so they ship together in one package. Your current bundle will be cleared.'),
        [
          { text: t('Cancel'), style: 'cancel' },
          { text: t('Start new bundle'), onPress: () => startBundleWith(listing) },
        ],
      );
      return;
    }
    Alert.alert(
      result === 'already' ? t('Already in your bundle') : t('Added to your bundle'),
      t('Add more from this seller and pay one shipping for everything.'),
      [
        { text: t('Keep shopping'), onPress: () => navigation.navigate('Marketplace', { sellerId: listing.seller_id }) },
        { text: t('Review bundle'), onPress: () => navigation.navigate('Checkout', { listingIds: (bundle?.listingIds.includes(listing.id) ? bundle.listingIds : [...(bundle?.listingIds ?? []), listing.id]) }) },
      ],
    );
  };
  const sellerName = listing.seller?.display_name || listing.seller?.username || t('ModTok seller');
  const available = listing.status === 'active';
  // AI try-on works on single pieces (tops, bottoms, dresses), not whole outfits or accessories.
  const tryOnKind = !isOutfit && listing.image_urls?.[0] ? tryOnCategory(listing.category) : null;
  // Pieces shown filled out by AI: buyers always see the seller's real photos too.
  const realPhotos = (listing.image_urls ?? []).map(originalOfFilledPhoto).filter((url): url is string => !!url);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconButton} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Item details')}</Text>
        {!isOwner ? (
          <TouchableOpacity style={styles.iconButton} onPress={() => Alert.alert(t('Listing options'), undefined, [
            { text: t('Report listing'), onPress: report },
            { text: t('Block seller'), style: 'destructive', onPress: block },
            { text: t('Cancel'), style: 'cancel' },
          ])}>
            <Ionicons name="ellipsis-horizontal" size={23} color={Colors.textPrimary} />
          </TouchableOpacity>
        ) : <View style={styles.iconButton} />}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.imageFrame}>
          {listing.image_urls?.[0] ? (
            <Image source={{ uri: listing.image_urls[0] }} style={styles.image} resizeMode="contain" />
          ) : (
            <Ionicons name="shirt-outline" size={58} color={Colors.mediumGray} />
          )}
        </View>

        {realPhotos.length > 0 && (
          <View style={styles.realPhotos}>
            <Text style={styles.realPhotosText}>{t('AI filled out the main photo to show the shape. This is the seller\'s real photo:')}</Text>
            {realPhotos.map((url) => (
              <Image key={url} source={{ uri: url }} style={styles.realPhoto} resizeMode="contain" />
            ))}
          </View>
        )}

        <View style={styles.titleRow}>
          <View style={styles.titleCopy}>
            <Text style={styles.title}>{listing.title}</Text>
            <Text style={styles.subtitle}>{listing.brand || t(listing.category)}{listing.size ? ` · ${sizeText(listing.size)}` : ''}</Text>
          </View>
          <View style={styles.priceBlock}>
            <Text style={styles.price}>{show(listing.price_cents, listing.currency)}</Text>
            {!!about(listing.price_cents, listing.currency) && <Text style={styles.exactPrice}>{money(listing.price_cents)}</Text>}
          </View>
        </View>

        <View style={styles.pillRow}>
          <View style={styles.pill}><Text style={styles.pillText}>{CONDITION_LABELS[listing.condition]}</Text></View>
          <View style={styles.pill}><Text style={styles.pillText}>{t(listing.category)}</Text></View>
          {!!listing.size && <View style={styles.pill}><Text style={styles.pillText}>{sizeText(listing.size)}</Text></View>}
          {available && (listing.stock ?? 1) > 1 && (listing.stock ?? 1) <= 5 && (
            <View style={[styles.pill, styles.stockPill]}><Text style={styles.stockPillText}>{t('Only {n} left', { n: listing.stock ?? 1 })}</Text></View>
          )}
        </View>

        {sizeOptions.length > 1 && (
          <View style={styles.sizeBlock}>
            <Text style={styles.sizeLabel}>{t('SIZE')}</Text>
            <View style={styles.sizeRow}>
              {sizeOptions.map((option) => {
                const selected = option.id === listing.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    style={[styles.sizeChip, selected && styles.sizeChipActive]}
                    onPress={() => chooseSize(option)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.sizeChipText, selected && styles.sizeChipTextActive]}>{option.size || t('One size')}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {tryOnKind && (
          <TouchableOpacity style={styles.tryOnButton} onPress={() => setShowTryOn(true)}>
            <Ionicons name="sparkles-outline" size={19} color={Colors.white} />
            <Text style={styles.tryOnButtonText}>{t('Try it on')}</Text>
          </TouchableOpacity>
        )}

        {!!listing.description && <Text style={styles.description}>{listing.description}</Text>}

        {isOutfit && (listing.pieces?.length ?? 0) > 0 && (
          <View style={styles.piecesCard}>
            <Text style={styles.piecesTitle}>{t('In this outfit · {count} pieces', { count: listing.pieces!.length })}</Text>
            <Text style={styles.piecesNote}>
              {listing.allow_separate_sale ? t('Get the whole look here, or tap a piece to buy it on its own.') : t('Sold together as one complete look.')}
            </Text>
            {listing.pieces!.map((piece) => {
              const pieceListing = piece.piece_listing_id ? listings.find((item) => item.id === piece.piece_listing_id) : null;
              return (
                <TouchableOpacity
                  key={`${piece.outfit_listing_id}-${piece.position}`}
                  style={styles.pieceRow}
                  disabled={!pieceListing}
                  onPress={() => pieceListing && navigation.push('ProductDetail', { listingId: pieceListing.id })}
                >
                  <View style={styles.pieceImageFrame}>
                    {piece.image_url ? <Image source={{ uri: piece.image_url }} style={styles.image} resizeMode="contain" /> : <Ionicons name="shirt-outline" size={22} color={Colors.mediumGray} />}
                  </View>
                  <View style={styles.pieceCopy}>
                    <Text style={styles.pieceName} numberOfLines={1}>{piece.title}</Text>
                    <Text style={styles.pieceMeta} numberOfLines={1}>{[piece.brand, piece.category ? t(piece.category) : null, sizeText(piece.size)].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {pieceListing && (
                    <>
                      <Text style={styles.piecePrice}>{show(pieceListing.price_cents, pieceListing.currency)}</Text>
                      <Ionicons name="chevron-forward" size={17} color={Colors.textSecondary} />
                    </>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {parentOutfit && (
          <TouchableOpacity style={styles.parentOutfit} onPress={() => navigation.push('ProductDetail', { listingId: parentOutfit.id })}>
            <Ionicons name="albums-outline" size={22} color={Colors.primary} />
            <View style={styles.pieceCopy}>
              <Text style={styles.pieceName}>{t('Part of the outfit "{title}"', { title: parentOutfit.title })}</Text>
              <Text style={styles.pieceMeta}>{t('Get the whole look for {amount}', { amount: show(parentOutfit.price_cents, parentOutfit.currency) })}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={Colors.textSecondary} />
          </TouchableOpacity>
        )}

        <View style={styles.sellerCard}>
          <View style={styles.avatar}>
            {listing.seller?.avatar_url ? <Image source={{ uri: listing.seller.avatar_url }} style={styles.avatarImage} /> : <Ionicons name="person" size={21} color={Colors.white} />}
          </View>
          <View style={styles.sellerCopy}>
            <Text style={styles.sellerLabel}>{t('SOLD BY')}</Text>
            <Text style={styles.sellerName}>{sellerName}</Text>
            {inFrance && sellerInfo && (
              <Text style={styles.sellerType}>
                {sellerInfo.seller_type === 'professional'
                  ? [t('Professional seller'), sellerInfo.business_name, sellerInfo.business_id ? `SIRET ${sellerInfo.business_id}` : null].filter(Boolean).join(' · ')
                  : t('Private seller')}
              </Text>
            )}
          </View>
          <Ionicons name="shield-checkmark-outline" size={24} color={Colors.green} />
        </View>

        {inFrance && sellerInfo && (
          <View style={styles.rightsCard}>
            <Ionicons name={sellerInfo.seller_type === 'professional' ? 'return-down-back-outline' : 'information-circle-outline'} size={18} color={Colors.textPrimary} />
            <Text style={styles.rightsText}>
              {sellerInfo.seller_type === 'professional'
                ? t('You can return this item within {days} days of delivery for a refund (right of withdrawal). Return shipping is paid by you.', { days: RETURN_DAYS })
                : t('Sold by a private person: EU consumer rights such as the 14-day right of withdrawal do not apply. Buyer Protection still covers items that never arrive or are not as described.')}
            </Text>
          </View>
        )}

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{t('Item')}</Text><Text style={styles.summaryValue}>{money(listing.price_cents)}</Text></View>
          <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{t('Shipping · {size} package', { size: PACKAGE_SIZE_LABELS[listing.package_size ?? 'medium'] })}</Text><Text style={styles.summaryValue}>{money(listing.shipping_price_cents)}</Text></View>
          <TouchableOpacity style={styles.summaryRow} onPress={() => Alert.alert(t('Buyer Protection'), BUYER_PROTECTION_INFO)} accessibilityRole="button" accessibilityLabel={t('About Buyer Protection')}>
            <View style={styles.protectionLabel}>
              <Text style={styles.summaryLabel}>{t('Buyer Protection')}</Text>
              <Ionicons name="information-circle-outline" size={15} color={Colors.textSecondary} />
            </View>
            <Text style={styles.summaryValue}>{money(protection)}</Text>
          </TouchableOpacity>
          <View style={styles.divider} />
          <View style={styles.summaryRow}><Text style={styles.totalLabel}>{t('Total before tax')}</Text><Text style={styles.totalValue}>{money(total)}</Text></View>
          <AboutPrice cents={total} currency={listing.currency} paying />
        </View>

        <View style={styles.protectionCard}>
          <Ionicons name="lock-closed-outline" size={23} color={Colors.primary} />
          <View style={styles.protectionCopy}>
            <Text style={styles.protectionTitle}>{t('Secure ModTok checkout')}</Text>
            <Text style={styles.protectionText}>
              {otherMarket
                ? (inFrance
                  ? t('This seller ships within France only. Pay securely in euros.')
                  : t('This seller ships within Canada and the United States only. Pay securely in USD.'))
                : (inFrance
                  ? t('Pay securely in euros. The seller gets a prepaid, tracked Colissimo label after payment, and you can follow the package in My Purchases.')
                  : t('Pay securely in USD. The seller gets a prepaid, tracked label after payment, and you can follow the package in My Purchases.'))}
            </Text>
          </View>
        </View>
        <View style={{ height: 110 + navigationBarInset }} />
      </ScrollView>

      <View style={[styles.footer, navigationBarInset > 0 && { paddingBottom: Spacing.base + navigationBarInset }]}>
        {!isOwner && available ? (
          <TouchableOpacity style={styles.cancelButton} onPress={onAddToBundle}>
            <Text style={styles.cancelButtonText}>{inBundle ? t('In bundle ✓') : t('Add to bundle')}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
            <Text style={styles.cancelButtonText}>{t('Back')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.buyButton, (!available || isOwner) && styles.disabledButton]}
          disabled={!available || isOwner}
          onPress={() => navigation.navigate('Checkout', { listingIds: [listing.id] })}
        >
          <Text style={styles.buyButtonText}>{isOwner ? t('Your listing') : available ? t('Buy · {amount}', { amount: money(total) }) : t('Unavailable')}</Text>
        </TouchableOpacity>
      </View>

      {tryOnKind && (
        <TryOnSheet
          visible={showTryOn}
          onClose={() => setShowTryOn(false)}
          garmentImage={listing.image_urls[0]}
          category={tryOnKind}
          piece={listing.category}
          title={listing.title}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, padding: Spacing.xl },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  content: { padding: Spacing.base },
  realPhotos: { marginTop: Spacing.md, gap: Spacing.sm },
  realPhotosText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary },
  realPhoto: { width: '100%', height: 300, borderRadius: BorderRadius.md, backgroundColor: Colors.white },
  imageFrame: { width: '100%', aspectRatio: 0.78, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.xl, borderWidth: 1, borderColor: Colors.cardBorder, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  titleRow: { marginTop: Spacing.lg, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  titleCopy: { flex: 1 },
  title: { color: Colors.textPrimary, fontSize: Typography.fontSize.xl, fontWeight: '800', lineHeight: 30 },
  subtitle: { marginTop: 4, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  priceBlock: { alignItems: 'flex-end' },
  exactPrice: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  price: { color: Colors.primaryDark, fontSize: Typography.fontSize.xl, fontWeight: '800' },
  pillRow: { marginTop: Spacing.md, flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  pill: { paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  pillText: { color: Colors.white, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  stockPill: { backgroundColor: Colors.primary },
  stockPillText: { color: Colors.white, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  sizeBlock: { marginTop: Spacing.base },
  sizeLabel: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6, marginBottom: Spacing.sm },
  sizeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  sizeChip: { minWidth: 48, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  sizeChipActive: { borderColor: Colors.black, backgroundColor: Colors.black },
  sizeChipText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  sizeChipTextActive: { color: Colors.white },
  tryOnButton: { marginTop: Spacing.lg, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  tryOnButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  description: { marginTop: Spacing.lg, color: Colors.textPrimary, fontSize: Typography.fontSize.base, lineHeight: 23 },
  sellerCard: { marginTop: Spacing.lg, flexDirection: 'row', alignItems: 'center', padding: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.black, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  sellerCopy: { flex: 1, marginLeft: Spacing.md },
  sellerLabel: { color: Colors.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  sellerType: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  rightsCard: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginTop: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  rightsText: { flex: 1, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  sellerName: { marginTop: 2, color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  piecesCard: { marginTop: Spacing.lg, padding: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  piecesTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  piecesNote: { marginTop: 3, marginBottom: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 17 },
  pieceRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  pieceImageFrame: { width: 46, height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.sm, backgroundColor: Colors.background, overflow: 'hidden' },
  pieceCopy: { flex: 1, minWidth: 0 },
  pieceName: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  pieceMeta: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  piecePrice: { color: Colors.primaryDark, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  parentOutfit: { marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: '#F9E5E1' },
  summaryCard: { marginTop: Spacing.md, padding: Spacing.base, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, gap: Spacing.sm },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  protectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  summaryLabel: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  summaryValue: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  divider: { height: 1, backgroundColor: Colors.cardBorder },
  totalLabel: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  totalValue: { color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  protectionCard: { marginTop: Spacing.md, flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, padding: Spacing.base, borderRadius: BorderRadius.lg, backgroundColor: '#F9E5E1' },
  protectionCopy: { flex: 1 },
  protectionTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  protectionText: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  cancelButton: { flex: 0.8, minHeight: 54, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder },
  cancelButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  buyButton: { flex: 1.5, minHeight: 54, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  disabledButton: { backgroundColor: Colors.mediumGray },
  buyButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  unavailableTitle: { marginTop: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  secondaryButton: { marginTop: Spacing.lg, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.primary },
  secondaryButtonText: { color: Colors.primary, fontWeight: '800' },
});
