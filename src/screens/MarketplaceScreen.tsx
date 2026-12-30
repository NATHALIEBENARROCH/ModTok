import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigationBarInset } from '../hooks/useNavigationBarInset';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useMarketplace } from '../context/MarketplaceContext';
import { MarketRegion, MarketplaceListing, formatMoney, regionOfCurrency } from '../types/marketplace';
import { t, tn } from '../i18n';
import { sizeText } from '../lib/sizes';
import { useLiveReady } from '../lib/liveAuctions';

const REGIONS: { region: MarketRegion; label: string }[] = [
  { region: 'NA', label: t('Canada & US') },
  { region: 'FR', label: t('France') },
];
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { useCurrency } from '../lib/currency';

/** A brand piece in several sizes is one card; this is the list of its sizes. */
function sizesOf(listing: MarketplaceListing, all: MarketplaceListing[]): string[] {
  if (!listing.size_group) return [];
  return all
    .filter((other) => other.size_group === listing.size_group && other.size)
    .map((other) => other.size as string);
}

function ListingCard({ listing, sizes, onPress, inBundle }: { listing: MarketplaceListing; sizes: string[]; onPress: () => void; inBundle: boolean }) {
  const { about, show } = useCurrency();
  const image = listing.image_urls?.[0];
  const sellerName = listing.seller?.display_name || listing.seller?.username || t('ModTok seller');
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} activeOpacity={0.84}>
      <View style={styles.imageFrame}>
        {image ? (
          <Image source={{ uri: image }} style={styles.image} resizeMode="contain" />
        ) : (
          <Ionicons name="shirt-outline" size={42} color={Colors.mediumGray} />
        )}
      </View>
      {listing.listing_kind === 'outfit' && (
        <View style={styles.outfitBadge}>
          <Ionicons name="albums" size={11} color={Colors.white} />
          <Text style={styles.outfitBadgeText}>{tn(listing.pieces?.length ?? 0, '{n} piece', '{n} pieces')}</Text>
        </View>
      )}
      {inBundle && (
        <View style={styles.bundleBadge}>
          <Ionicons name="checkmark" size={12} color={Colors.white} />
        </View>
      )}
      <Text style={styles.cardTitle} numberOfLines={1}>{listing.title}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{listing.brand || t(listing.category)} · {sellerName}</Text>
      {sizes.length > 1 && <Text style={styles.cardSizes} numberOfLines={1}>{t('Sizes {sizes}', { sizes: sizes.join(' · ') })}</Text>}
      {sizes.length <= 1 && !!listing.size && <Text style={styles.cardSizes} numberOfLines={1}>{sizeText(listing.size)}</Text>}
      <View style={styles.priceRow}>
        <Text style={styles.price}>{show(listing.price_cents, listing.currency)}</Text>
        <Text style={styles.shipping}>{t('+ {price} shipping', { price: about(listing.shipping_price_cents, listing.currency) ?? formatMoney(listing.shipping_price_cents, listing.currency) })}</Text>
      </View>
    </TouchableOpacity>
  );
}

