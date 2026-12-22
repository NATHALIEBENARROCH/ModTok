import React, { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Image,
  Alert,
  Share,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography, Shadows } from '../theme';
import ModTokLogo from '../components/ModTokLogo';
import PortalSwitcher from '../components/PortalSwitcher';
import { usePortal } from '../context/PortalContext';
import { avatarFor, personName, useSocial } from '../context/SocialContext';
import { ClientLink, createClientInvite, endClientLink, getMyClients, inviteLink, profileLink } from '../lib/proClients';
import ShopMyLooks from '../components/ShopMyLooks';
import LogoSheet from '../components/LogoSheet';
import { useMarketplace } from '../context/MarketplaceContext';
import { MarketplaceListing, formatMoney } from '../types/marketplace';
import { BRAND_FEE_PERCENT, brandFreeUntil, sortSizes, useBrandSince } from '../lib/brand';
import { openShareBar } from '../lib/shareBar';
import BrandSizeSheet from '../components/BrandSizeSheet';
import { t, tn } from '../i18n';

// The pro portal: Stylist studio (clients), Influencer studio (shop-my-looks page)
// or Brand studio (collection, sizes and stock).
export default function StudioScreen() {
  const { accountType } = usePortal();
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <ModTokLogo size="small" />
      </View>
      <PortalSwitcher />
      {accountType === 'stylist' ? <StylistStudio /> : accountType === 'brand' ? <BrandStudio /> : <InfluencerStudio />}
    </SafeAreaView>
  );
}

function StylistStudio() {
  const navigation = useNavigation<any>();
  const { myProfile } = useSocial();
  const [clients, setClients] = useState<ClientLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setClients(await getMyClients());
    } catch (e: any) {
      setError(/does not exist|Could not find/i.test(e?.message ?? '')
        ? t('The stylist setup for the database has not been run yet.')
        : e?.message ?? t('Could not load your clients.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const shareInvite = async (code: string) => {
    const name = personName(myProfile);
    await Share.share({
      message: t('{name} invited you to ModTok to set up and style your closet. Tap this link to accept: {inviteLink}\n\nIf the link doesn\'t open, enter code {code} in ModTok > Profile > Settings > My stylist.', { name: name, inviteLink: inviteLink(code), code: code }),
    });
  };

  const invite = async () => {
    try {
      setInviting(true);
      const code = await createClientInvite();
      await shareInvite(code);
      await load();
    } catch (e: any) {
      Alert.alert(t('Invite not created'), e?.message ?? t('Please try again.'));
    } finally {
      setInviting(false);
    }
  };

  const cancelInvite = (link: ClientLink) => {
    Alert.alert(t('Cancel this invite?'), t('The link will stop working.'), [
      { text: t('Keep it'), style: 'cancel' },
      { text: t('Cancel invite'), style: 'destructive', onPress: async () => { await endClientLink(link.link_id); void load(); } },
    ]);
  };

  const active = clients.filter((c) => c.status === 'active');
  const pending = clients.filter((c) => c.status === 'invited');

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} />}
    >
      <Text style={styles.title}>{t('Your clients')}</Text>
      <Text style={styles.subtitle}>{t('Set up their closets, build outfits from their clothes, and send them looks.')}</Text>

      <TouchableOpacity style={[styles.primaryBtn, inviting && { opacity: 0.7 }]} onPress={invite} disabled={inviting}>
        {inviting ? <ActivityIndicator color={Colors.white} /> : (
          <>
            <Ionicons name="person-add-outline" size={18} color={Colors.white} />
            <Text style={styles.primaryBtnText}>{t('Invite a client')}</Text>
          </>
        )}
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xl }} />
      ) : error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : (
        <>
          {active.length === 0 && pending.length === 0 && (
            <View style={styles.emptyCard}>
              <Ionicons name="people-outline" size={36} color={Colors.primary} />
              <Text style={styles.emptyTitle}>{t('No clients yet')}</Text>
              <Text style={styles.emptyText}>{t('Tap “Invite a client” and send the link by text, email or Instagram. Once they accept, their closet shows up here.')}</Text>
            </View>
          )}

          {active.map((client) => (
            <TouchableOpacity
              key={client.link_id}
              style={styles.clientRow}
              onPress={() => navigation.navigate('ClientCloset', { linkId: client.link_id, clientId: client.client_id, name: personName(client) })}
            >
              <Image source={{ uri: avatarFor(client) }} style={styles.avatar} />
              <View style={{ flex: 1 }}>
                <Text style={styles.clientName}>{personName(client)}</Text>
                <Text style={styles.clientMeta}>
                  {tn(client.item_count, '{n} piece in closet', '{n} pieces in closet')}
                  {client.can_edit_closet ? '' : t(' · view only')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.mediumGray} />
            </TouchableOpacity>
          ))}

          {pending.length > 0 && <Text style={styles.sectionTitle}>{t('Invites waiting')}</Text>}
          {pending.map((link) => (
            <View key={link.link_id} style={styles.clientRow}>
              <View style={[styles.avatar, styles.pendingAvatar]}>
                <Ionicons name="mail-outline" size={18} color={Colors.darkGray} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.clientName}>{link.invite_name || t('Invite {invite_code}', { invite_code: link.invite_code })}</Text>
                <Text style={styles.clientMeta}>{t('Not accepted yet')}</Text>
              </View>
              <TouchableOpacity onPress={() => shareInvite(link.invite_code)} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>{t('Send again')}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => cancelInvite(link)} style={styles.iconBtn} accessibilityLabel={t('Cancel invite')}>
                <Ionicons name="close" size={18} color={Colors.mediumGray} />
              </TouchableOpacity>
            </View>
          ))}

          <TouchableOpacity style={styles.infoCard} onPress={() => navigation.navigate('StylistPrices')}>
            <Ionicons name="card-outline" size={22} color={Colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.infoTitle}>{t('Prices and payouts')}</Text>
              <Text style={styles.infoText}>{t('Set your closet setup fee and monthly plan. Clients pay you in ModTok.')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.mediumGray} />
          </TouchableOpacity>
        </>
      )}
      <View style={{ height: 120 }} />
    </ScrollView>
  );
}

