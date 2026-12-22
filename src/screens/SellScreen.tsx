import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useMarketplace } from '../context/MarketplaceContext';
import { useOutfit } from '../context/OutfitContext';
import { MarketplaceListing, PACKAGE_SIZE_LABELS, formatMoney } from '../types/marketplace';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t } from '../i18n';
import { sizeText } from '../lib/sizes';
import { useCloset } from '../context/ClosetContext';
import { useSocial } from '../context/SocialContext';
import { useLiveReady } from '../lib/liveAuctions';

type SellTab = 'Active' | 'Sold' | 'Archived';
const SELL_TAB_LABELS: Record<SellTab, string> = { Active: t('Active'), Sold: t('Sold'), Archived: t('Archived') };

function ListingCard({ listing, onShare, onArchive, onAddSize }: { listing: MarketplaceListing; onShare: () => void; onArchive: () => void; onAddSize?: () => void }) {
  const image = listing.image_urls?.[0];
  return (
    <View style={styles.listingCard}>
      <View style={styles.listingImageFrame}>
        {image ? <Image source={{ uri: image }} style={styles.listingImage} resizeMode="contain" /> : <Ionicons name="shirt-outline" size={38} color={Colors.mediumGray} />}
      </View>
      <View style={styles.listingCopy}>
        {listing.listing_kind === 'outfit' && (
          <View style={styles.outfitBadge}>
            <Text style={styles.outfitBadgeText}>{t('OUTFIT · {count} PIECES', { count: listing.pieces?.length ?? 0 })}</Text>
          </View>
        )}
        <Text style={styles.listingTitle} numberOfLines={2}>{listing.title}</Text>
        <Text style={styles.listingMeta}>
          {listing.listing_kind === 'outfit'
            ? listing.allow_separate_sale ? t('Pieces also sold separately') : t('Sold as a whole')
            : [t(listing.category), sizeText(listing.size)].filter(Boolean).join(' · ')}
        </Text>
        {onAddSize && (
          <TouchableOpacity style={styles.addSize} onPress={onAddSize}>
            <Ionicons name="add" size={13} color={Colors.primary} />
            <Text style={styles.addSizeText}>{t('Add size')}</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.listingPrice}>{formatMoney(listing.price_cents, listing.currency)}</Text>
        <Text style={styles.listingShipping}>
          {t('{size} package · buyer pays {price}', { size: PACKAGE_SIZE_LABELS[listing.package_size ?? 'medium'], price: formatMoney(listing.shipping_price_cents, listing.currency) })}
        </Text>
      </View>
      <View style={styles.listingActions}>
        {listing.status === 'active' && (
          <TouchableOpacity style={styles.shareButton} onPress={onShare}>
            <Ionicons name="paper-plane-outline" size={16} color={Colors.primary} />
            <Text style={styles.shareText}>{t('Story')}</Text>
          </TouchableOpacity>
        )}
        {listing.status === 'active' && (
          <TouchableOpacity style={styles.archiveButton} onPress={onArchive}>
            <Text style={styles.archiveText}>{t('Unlist')}</Text>
          </TouchableOpacity>
        )}
        {listing.status === 'reserved' && <Text style={styles.reservedText}>{t('Checkout in progress')}</Text>}
      </View>
    </View>
  );
}

export default function SellScreen() {
  const navigation = useNavigation<any>();
  const liveReady = useLiveReady();
  const {
    myListings,
    sales,
    sellerStatus,
    loading,
    refreshAll,
    refreshSellerStatus,
    startSellerOnboarding,
    openSellerDashboard,
    archiveListing,
    shipFrom,
    sellerCurrency,
  } = useMarketplace();
  const { createShareStory } = useOutfit();
  const { items } = useCloset();
  const { myProfile } = useSocial();
  const [activeTab, setActiveTab] = useState<SellTab>('Active');
  const [openingStripe, setOpeningStripe] = useState(false);

  useFocusEffect(useCallback(() => {
    refreshAll().catch((error) => console.error('Seller hub refresh failed:', error));
  }, [refreshAll]));

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (url.includes('seller-onboarding')) refreshSellerStatus().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [refreshSellerStatus]);

  const sellerReady = sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled;
  const displayListings = useMemo(() => myListings.filter((listing) => {
    if (activeTab === 'Active') return ['active', 'reserved'].includes(listing.status);
    if (activeTab === 'Sold') return listing.status === 'sold';
    return ['archived', 'draft'].includes(listing.status);
  }), [activeTab, myListings]);

  const availableBalance = useMemo(() => sales
    .filter((order) => ['paid', 'processing', 'shipped', 'delivered'].includes(order.status))
    .filter((order) => (order.currency ?? 'usd') === sellerCurrency)
    .reduce((total, order) => total + order.seller_net_cents, 0), [sales, sellerCurrency]);

  const openStripe = async () => {
    if (!sellerReady && !shipFrom) {
      Alert.alert(t('First, your ship-from address'), t('Add the address you ship from (Canada, the United States or France). Then set up payouts.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Add address'), onPress: () => navigation.navigate('SellerShipping') },
      ]);
      return;
    }
    try {
      setOpeningStripe(true);
      const url = sellerReady ? await openSellerDashboard() : await startSellerOnboarding();
      await Linking.openURL(url);
    } catch (error: any) {
      Alert.alert(t('Seller setup could not open'), error?.message ?? t('Please try again.'));
    } finally {
      setOpeningStripe(false);
    }
  };

  const listItem = () => {
    if (!sellerReady) {
      Alert.alert(t('Set up seller payouts first'), t('Stripe verifies sellers and sends proceeds to their bank account.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Set up payouts'), onPress: openStripe },
      ]);
      return;
    }
    // Brands can sell a new piece in many sizes, or a single piece like everyone else.
    if (myProfile?.account_type === 'brand') {
      Alert.alert(t('What are you selling?'), undefined, [
        { text: t('New piece, in several sizes'), onPress: () => navigation.navigate('BrandList') },
        { text: t('One single piece'), onPress: () => navigation.navigate('SellItemPicker') },
        { text: t('Cancel'), style: 'cancel' },
      ]);
      return;
    }
    navigation.navigate('SellItemPicker');
  };

  const listOutfit = () => {
    if (!sellerReady) {
      Alert.alert(t('Set up seller payouts first'), t('Stripe verifies sellers and sends proceeds to their bank account.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Set up payouts'), onPress: openStripe },
      ]);
      return;
    }
    navigation.navigate('SellOutfit');
  };

  // Pieces listed before sizes existed: open the piece in the closet, where its size can be added.
  const addSizeTo = (listing: MarketplaceListing) => {
    if (listing.size || listing.status !== 'active' || listing.listing_kind === 'outfit') return undefined;
    const item = items.find((candidate) => candidate.id === listing.closet_item_id);
    return item ? () => navigation.navigate('ItemDetail', { item }) : undefined;
  };

  const unlist = (listing: MarketplaceListing) => {
    Alert.alert(t('Unlist this item?'), t('It will immediately disappear from the marketplace.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Unlist'),
        style: 'destructive',
        onPress: async () => {
          try {
            await archiveListing(listing.id);
          } catch (error: any) {
            Alert.alert(t('Could not unlist item'), error?.message ?? t('Please try again.'));
          }
        },
      },
    ]);
  };

  const shareListing = async (listing: MarketplaceListing) => {
    const image = listing.image_urls?.[0];
    if (!image) return Alert.alert(t('Photo required'), t('This listing needs a photo before it can be shared.'));
    try {
      const created = await createShareStory({
        outfit_id: null,
        caption: t('{name} is now available in the ModTok marketplace.', { name: listing.title }),
        image_urls: [image],
        tagged_item_id: listing.closet_item_id,
        tagged_listing_id: listing.id,
        tagged_item_name: listing.title,
        tagged_item_price: listing.price_cents / 100,
      });
      if (!created) throw new Error(t('Please sign in again.'));
      Alert.alert(t('Added to Your Story'), t('Viewers can tap the item to open its marketplace listing.'));
    } catch (error: any) {
      Alert.alert(t('Could not share listing'), error?.message ?? t('Please try again.'));
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerSpacer} />
        <Text style={styles.title}>{t('Sell')}</Text>
        <TouchableOpacity style={styles.infoButton} onPress={() => Alert.alert(t('How selling works'), t('Add your ship-from address, set up Stripe payouts, then list a piece or a whole outfit. When it sells, print the prepaid label from My Sales and drop the package off.'))}>
          <Ionicons name="information-circle-outline" size={23} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={displayListings}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refreshAll} tintColor={Colors.primary} />}
        ListHeaderComponent={
          <>
            <TouchableOpacity style={styles.shippingCard} onPress={() => navigation.navigate('SellerShipping')} activeOpacity={0.84}>
              <Ionicons name={shipFrom ? 'cube' : 'cube-outline'} size={22} color={shipFrom ? Colors.green : Colors.primary} />
              <View style={styles.sellerCopy}>
                <Text style={styles.shippingTitle}>{shipFrom ? (sellerReady ? t('Shipping & bundles') : t('Step 1: Ship-from address ✓')) : t('Step 1: Add your ship-from address')}</Text>
                <Text style={styles.shippingText} numberOfLines={1}>
                  {shipFrom ? t('Labels ship from {place}', { place: [shipFrom.city, shipFrom.state].filter(Boolean).join(', ') }) : t('Needed for prepaid labels. It also sets your payout country.')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.sellerCard, sellerReady && styles.sellerCardReady]}>
              <View style={styles.sellerIcon}>
                <Ionicons name={sellerReady ? 'checkmark' : 'card-outline'} size={24} color={Colors.white} />
              </View>
              <View style={styles.sellerCopy}>
                <Text style={styles.sellerTitle}>{sellerReady ? t('Payouts ready') : t('Step 2: Set up seller payouts')}</Text>
                <Text style={styles.sellerText}>{sellerReady ? t('Your verified Stripe account is ready for sales.') : t('Stripe securely verifies your identity and bank details.')}</Text>
              </View>
              <TouchableOpacity style={styles.sellerButton} onPress={openStripe} disabled={openingStripe}>
                <Text style={styles.sellerButtonText}>{openingStripe ? t('Opening...') : sellerReady ? t('Dashboard') : t('Start')}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.earningsCard}>
              <View><Text style={styles.earningsLabel}>{t('SALES IN PROGRESS')}</Text><Text style={styles.earningsAmount}>{formatMoney(availableBalance, sellerCurrency)}</Text></View>
              <TouchableOpacity style={styles.ordersButton} onPress={() => navigation.navigate('Orders', { initialTab: 'Sales' })}><Ionicons name="cube-outline" size={18} color={Colors.white} /><Text style={styles.ordersText}>{t('My Sales')}</Text></TouchableOpacity>
            </View>

            <View style={styles.quickActions}>
              <TouchableOpacity style={styles.marketButton} onPress={listOutfit}><Ionicons name="albums-outline" size={19} color={Colors.textPrimary} /><Text style={styles.marketButtonText}>{t('Sell an Outfit')}</Text></TouchableOpacity>
              <TouchableOpacity style={styles.listButton} onPress={listItem}><Ionicons name="add" size={20} color={Colors.white} /><Text style={styles.listButtonText}>{t('List an Item')}</Text></TouchableOpacity>
            </View>
            {liveReady && (
              <TouchableOpacity style={styles.liveCard} onPress={() => navigation.navigate('LiveShows')} activeOpacity={0.86}>
                <View style={styles.liveIcon}><Ionicons name="videocam" size={20} color={Colors.white} /></View>
                <View style={styles.sellerCopy}>
                  <Text style={styles.liveTitle}>{t('Go live from your closet')}</Text>
                  <Text style={styles.liveText}>{t('Auction your pieces on video. Your followers get a notification.')}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.white} />
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.browseLink} onPress={() => navigation.navigate('Marketplace')}>
              <Ionicons name="bag-handle-outline" size={16} color={Colors.primaryDark} />
              <Text style={styles.browseLinkText}>{t('Browse marketplace')}</Text>
            </TouchableOpacity>

            <View style={styles.tabs}>
              {(['Active', 'Sold', 'Archived'] as SellTab[]).map((tab) => (
                <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.activeTab]} onPress={() => setActiveTab(tab)}>
                  <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{SELL_TAB_LABELS[tab]}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        }
        renderItem={({ item }) => <ListingCard listing={item} onShare={() => shareListing(item)} onArchive={() => unlist(item)} onAddSize={addSizeTo(item)} />}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name={activeTab === 'Sold' ? 'checkmark-done-outline' : 'pricetag-outline'} size={46} color={Colors.mediumGray} />
            <Text style={styles.emptyTitle}>{activeTab === 'Active' ? t('No active listings') : activeTab === 'Sold' ? t('No sold listings') : t('No archived listings')}</Text>
            <Text style={styles.emptyText}>{activeTab === 'Active' ? t('Your live marketplace listings will appear here.') : activeTab === 'Sold' ? t('Your sold items will appear here.') : t('Your archived items will appear here.')}</Text>
          </View>
        }
        ListFooterComponent={<View style={{ height: 118 }} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  liveCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.black, borderRadius: BorderRadius.lg, padding: Spacing.md, marginTop: Spacing.md },
  liveIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E53935', alignItems: 'center', justifyContent: 'center' },
  liveTitle: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
  liveText: { color: Colors.white, opacity: 0.8, fontSize: Typography.fontSize.xs, marginTop: 2 },
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.base },
  headerSpacer: { width: 38 },
  title: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.xl, fontWeight: '800' },
  infoButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: Spacing.base },
  sellerCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: '#2B2928' },
  sellerCardReady: { backgroundColor: '#214E3B' },
  sellerIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary },
  sellerCopy: { flex: 1 },
  sellerTitle: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  sellerText: { marginTop: 2, color: Colors.lightGray, fontSize: Typography.fontSize.xs, lineHeight: 17 },
  sellerButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, backgroundColor: Colors.white },
  sellerButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '800' },
  earningsCard: { marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.base, borderRadius: BorderRadius.lg, backgroundColor: Colors.white, borderLeftWidth: 3, borderLeftColor: Colors.primary },
  earningsLabel: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.7 },
  earningsAmount: { marginTop: 2, color: Colors.textPrimary, fontSize: Typography.fontSize.xxl, fontWeight: '800' },
  ordersButton: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  ordersText: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  shippingCard: { marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  shippingTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  shippingText: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  browseLink: { marginTop: Spacing.sm, alignSelf: 'center', minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.md },
  browseLinkText: { color: Colors.primaryDark, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  outfitBadge: { alignSelf: 'flex-start', marginBottom: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  outfitBadgeText: { color: Colors.white, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  quickActions: { marginTop: Spacing.md, flexDirection: 'row', gap: Spacing.sm },
  marketButton: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  marketButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '800' },
  listButton: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  listButtonText: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  tabs: { marginTop: Spacing.lg, marginBottom: Spacing.md, flexDirection: 'row', gap: Spacing.sm },
  tab: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  activeTab: { backgroundColor: Colors.black, borderColor: Colors.black },
  tabText: { color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '800' },
  activeTabText: { color: Colors.white },
  listingCard: { minHeight: 150, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md, padding: Spacing.md, borderRadius: BorderRadius.lg, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  listingImageFrame: { width: 88, height: 124, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.md, backgroundColor: Colors.background, overflow: 'hidden' },
  listingImage: { width: '100%', height: '100%' },
  listingCopy: { flex: 1, minWidth: 0 },
  listingTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800', lineHeight: 20 },
  listingMeta: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  addSize: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.primary },
  addSizeText: { color: Colors.primary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  listingPrice: { marginTop: 7, color: Colors.primaryDark, fontSize: Typography.fontSize.md, fontWeight: '800' },
  listingShipping: { marginTop: 2, color: Colors.textSecondary, fontSize: 10 },
  listingActions: { alignItems: 'flex-end', gap: Spacing.sm },
  shareButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.primary },
  shareText: { color: Colors.primary, fontSize: Typography.fontSize.xs, fontWeight: '800' },
  archiveButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: Spacing.sm },
  archiveText: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  reservedText: { maxWidth: 84, color: Colors.primaryDark, fontSize: 10, fontWeight: '800', textAlign: 'right' },
  emptyState: { alignItems: 'center', paddingTop: Spacing.xxl, paddingHorizontal: Spacing.xl },
  emptyTitle: { marginTop: Spacing.md, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  emptyText: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20, textAlign: 'center' },
});