export default function MarketplaceScreen() {
  const navigationBarInset = useNavigationBarInset();
  const navigation = useNavigation<any>();
  const liveReady = useLiveReady();
  const route = useRoute<any>();
  const { listings: allListings, loading, refreshListings, bundle, shopRegion, setShopRegion, franceReady } = useMarketplace();
  const [sellerFilterInit] = useState<string | null>(route.params?.sellerId ?? null);
  // Buyers see the marketplace they can buy from: Canada + US (USD) or France (EUR).
  // A seller's own closet link shows that seller wherever they are.
  const listings = useMemo(
    () => (sellerFilterInit ? allListings : allListings.filter((listing) => regionOfCurrency(listing.currency) === shopRegion)),
    [allListings, sellerFilterInit, shopRegion],
  );
  const [sellerFilter, setSellerFilter] = useState<string | null>(route.params?.sellerId ?? null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');

  useFocusEffect(useCallback(() => {
    refreshListings().catch((error) => console.error('Marketplace refresh failed:', error));
  }, [refreshListings]));

  const categories = useMemo(() => {
    const values = Array.from(new Set(listings.map((item) => item.category))).sort();
    return ['All', ...values];
  }, [listings]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const seenGroups = new Set<string>();
    return listings.filter((listing) => {
      if (sellerFilter && listing.seller_id !== sellerFilter) return false;
      // A brand piece in several sizes shows once.
      if (listing.size_group) {
        if (seenGroups.has(listing.size_group)) return false;
        seenGroups.add(listing.size_group);
      }
      const inCategory = category === 'All' || listing.category === category;
      const searchable = `${listing.title} ${listing.brand ?? ''} ${listing.category} ${listing.description}`.toLowerCase();
      return inCategory && (!normalized || searchable.includes(normalized));
    });
  }, [category, listings, query, sellerFilter]);

  const sellerFilterName = useMemo(() => {
    if (!sellerFilter) return null;
    const seller = listings.find((listing) => listing.seller_id === sellerFilter)?.seller;
    return seller?.display_name || seller?.username || 'this seller';
  }, [listings, sellerFilter]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'))}
            accessibilityLabel={t('Back')}
          >
            <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
          </TouchableOpacity>
          <View>
            <Text style={styles.eyebrow}>{t('SHOP REAL CLOSETS')}</Text>
            <Text style={styles.title}>{t('Marketplace')}</Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          {liveReady && (
            <TouchableOpacity style={styles.liveButton} onPress={() => navigation.navigate('LiveShows')} accessibilityLabel={t('ModTok Live')}>
              <View style={styles.liveDot} />
              <Text style={styles.liveButtonText}>{t('LIVE')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.ordersButton} onPress={() => navigation.navigate('Orders')}>
            <Ionicons name="receipt-outline" size={20} color={Colors.textPrimary} />
            <Text style={styles.ordersText}>{t('Orders')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={19} color={Colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder={t('Search dresses, brands, bags...')}
          placeholderTextColor={Colors.mediumGray}
          returnKeyType="search"
        />
      </View>

      {!sellerFilter && franceReady && (
        <View style={styles.regionRow}>
          <Ionicons name="location-outline" size={16} color={Colors.textSecondary} />
          <Text style={styles.regionLabel}>{t('Shop in')}</Text>
          {REGIONS.map(({ region, label }) => (
            <TouchableOpacity
              key={region}
              style={[styles.regionPill, shopRegion === region && styles.regionPillActive]}
              onPress={() => { setShopRegion(region); setCategory('All'); }}
              accessibilityRole="button"
              accessibilityState={{ selected: shopRegion === region }}
            >
              <Text style={[styles.regionText, shopRegion === region && styles.regionTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {sellerFilterName && (
        <View style={styles.sellerFilter}>
          <Ionicons name="person-circle-outline" size={18} color={Colors.textPrimary} />
          <Text style={styles.sellerFilterText} numberOfLines={1}>{t('Shopping {name}\'s closet', { name: sellerFilterName })}</Text>
          <TouchableOpacity onPress={() => setSellerFilter(null)} accessibilityLabel={t('Show all sellers')}>
            <Ionicons name="close-circle" size={20} color={Colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        horizontal
        data={categories}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categoryList}
        style={styles.categoryScroller}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.categoryPill, category === item && styles.categoryPillActive]}
            onPress={() => setCategory(item)}
          >
            <Text style={[styles.categoryText, category === item && styles.categoryTextActive]}>{t(item)}</Text>
          </TouchableOpacity>
        )}
      />

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[styles.grid, filtered.length === 0 && styles.emptyGrid]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshListings} tintColor={Colors.primary} />}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <ListingCard
            listing={item}
            sizes={sizesOf(item, listings)}
            inBundle={Boolean(bundle?.listingIds.includes(item.id))}
            onPress={() => navigation.navigate('ProductDetail', { listingId: item.id })}
          />
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons name="bag-handle-outline" size={34} color={Colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{query || category !== 'All' ? t('No matching pieces') : t('The marketplace is opening')}</Text>
            <Text style={styles.emptyText}>{query || category !== 'All' ? t('Try another search or category.') : t('Listings from other ModTok closets will appear here as sellers publish them.')}</Text>
          </View>
        }
        ListFooterComponent={<View style={{ height: 120 }} />}
      />

      {bundle && (
        <TouchableOpacity
          style={[styles.bundleBar, { bottom: Spacing.xl + navigationBarInset }]}
          onPress={() => navigation.navigate('Checkout', { listingIds: bundle.listingIds })}
          activeOpacity={0.9}
        >
          <Ionicons name="bag-check" size={20} color={Colors.white} />
          <Text style={styles.bundleBarText}>
            {t('Bundle')} · {tn(bundle.listingIds.length, '{n} item', '{n} items')}
          </Text>
          <Text style={styles.bundleBarAction}>{t('Review')}</Text>
          <Ionicons name="chevron-forward" size={18} color={Colors.white} />
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.md },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  liveButton: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#E53935', borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.md, height: 34 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.white },
  liveButtonText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.xs, letterSpacing: 0.5 },
  backButton: { width: 40, height: 44, alignItems: 'flex-start', justifyContent: 'center' },
  eyebrow: { color: Colors.primary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 1.1 },
  title: { color: Colors.textPrimary, fontSize: Typography.fontSize.xxl, fontWeight: '800', letterSpacing: -0.7 },
  ordersButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  ordersText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  regionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginHorizontal: Spacing.base, marginTop: Spacing.md },
  regionLabel: { marginRight: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  regionPill: { minHeight: 30, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  regionPillActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  regionText: { color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  regionTextActive: { color: Colors.white },
  searchBox: { minHeight: 50, marginHorizontal: Spacing.base, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  searchInput: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.base, paddingVertical: Spacing.sm },
  categoryScroller: { flexGrow: 0, flexShrink: 0, marginTop: Spacing.md, marginBottom: Spacing.md },
  categoryList: { paddingHorizontal: Spacing.base, gap: Spacing.sm },
  categoryPill: { minHeight: 36, justifyContent: 'center', paddingHorizontal: Spacing.base, borderRadius: BorderRadius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  categoryPillActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  categoryText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  categoryTextActive: { color: Colors.white },
  grid: { paddingHorizontal: Spacing.base },
  emptyGrid: { flexGrow: 1 },
  gridRow: { gap: Spacing.sm },
  card: { flex: 1, minWidth: 0, marginBottom: Spacing.lg },
  imageFrame: { width: '100%', aspectRatio: 0.72, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  outfitBadge: { position: 'absolute', top: Spacing.sm, left: Spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 4, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  outfitBadgeText: { color: Colors.white, fontSize: 10, fontWeight: '800' },
  bundleBadge: { position: 'absolute', top: Spacing.sm, right: Spacing.sm, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary },
  sellerFilter: { marginHorizontal: Spacing.base, marginTop: Spacing.md, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, backgroundColor: '#F9E5E1' },
  sellerFilterText: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  bundleBar: { position: 'absolute', left: Spacing.base, right: Spacing.base, bottom: Spacing.xl, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.base, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  bundleBarText: { flex: 1, color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  bundleBarAction: { color: Colors.primaryLight, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  cardTitle: { marginTop: Spacing.sm, color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  cardMeta: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 16 },
  cardSizes: { marginTop: 2, color: Colors.primary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  priceRow: { marginTop: 5 },
  price: { color: Colors.primaryDark, fontSize: Typography.fontSize.base, fontWeight: '800' },
  shipping: { marginTop: 1, color: Colors.textSecondary, fontSize: 10, fontWeight: '600' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xxl, paddingBottom: 80 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9E5E1' },
  emptyTitle: { marginTop: Spacing.base, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800', textAlign: 'center' },
  emptyText: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20, textAlign: 'center' },
});