function InfluencerStudio() {
  const navigation = useNavigation<any>();
  const { myProfile, myUserId } = useSocial();
  const sharePage = async () => {
    if (!myUserId) return;
    openShareBar({
      message: t('Shop my looks on ModTok: {profileLink}', { profileLink: profileLink(myUserId) }),
      link: profileLink(myUserId),
      image: myProfile?.avatar_url ?? null,
    });
  };
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t('Your studio')}</Text>
      <Text style={styles.subtitle}>{t('Post your looks, tag the pieces you sell, and share one link with your followers.')}</Text>

      <TouchableOpacity style={styles.primaryBtn} onPress={sharePage}>
        <Ionicons name="share-outline" size={18} color={Colors.white} />
        <Text style={styles.primaryBtnText}>{t('Share my page')}</Text>
      </TouchableOpacity>

      <View style={styles.quickRow}>
        {[
          { icon: 'camera-outline', label: t('Post a look'), go: () => navigation.navigate('NewPost') },
          { icon: 'pricetag-outline', label: t('Sell a piece'), go: () => navigation.navigate('Sell') },
          { icon: 'eye-outline', label: t('View my page'), go: () => myUserId && navigation.navigate('UserProfile', { userId: myUserId }) },
        ].map((q) => (
          <TouchableOpacity key={q.label} style={styles.quickBtn} onPress={q.go}>
            <Ionicons name={q.icon as any} size={22} color={Colors.primary} />
            <Text style={styles.quickText}>{q.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {myUserId && (
        <View style={{ marginHorizontal: -Spacing.base }}>
          <ShopMyLooks
            sellerId={myUserId}
            title={t('Your shop')}
            emptyText={t('Pieces you list for sale show here and on your page.')}
          />
        </View>
      )}

      <View style={styles.infoCard}>
        <Ionicons name="people-outline" size={22} color={Colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.infoTitle}>{tn(myProfile?.followers ?? 0, '{n} follower', '{n} followers')}</Text>
          <Text style={styles.infoText}>{t('Your Influencer badge shows on your profile and posts.')}</Text>
        </View>
      </View>
      <View style={{ height: 120 }} />
    </ScrollView>
  );
}

function BrandStudio() {
  const navigation = useNavigation<any>();
  const { myProfile, myUserId } = useSocial();
  const { myListings, sellerStatus, refreshListings, setListingStock } = useMarketplace();
  const brandSince = useBrandSince();
  const [logoOpen, setLogoOpen] = useState(false);
  const logoUrl = myProfile?.avatar_url;
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // The piece whose size is being changed (or, with no listing, getting one more size).
  const [sizeEdit, setSizeEdit] = useState<{ rows: MarketplaceListing[]; editing: MarketplaceListing | null } | null>(null);
  const payoutsReady = sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled;
  const brandName = myProfile?.display_name ?? '';

  useFocusEffect(useCallback(() => { void refreshListings(); }, [refreshListings]));

  // Brand pieces for sale, one group per piece with its sizes.
  const groups = (() => {
    const map = new Map<string, MarketplaceListing[]>();
    for (const listing of myListings) {
      if (listing.status !== 'active' || listing.listing_kind !== 'item') continue;
      if (!listing.size_group && !listing.source_item_id) continue;
      const key = listing.size_group ?? listing.id;
      map.set(key, [...(map.get(key) ?? []), listing]);
    }
    return Array.from(map.values()).map((rows) => sortSizes(rows));
  })();
  const unitsInStock = groups.flat().reduce((sum, l) => sum + (l.stock ?? 1), 0);
  const soldCount = myListings.filter((l) => l.status === 'sold' && (l.size_group || l.source_item_id)).length;
  const freeUntil = brandFreeUntil(brandSince);
  const inFreePeriod = !freeUntil || freeUntil.getTime() > Date.now();

  const shareShop = async () => {
    if (!myUserId) return;
    openShareBar({
      message: t('Shop {name} on ModTok, and try the pieces on before you buy: {profileLink}', { name: brandName || t('our collection'), profileLink: profileLink(myUserId) }),
      link: profileLink(myUserId),
    });
  };

  const changeStock = async (listing: MarketplaceListing, delta: number) => {
    const next = (listing.stock ?? 1) + delta;
    const apply = async () => {
      try {
        setBusyId(listing.id);
        await setListingStock(listing.id, next);
      } catch (e: any) {
        Alert.alert(t('Not saved'), e?.message ?? t('Please try again.'));
      } finally {
        setBusyId(null);
      }
    };
    if (next <= 0) {
      Alert.alert(t('Take this size off sale?'), t('You can list it again any time.'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Take off sale'), style: 'destructive', onPress: apply },
      ]);
      return;
    }
    await apply();
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await refreshListings(); setRefreshing(false); }} />}
    >
      <View style={styles.brandHead}>
        <TouchableOpacity onPress={() => setLogoOpen(true)} accessibilityLabel={logoUrl ? t('Change logo') : t('Add your logo')}>
          {logoUrl ? (
            <Image source={{ uri: logoUrl }} style={styles.logo} />
          ) : (
            <View style={[styles.logo, styles.logoEmpty]}>
              <Ionicons name="add" size={26} color={Colors.primary} />
            </View>
          )}
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{brandName || t('Your brand')}</Text>
          <TouchableOpacity onPress={() => setLogoOpen(true)} hitSlop={8}>
            <Text style={styles.logoLink}>{logoUrl ? t('Change logo') : t('Add your logo')}</Text>
          </TouchableOpacity>
        </View>
      </View>
      <LogoSheet visible={logoOpen} onClose={() => setLogoOpen(false)} />
      <Text style={styles.subtitle}>{t('Upload your collection, sell each piece in every size, and let shoppers try it on before they buy.')}</Text>

      {!payoutsReady && (
        <TouchableOpacity style={styles.setupCard} onPress={() => navigation.navigate('Sell')}>
          <Ionicons name="card-outline" size={22} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>{t('Set up payouts to start selling')}</Text>
            <Text style={styles.infoText}>{t('On the Sell tab: Step 1 ship-from address, Step 2 payouts.')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.mediumGray} />
        </TouchableOpacity>
      )}

      <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('ClientBulkAdd', { own: true, name: brandName, brandName })}>
        <Ionicons name="cloud-upload-outline" size={18} color={Colors.white} />
        <Text style={styles.primaryBtnText}>{t('Add your collection')}</Text>
      </TouchableOpacity>

      <View style={styles.quickRow}>
        {[
          { icon: 'pricetags-outline', label: t('List a piece'), go: () => navigation.navigate('BrandList') },
          { icon: 'share-outline', label: t('Share my shop'), go: shareShop },
          { icon: 'eye-outline', label: t('View my shop'), go: () => myUserId && navigation.navigate('UserProfile', { userId: myUserId }) },
        ].map((q) => (
          <TouchableOpacity key={q.label} style={styles.quickBtn} onPress={q.go}>
            <Ionicons name={q.icon as any} size={22} color={Colors.primary} />
            <Text style={styles.quickText}>{q.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.statsRow}>
        {[
          { value: groups.length, label: t('Pieces for sale') },
          { value: unitsInStock, label: t('In stock') },
          { value: soldCount, label: t('Sold') },
        ].map((stat) => (
          <View key={stat.label} style={styles.statBox}>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
          </View>
        ))}
      </View>

      <Text style={styles.sectionTitle}>{t('Stock')}</Text>
      {groups.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="storefront-outline" size={36} color={Colors.primary} />
          <Text style={styles.emptyTitle}>{t('Nothing for sale yet')}</Text>
          <Text style={styles.emptyText}>{t('1. Add your collection (photos, up to 30 at a time).\n2. Tap “List a piece”, choose sizes and how many you have.')}</Text>
        </View>
      ) : groups.map((rows) => (
        <View key={rows[0].size_group ?? rows[0].id} style={styles.stockCard}>
          <View style={styles.stockHead}>
            {!!rows[0].image_urls?.[0] && <Image source={{ uri: rows[0].image_urls[0] }} style={styles.stockImage} resizeMode="contain" />}
            <View style={{ flex: 1 }}>
              <Text style={styles.clientName} numberOfLines={1}>{rows[0].title}</Text>
              <Text style={styles.clientMeta}>{formatMoney(rows[0].price_cents, rows[0].currency)}</Text>
            </View>
          </View>
          {rows.map((listing) => (
            <View key={listing.id} style={styles.stockLine}>
              <TouchableOpacity
                style={styles.sizeName}
                onPress={() => setSizeEdit({ rows, editing: listing })}
                accessibilityRole="button"
                accessibilityLabel={t('Change size')}
              >
                <Text style={styles.stockSize}>{listing.size || t('One size')}</Text>
                <Ionicons name="pencil-outline" size={14} color={Colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.stepBtn} disabled={busyId === listing.id} onPress={() => changeStock(listing, -1)} accessibilityLabel={t('One less')}>
                <Ionicons name="remove" size={16} color={Colors.textPrimary} />
              </TouchableOpacity>
              <Text style={styles.stockCount}>{listing.stock ?? 1}</Text>
              <TouchableOpacity style={styles.stepBtn} disabled={busyId === listing.id} onPress={() => changeStock(listing, 1)} accessibilityLabel={t('One more')}>
                <Ionicons name="add" size={16} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
          ))}
          <TouchableOpacity style={styles.addSizeLine} onPress={() => setSizeEdit({ rows, editing: null })}>
            <Ionicons name="add" size={16} color={Colors.primary} />
            <Text style={styles.addSizeText}>{t('Add a size')}</Text>
          </TouchableOpacity>
        </View>
      ))}
      {sizeEdit && <BrandSizeSheet rows={sizeEdit.rows} editing={sizeEdit.editing} onClose={() => setSizeEdit(null)} />}

      <View style={styles.infoCard}>
        <Ionicons name="pricetag-outline" size={22} color={Colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.infoTitle}>
            {inFreePeriod
              ? (freeUntil ? t('Free until {date}', { date: freeUntil.toLocaleDateString() }) : t('Free for your first 3 months'))
              : t('ModTok keeps {percent}% of each sale', { percent: BRAND_FEE_PERCENT })}
          </Text>
          <Text style={styles.infoText}>
            {inFreePeriod
              ? t('You keep 100% of your prices for 3 months. After that, ModTok keeps {percent}% of the item price.', { percent: BRAND_FEE_PERCENT })
              : t('Buyers pay shipping and Buyer Protection. You get a prepaid label for every order.')}
          </Text>
        </View>
      </View>
      <View style={{ height: 120 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { alignItems: 'center', paddingVertical: Spacing.sm },
  content: { paddingHorizontal: Spacing.base, paddingTop: Spacing.sm },
  title: { fontSize: Typography.fontSize.xl, fontWeight: '800', color: Colors.textPrimary },
  subtitle: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 4, marginBottom: Spacing.base },
  brandHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.xs },
  logo: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  logoEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: Colors.primary },
  logoLink: { fontSize: Typography.fontSize.sm, fontWeight: '600', color: Colors.primary, marginTop: 2 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    paddingVertical: 14,
    marginBottom: Spacing.base,
  },
  primaryBtnText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '700' },
  sectionTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.base, marginBottom: Spacing.sm, textTransform: 'uppercase', letterSpacing: 0.5 },
  clientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    ...Shadows.card,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.lightGray },
  pendingAvatar: { alignItems: 'center', justifyContent: 'center' },
  clientName: { fontSize: Typography.fontSize.base, fontWeight: '600', color: Colors.textPrimary },
  clientMeta: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  smallBtn: { borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: BorderRadius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  smallBtnText: { fontSize: Typography.fontSize.xs, fontWeight: '600', color: Colors.textPrimary },
  iconBtn: { padding: 4 },
  emptyCard: { alignItems: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.xl, gap: Spacing.sm, ...Shadows.card },
  emptyTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary, textAlign: 'center' },
  emptyText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, textAlign: 'center', lineHeight: 19 },
  infoCard: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center', borderWidth: 1, borderColor: Colors.cardBorder, borderStyle: 'dashed', borderRadius: BorderRadius.md, padding: Spacing.md, marginTop: Spacing.base },
  infoTitle: { fontSize: Typography.fontSize.base, fontWeight: '600', color: Colors.textPrimary },
  infoText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  quickRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.base },
  quickBtn: { flex: 1, alignItems: 'center', gap: 6, backgroundColor: Colors.white, borderRadius: BorderRadius.md, paddingVertical: Spacing.md, ...Shadows.card },
  quickText: { fontSize: Typography.fontSize.xs, fontWeight: '600', color: Colors.textPrimary },
  errorText: { color: Colors.primaryDark, textAlign: 'center', marginTop: Spacing.xl },
  setupCard: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center', backgroundColor: '#F9E5E1', borderRadius: BorderRadius.md, padding: Spacing.md, marginBottom: Spacing.base },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  statBox: { flex: 1, alignItems: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.md, paddingVertical: Spacing.md, ...Shadows.card },
  statValue: { fontSize: Typography.fontSize.xl, fontWeight: '800', color: Colors.textPrimary },
  statLabel: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  stockCard: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, marginBottom: Spacing.sm, ...Shadows.card },
  stockHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.xs },
  stockImage: { width: 44, height: 54, borderRadius: BorderRadius.sm, backgroundColor: '#FFFDF9' },
  stockLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  sizeName: { flex: 1, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addSizeLine: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  addSizeText: { color: Colors.primary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  stockSize: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  stepBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: Colors.cardBorder, alignItems: 'center', justifyContent: 'center' },
  stockCount: { minWidth: 30, textAlign: 'center', fontSize: Typography.fontSize.base, fontWeight: '800', color: Colors.textPrimary },
});
