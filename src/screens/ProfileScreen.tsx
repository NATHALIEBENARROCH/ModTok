import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Modal,
  SafeAreaView,
} from 'react-native';
import { Ionicons, Feather } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography, Shadows } from '../theme';
import OutfitMosaic from '../components/OutfitMosaic';
import { SafeAreaView as SafeAreaContextView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { useCloset } from '../context/ClosetContext';
import { ShareStory, useOutfit } from '../context/OutfitContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatMoney } from '../types/marketplace';
import { useAccount } from '../context/AccountContext';
import { FeedPost, avatarFor, personHandle, useSocial } from '../context/SocialContext';
import { useFocusEffect } from '@react-navigation/native';
import ProBadge from '../components/ProBadge';
import { t, tn } from '../i18n';

// Turn on only once Premium is sold through Apple In-App Purchase.
const SHOW_PREMIUM_BANNER = false;

export default function ProfileScreen({ navigation }: { navigation: any }) {
  const { items, totalItems } = useCloset();
  const { outfits, shareStories } = useOutfit();
  const { purchases, sales, listings, myListings } = useMarketplace();
  const { isGuest } = useAccount();
  const [userEmail, setUserEmail] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [viewerStory, setViewerStory] = useState<ShareStory | null>(null);
  const { myProfile, reloadMyProfile, getUserPosts, myUserId } = useSocial();
  const [profileTab, setProfileTab] = useState<'posts' | 'looks'>('posts');
  const [myPosts, setMyPosts] = useState<FeedPost[]>([]);

  // Follower counts and posts change while you use the app; refresh when Profile opens.
  useFocusEffect(useCallback(() => {
    void reloadMyProfile();
    if (!myUserId || isGuest) {
      setMyPosts([]);
      return;
    }
    getUserPosts(myUserId).then(setMyPosts).catch(() => setMyPosts([]));
  }, [getUserPosts, isGuest, myUserId, reloadMyProfile]));

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUserEmail(data.user.email ?? '');
        setUserId(data.user.id);
      }
    });
  }, [isGuest]);

  const username = personHandle(myProfile) || (userEmail ? '@' + userEmail.split('@')[0] : isGuest ? t('Guest') : '@user');
  const displayName = myProfile?.display_name?.trim() || (userEmail ? userEmail.split('@')[0] : isGuest ? t('Guest') : t('ModTok User'));
  const avatarUri = myProfile ? avatarFor(myProfile) : `https://api.dicebear.com/7.x/initials/png?seed=${displayName}`;
  const openFollowList = (type: 'followers' | 'following') => {
    if (isGuest || !userId) {
      navigation.navigate('CreateAccount');
      return;
    }
    navigation.navigate('FollowList', { userId, type, name: displayName });
  };
  const ownStory = useMemo(
    () => shareStories.find((story) => story.user_id === userId) ?? null,
    [shareStories, userId],
  );

  const outfitCards = useMemo(() => outfits.map((outfit) => ({
    outfit,
    lookImage: outfit.look_image_url,
    images: outfit.item_ids
      .map((id) => items.find((item) => item.id === id))
      .map((item) => item?.image_url ?? item?.image)
      .filter((image): image is string => Boolean(image))
      .slice(0, 3),
  })), [items, outfits]);

  const openStoryCreator = () => navigation.navigate('Share', { openStoryCreator: true });

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={{ width: 36 }} />
          <Text style={styles.username}>{username}</Text>
          <TouchableOpacity style={styles.settingsBtn} onPress={() => navigation.navigate('Settings')}>
            <Ionicons name="settings-outline" size={22} color={Colors.black} />
          </TouchableOpacity>
        </View>

        {isGuest && (
          <TouchableOpacity style={styles.guestBanner} onPress={() => navigation.navigate('CreateAccount')} activeOpacity={0.85}>
            <Ionicons name="sparkles-outline" size={20} color={Colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.guestBannerTitle}>{t('You\'re using ModTok as a guest')}</Text>
              <Text style={styles.guestBannerText}>{t('Create a free account to keep your wardrobe safe and to buy, sell and share.')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.mediumGray} />
          </TouchableOpacity>
        )}

        <View style={styles.profileSection}>
          <View style={styles.avatarContainer}>
            <TouchableOpacity
              style={[styles.avatarRing, ownStory && styles.avatarRingActive]}
              onPress={() => ownStory ? setViewerStory(ownStory) : openStoryCreator()}
              activeOpacity={0.84}
            >
              <Image
                source={{ uri: avatarUri }}
                style={styles.avatar}
              />
            </TouchableOpacity>
            <TouchableOpacity style={styles.addStoryBtn} onPress={openStoryCreator} activeOpacity={0.82}>
              <Ionicons name="add" size={17} color={Colors.white} />
            </TouchableOpacity>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.displayName}>{displayName}</Text>
            <ProBadge type={myProfile?.account_type} />
            <Text style={styles.bio}>{myProfile?.bio?.trim() || t('My ModTok wardrobe')}</Text>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statNumber}>{totalItems}</Text>
                <Text style={styles.statLabel}>{t('Items')}</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statNumber}>{outfits.length}</Text>
                <Text style={styles.statLabel}>{t('Outfits')}</Text>
              </View>
              <View style={styles.statDivider} />
              <TouchableOpacity style={styles.stat} onPress={() => openFollowList('followers')}>
                <Text style={styles.statNumber}>{myProfile?.followers ?? 0}</Text>
                <Text style={styles.statLabel}>{t('Followers')}</Text>
              </TouchableOpacity>
              <View style={styles.statDivider} />
              <TouchableOpacity style={styles.stat} onPress={() => openFollowList('following')}>
                <Text style={styles.statNumber}>{myProfile?.following ?? 0}</Text>
                <Text style={styles.statLabel}>{t('Following')}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.editProfileBtn} onPress={() => navigation.navigate('EditProfile')}>
                <Text style={styles.editProfileText}>{t('Edit Profile')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.shareProfileBtn} onPress={() => navigation.navigate('FindPeople')} accessibilityLabel={t('Find people')}>
                <Feather name="user-plus" size={16} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.marketActions}>
          <TouchableOpacity style={styles.marketAction} onPress={() => navigation.navigate('Marketplace')}>
            <Ionicons name="bag-handle-outline" size={20} color={Colors.primary} />
            <Text style={styles.marketActionValue}>{t('Shop')}</Text>
            <Text style={styles.marketActionLabel}>{t('Marketplace')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.marketAction} onPress={() => navigation.navigate('Orders', { initialTab: 'Purchases' })}>
            <Ionicons name="receipt-outline" size={20} color={Colors.primary} />
            <Text style={styles.marketActionValue}>{purchases.length}</Text>
            <Text style={styles.marketActionLabel}>{t('Purchases')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.marketAction} onPress={() => navigation.navigate('Orders', { initialTab: 'Sales' })}>
            <Ionicons name="cube-outline" size={20} color={Colors.primary} />
            <Text style={styles.marketActionValue}>{sales.length}</Text>
            <Text style={styles.marketActionLabel}>{t('Sales')}</Text>
          </TouchableOpacity>
        </View>

        {/* Premium upgrade banner hidden until Premium exists. When added, it must use
            Apple In-App Purchase (App Review Guideline 3.1.1), not Stripe. */}
        {SHOW_PREMIUM_BANNER && (
          <View style={styles.premiumBanner}>
            <Ionicons name="sparkles" size={18} color={Colors.primary} />
            <View style={styles.premiumText}>
              <Text style={styles.premiumTitle}>{t('Upgrade to ModTok Premium')}</Text>
              <Text style={styles.premiumSubtitle}>{t('Unlimited outfits, AI styling, analytics & more')}</Text>
            </View>
            <TouchableOpacity style={styles.premiumBtn}>
              <Text style={styles.premiumBtnText}>{t('Upgrade')}</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.tabSwitch}>
          {([
            { key: 'posts', label: t('Posts'), icon: 'grid-outline' },
            { key: 'looks', label: t('Saved Looks'), icon: 'bookmark-outline' },
          ] as const).map((tab) => {
            const active = profileTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabSwitchItem, active && styles.tabSwitchItemActive]}
                onPress={() => setProfileTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Ionicons name={tab.icon} size={17} color={active ? Colors.textPrimary : Colors.mediumGray} />
                <Text style={[styles.tabSwitchText, active && styles.tabSwitchTextActive]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {profileTab === 'posts' ? (
          myPosts.length === 0 ? (
            <View style={styles.emptyLooks}>
              <Ionicons name="camera-outline" size={32} color={Colors.primary} />
              <Text style={styles.emptyLooksTitle}>{t('Share your first post')}</Text>
              <Text style={styles.emptyLooksText}>{t('Post an outfit, a closet piece or a photo. Your followers will see it in their Feed.')}</Text>
              <TouchableOpacity style={styles.createLookBtn} onPress={() => navigation.navigate(isGuest ? 'CreateAccount' : 'NewPost')}>
                <Text style={styles.createLookBtnText}>{t('New Post')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.postGrid}>
              {myPosts.map((post) => (
                <TouchableOpacity
                  key={post.id}
                  style={styles.postCell}
                  onPress={() => navigation.navigate('PostDetail', { post })}
                  activeOpacity={0.85}
                >
                  {post.kind === 'outfit' && post.image_urls.length > 1 ? (
                    <OutfitMosaic urls={post.image_urls} compact />
                  ) : (
                    <Image source={{ uri: post.image_urls[0] }} style={styles.postImage} resizeMode="cover" />
                  )}
                  {post.kind !== 'outfit' && post.image_urls.length > 1 && (
                    <Ionicons name="copy" size={15} color={Colors.white} style={styles.postMultiIcon} />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )
        ) : outfitCards.length === 0 ? (
          <View style={styles.emptyLooks}>
            <Ionicons name="color-wand-outline" size={32} color={Colors.primary} />
            <Text style={styles.emptyLooksTitle}>{t('Your looks will live here')}</Text>
            <Text style={styles.emptyLooksText}>{t('Create and save an outfit in Style to build your profile gallery.')}</Text>
            <TouchableOpacity style={styles.createLookBtn} onPress={() => navigation.navigate('Style')}>
              <Text style={styles.createLookBtnText}>{t('Create a Look')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.outfitGrid}>
            {outfitCards.map(({ outfit, lookImage, images }) => (
              <TouchableOpacity
                key={outfit.id}
                style={styles.outfitCard}
                onPress={() => navigation.navigate('OutfitDetail', { outfit })}
                activeOpacity={0.86}
              >
                <View style={styles.outfitPreview}>
                  {lookImage ? (
                    <Image source={{ uri: lookImage }} style={styles.outfitLookImage} resizeMode="contain" />
                  ) : images.length > 0 ? (
                    images.map((image, index) => (
                      <Image key={`${outfit.id}-${index}`} source={{ uri: image }} style={styles.outfitImage} resizeMode="contain" />
                    ))
                  ) : (
                    <Ionicons name="shirt-outline" size={30} color={Colors.mediumGray} />
                  )}
                </View>
                <View style={styles.outfitCardInfo}>
                  <Text style={styles.outfitName} numberOfLines={1}>{outfit.name}</Text>
                  <Text style={styles.outfitMeta}>{tn(outfit.item_ids.length, '{n} item', '{n} items')}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <View style={{ height: 110 }} />
      </ScrollView>

      <Modal visible={Boolean(viewerStory)} animationType="fade" onRequestClose={() => setViewerStory(null)}>
        <View style={styles.storyViewerRoot}>
          <SafeAreaContextView style={styles.storyViewerSafeArea} edges={['top', 'bottom']}>
            <View style={styles.storyViewerIdentity}>
              <View style={styles.storyMiniRing}>
                <Image source={{ uri: avatarUri }} style={styles.storyMiniAvatar} />
              </View>
              <Text style={styles.storyViewerName}>{t('Your Story')}</Text>
            </View>
            <View style={styles.storyViewerContent}>
              <View style={styles.storyGrid}>
                {viewerStory && viewerStory.image_urls.length === 1 ? (
                  <Image source={{ uri: viewerStory.image_urls[0] }} style={styles.storyImage} resizeMode="contain" />
                ) : viewerStory ? (
                  <OutfitMosaic urls={viewerStory.image_urls} />
                ) : null}
              </View>
              {!!viewerStory?.caption && <Text style={styles.storyCaption}>{viewerStory.caption}</Text>}
              {!!viewerStory?.tagged_item_name && (
                <TouchableOpacity
                  style={styles.storyTag}
                  disabled={!viewerStory.tagged_listing_id}
                  onPress={() => {
                    if (!viewerStory.tagged_listing_id) return;
                    const listingId = viewerStory.tagged_listing_id;
                    setViewerStory(null);
                    navigation.navigate('ProductDetail', { listingId });
                  }}
                >
                  <Ionicons name="pricetag" size={16} color={Colors.primary} />
                  <Text style={styles.storyTagText}>{viewerStory.tagged_item_name}{viewerStory.tagged_item_price ? ` · ${formatMoney(Math.round(viewerStory.tagged_item_price * 100), [...listings, ...myListings].find((item) => item.id === viewerStory.tagged_listing_id)?.currency ?? 'usd')}` : ''}</Text>
                  {!!viewerStory.tagged_listing_id && <Ionicons name="chevron-forward" size={16} color={Colors.primary} />}
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.storyViewerFooter}>
              <TouchableOpacity style={styles.closeStoryButton} onPress={() => setViewerStory(null)}>
                <Ionicons name="close" size={19} color={Colors.white} />
                <Text style={styles.closeStoryText}>{t('Close')}</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaContextView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  guestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.base,
    marginHorizontal: Spacing.base,
    marginBottom: Spacing.base,
  },
  guestBannerTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  guestBannerText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 2, lineHeight: 18 },
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  username: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary },
  settingsBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  profileSection: { flexDirection: 'row', paddingHorizontal: Spacing.base, paddingBottom: Spacing.base, gap: Spacing.base },
  avatarContainer: { position: 'relative' },
  avatarRing: { width: 86, height: 86, borderRadius: 43, borderWidth: 2, borderColor: Colors.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.white },
  avatarRingActive: { borderWidth: 3, borderColor: Colors.primary },
  avatar: { width: 76, height: 76, borderRadius: 38 },
  addStoryBtn: { position: 'absolute', right: -2, bottom: 1, width: 27, height: 27, borderRadius: 14, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Colors.white },
  profileInfo: { flex: 1 },
  displayName: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary, marginBottom: 2 },
  bio: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginBottom: Spacing.sm, lineHeight: 18 },
  statsRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm },
  stat: { flex: 1, alignItems: 'center' },
  statNumber: { fontSize: Typography.fontSize.base, fontWeight: '800', color: Colors.textPrimary },
  statLabel: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginTop: 1 },
  statDivider: { width: 1, height: 24, backgroundColor: Colors.cardBorder },
  actionRow: { flexDirection: 'row', gap: Spacing.sm },
  editProfileBtn: { flex: 1, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder, paddingVertical: 7, alignItems: 'center', backgroundColor: Colors.white },
  editProfileText: { fontSize: Typography.fontSize.sm, fontWeight: '600', color: Colors.textPrimary },
  shareProfileBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: Colors.cardBorder, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.white },
  marketActions: { flexDirection: 'row', gap: Spacing.sm, marginHorizontal: Spacing.base, marginBottom: Spacing.md },
  marketAction: { flex: 1, minHeight: 78, alignItems: 'center', justifyContent: 'center', padding: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  marketActionValue: { marginTop: 3, color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  marketActionLabel: { marginTop: 1, color: Colors.textSecondary, fontSize: 10, fontWeight: '600' },
  premiumBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, marginHorizontal: Spacing.base, borderRadius: BorderRadius.lg, padding: Spacing.md, marginBottom: Spacing.lg, borderWidth: 1, borderColor: Colors.primaryLight, gap: Spacing.sm },
  premiumText: { flex: 1 },
  premiumTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textPrimary },
  premiumSubtitle: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary },
  premiumBtn: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  premiumBtnText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.xs },
  tabSwitch: { flexDirection: 'row', marginHorizontal: Spacing.base, marginBottom: Spacing.md, padding: 3, borderRadius: BorderRadius.pill, backgroundColor: Colors.lightGray },
  tabSwitchItem: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: BorderRadius.pill },
  tabSwitchItemActive: { backgroundColor: Colors.white, ...Shadows.card },
  tabSwitchText: { color: Colors.mediumGray, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  tabSwitchTextActive: { color: Colors.textPrimary, fontWeight: '800' },
  postGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 2, paddingHorizontal: Spacing.base },
  postCell: { width: '32.9%' as any, aspectRatio: 0.8, overflow: 'hidden', borderRadius: 4, backgroundColor: '#FFFDF9' },
  postImage: { width: '100%', height: '100%' },
  postMultiIcon: { position: 'absolute', top: 6, right: 6 },
  looksHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.base, marginBottom: Spacing.sm },
  looksTitle: { fontSize: Typography.fontSize.base, fontWeight: '800', color: Colors.textPrimary },
  outfitGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingHorizontal: Spacing.base },
  outfitCard: { width: '48.5%' as any, overflow: 'hidden', backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: BorderRadius.md },
  outfitPreview: { height: 224, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, backgroundColor: '#FFFDF9' },
  outfitImage: { flex: 1, height: '100%', backgroundColor: '#FFFDF9' },
  outfitLookImage: { width: '100%', height: '100%', backgroundColor: '#FFFDF9' },
  outfitCardInfo: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  outfitName: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  outfitMeta: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.xs },
  emptyLooks: { marginHorizontal: Spacing.base, padding: Spacing.xl, alignItems: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  emptyLooksTitle: { marginTop: Spacing.sm, color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  emptyLooksText: { marginTop: Spacing.xs, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, textAlign: 'center', lineHeight: 20 },
  createLookBtn: { marginTop: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  createLookBtnText: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  storyViewerRoot: { flex: 1, backgroundColor: Colors.black },
  storyViewerSafeArea: { flex: 1 },
  storyViewerIdentity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingTop: Spacing.sm },
  storyMiniRing: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: Colors.primary, overflow: 'hidden' },
  storyMiniAvatar: { width: '100%', height: '100%' },
  storyViewerName: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  storyViewerContent: { flex: 1, justifyContent: 'center', padding: Spacing.base },
  storyGrid: { width: '100%', aspectRatio: 0.75, borderRadius: BorderRadius.lg, overflow: 'hidden', backgroundColor: '#1D1D1D' },
  storyImage: { width: '100%', height: '100%' },
  storyCaption: { marginTop: Spacing.base, color: Colors.white, fontSize: Typography.fontSize.base, lineHeight: 22, fontWeight: '600' },
  storyTag: { alignSelf: 'flex-start', marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: Colors.white, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill },
  storyTagText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  storyViewerFooter: { paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base },
  closeStoryButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill },
  closeStoryText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
