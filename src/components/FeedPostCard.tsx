import React, { useRef, useState } from 'react';
import {
  Alert,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions,
} from 'react-native';
import AppModal from './AppModal';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Colors, Spacing, Typography, BorderRadius } from '../theme';
import { FeedPost, avatarFor, personHandle, personName, timeAgo, useSocial } from '../context/SocialContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { useAccount } from '../context/AccountContext';
import OutfitMosaic, { isLook } from './OutfitMosaic';
import FollowButton from './FollowButton';
import { t, tn } from '../i18n';
import { openShareBar } from '../lib/shareBar';
import { profileLink } from '../lib/proClients';
import { useCurrency } from '../lib/currency';

const MAX_APP_WIDTH = 430;

type Props = {
  post: FeedPost;
  /** Called after the post changes (like) or is removed, for screens that keep their own copy. */
  onChange?: (post: FeedPost | null) => void;
};

export default function FeedPostCard({ post, onChange }: Props) {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const imageWidth = Math.min(width, MAX_APP_WIDTH);
  const { myUserId, toggleLike, deletePost, reportPost, unfollow, isFollowing, refreshFeed } = useSocial();
  const { blockSeller, listings, myListings } = useMarketplace();
  const { show } = useCurrency();
  const { isGuest } = useAccount();
  const [current, setCurrent] = useState(post);
  const [page, setPage] = useState(0);
  const [heartVisible, setHeartVisible] = useState(false);
  const lastTap = useRef(0);
  const own = current.user_id === myUserId;
  // Like Instagram: a Follow button next to people you don't follow yet. It stays after you tap
  // it (showing "Following") so the post doesn't jump.
  const [offerFollow, setOfferFollow] = useState(false);
  React.useEffect(() => {
    if (myUserId && !own && !isFollowing(current.user_id)) setOfferFollow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myUserId, own, current.user_id]);

  React.useEffect(() => setCurrent(post), [post]);

  const openProfile = () => navigation.navigate('UserProfile', { userId: current.user_id });

  const like = async (forceOn = false) => {
    if (isGuest) {
      navigation.navigate('CreateAccount');
      return;
    }
    if (forceOn && current.liked_by_me) return;
    try {
      const updated = await toggleLike(current);
      setCurrent(updated);
      onChange?.(updated);
    } catch (error: any) {
      Alert.alert(t('Could not update like'), error?.message ?? t('Please try again.'));
    }
  };

  // Outfit posts: one tap shows what the look is made of; two taps like it.
  const [piecesVisible, setPiecesVisible] = useState(false);
  const singleTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pieceUrls = current.image_urls.filter((url) => !isLook(url));
  const isOutfitPost = current.kind === 'outfit' && (!!current.outfit_id || pieceUrls.length > 0);
  const openPieces = () => {
    if (own && current.outfit_id) {
      navigation.navigate('OutfitDetail', { outfitId: current.outfit_id });
    } else if (pieceUrls.length > 0) {
      setPiecesVisible(true);
    }
  };

  const onImageTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (singleTapTimer.current) clearTimeout(singleTapTimer.current);
      singleTapTimer.current = null;
      setHeartVisible(true);
      setTimeout(() => setHeartVisible(false), 650);
      void like(true);
    } else if (isOutfitPost) {
      singleTapTimer.current = setTimeout(() => {
        singleTapTimer.current = null;
        openPieces();
      }, 300);
    }
    lastTap.current = now;
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / imageWidth);
    if (next !== page) setPage(next);
  };

  const showOptions = () => {
    if (own) {
      Alert.alert(t('Your post'), undefined, [
        {
          text: t('Delete post'),
          style: 'destructive',
          onPress: () => Alert.alert(t('Delete this post?'), t('It will be removed from your profile and from your followers’ feeds.'), [
            { text: t('Cancel'), style: 'cancel' },
            {
              text: t('Delete'),
              style: 'destructive',
              onPress: async () => {
                try {
                  await deletePost(current.id);
                  onChange?.(null);
                } catch (error: any) {
                  Alert.alert(t('Could not delete post'), error?.message ?? t('Please try again.'));
                }
              },
            },
          ]),
        },
        { text: t('Cancel'), style: 'cancel' },
      ]);
      return;
    }
    const report = () => {
      const submit = async (reason: string) => {
        try {
          await reportPost(current.id, reason);
          Alert.alert(t('Report received'), t('Thank you. ModTok will review this post.'));
        } catch (error: any) {
          Alert.alert(t('Could not report post'), error?.message ?? t('Please try again.'));
        }
      };
      Alert.alert(t('Report this post'), t('Why are you reporting it?'), [
        { text: t('Spam'), onPress: () => submit('spam') },
        { text: t('Harassment'), onPress: () => submit('harassment') },
        { text: t('Inappropriate'), onPress: () => submit('inappropriate') },
        { text: t('Cancel'), style: 'cancel' },
      ]);
    };
    const options: any[] = [{ text: t('Report post'), onPress: report }];
    if (isFollowing(current.user_id)) {
      options.push({
        text: t('Unfollow {name}', { name: personName(current) }),
        onPress: async () => {
          try {
            await unfollow(current.user_id);
          } catch (error: any) {
            Alert.alert(t('Could not unfollow'), error?.message ?? t('Please try again.'));
          }
        },
      });
    }
    options.push({
      text: t('Block this user'),
      style: 'destructive',
      onPress: () => Alert.alert(t('Block this user?'), t('Their posts, stories and listings will no longer appear for you, and you will stop following each other.'), [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t('Block'),
          style: 'destructive',
          onPress: async () => {
            try {
              await blockSeller(current.user_id);
              await refreshFeed();
              onChange?.(null);
            } catch (error: any) {
              Alert.alert(t('Could not block user'), error?.message ?? t('Please try again.'));
            }
          },
        },
      ]),
    });
    options.push({ text: t('Cancel'), style: 'cancel' });
    Alert.alert(t('Post options'), undefined, options);
  };

  const openComments = (focusInput = false) => {
    navigation.navigate('Comments', { post: current, focusInput });
  };

  // A saved outfit made of separate pieces shows them together, not one per swipe.
  const isMosaic = current.kind === 'outfit' && current.image_urls.length > 1;
  const pages = isMosaic ? 1 : current.image_urls.length;

  const listingActive = current.tagged_listing_id && current.listing_status === 'active';

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.identity} onPress={openProfile} activeOpacity={0.8}>
          <Image source={{ uri: avatarFor(current) }} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{personName(current)}</Text>
            <Text style={styles.meta}>{timeAgo(current.created_at)}</Text>
          </View>
        </TouchableOpacity>
        {offerFollow && !own && <FollowButton userId={current.user_id} compact style={styles.followButton} />}
        <TouchableOpacity style={styles.iconButton} onPress={showOptions} accessibilityLabel={t('Post options')}>
          <Ionicons name="ellipsis-horizontal" size={20} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      <TouchableWithoutFeedback onPress={onImageTap}>
        <View>
          {isMosaic ? (
            <OutfitMosaic urls={current.image_urls} style={{ width: imageWidth, height: imageWidth * 1.15 }} />
          ) : (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            style={{ width: imageWidth }}
          >
            {current.image_urls.map((url, index) => (
              <Image
                key={`${current.id}-${index}`}
                source={{ uri: url }}
                style={[styles.image, { width: imageWidth, height: imageWidth * 1.15 }]}
                resizeMode="contain"
              />
            ))}
          </ScrollView>
          )}
          {heartVisible && (
            <View style={styles.heartOverlay} pointerEvents="none">
              <Ionicons name="heart" size={96} color={Colors.white} />
            </View>
          )}
          {pages > 1 && (
            <View style={styles.pageBadge}>
              <Text style={styles.pageBadgeText}>{page + 1}/{current.image_urls.length}</Text>
            </View>
          )}
        </View>
      </TouchableWithoutFeedback>

      {isOutfitPost && (own && current.outfit_id || pieceUrls.length > 0) && (
        <TouchableOpacity style={styles.piecesChip} onPress={openPieces} activeOpacity={0.85}>
          <Ionicons name="shirt-outline" size={16} color={Colors.primary} />
          <Text style={styles.piecesChipText}>
            {own && current.outfit_id ? t('See the whole outfit') : tn(pieceUrls.length, 'See the {n} piece', 'See the {n} pieces')}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.primary} />
        </TouchableOpacity>
      )}

      <AppModal visible={piecesVisible} animationType="slide" presentationStyle="pageSheet" padTop onRequestClose={() => setPiecesVisible(false)}>
        <View style={styles.piecesSheet}>
          <View style={styles.piecesHeader}>
            <Text style={styles.piecesTitle}>{t('What {name} is wearing', { name: personName(current) })}</Text>
            <TouchableOpacity onPress={() => setPiecesVisible(false)} style={styles.iconButton} accessibilityLabel={t('Close')}>
              <Ionicons name="close" size={24} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.piecesGrid}>
            {pieceUrls.map((url, index) => (
              <View key={`${current.id}-piece-${index}`} style={styles.pieceTile}>
                <Image source={{ uri: url }} style={styles.pieceImage} resizeMode="contain" />
              </View>
            ))}
          </ScrollView>
        </View>
      </AppModal>

      <View style={styles.actions}>
        <TouchableOpacity onPress={() => like()} style={styles.iconButton} accessibilityLabel={current.liked_by_me ? t('Unlike') : t('Like')}>
          <Ionicons name={current.liked_by_me ? 'heart' : 'heart-outline'} size={27} color={current.liked_by_me ? Colors.primary : Colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => openComments(true)} style={styles.iconButton} accessibilityLabel={t('Comment')}>
          <Ionicons name="chatbubble-outline" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => openShareBar({
            message: own
              ? t('My look on ModTok')
              : t('Look at this from {name} on ModTok', { name: personHandle(current) || personName(current) }),
            link: profileLink(current.user_id),
            image: current.image_urls[0] ?? null,
            onSharePicture: current.image_urls.length
              ? (app) => navigation.navigate('InstagramShare', {
                  app,
                  urls: current.image_urls,
                  credit: personHandle(current) || personName(current),
                })
              : undefined,
          })}
          style={styles.iconButton}
          accessibilityLabel={t('Share')}
        >
          <Ionicons name="paper-plane-outline" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        {pages > 1 && (
          <View style={styles.dots}>
            {current.image_urls.map((_, index) => (
              <View key={index} style={[styles.dot, index === page && styles.dotActive]} />
            ))}
          </View>
        )}
        <View style={{ flex: 1 }} />
        {listingActive && (
          <TouchableOpacity
            style={styles.shopChip}
            onPress={() => navigation.navigate('ProductDetail', { listingId: current.tagged_listing_id })}
          >
            <Ionicons name="pricetag" size={14} color={Colors.primary} />
            <Text style={styles.shopChipText} numberOfLines={1}>
              {current.listing_title}{current.listing_price_cents != null ? ` · ${show(current.listing_price_cents, [...listings, ...myListings].find((item) => item.id === current.tagged_listing_id)?.currency ?? 'usd')}` : ''}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.body}>
        {current.likes_count > 0 && (
          <Text style={styles.likes}>{tn(current.likes_count, '{n} like', '{n} likes')}</Text>
        )}
        {!!current.caption && (
          <Text style={styles.caption}>
            <Text style={styles.captionName} onPress={openProfile}>{personName(current)} </Text>
            {current.caption}
          </Text>
        )}
        {current.comments_count > 0 ? (
          <TouchableOpacity onPress={() => openComments(false)} accessibilityRole="button">
            <Text style={styles.viewComments}>
              {current.comments_count === 1 ? t('View 1 comment') : t('View all {comments_count} comments', { comments_count: current.comments_count })}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={() => openComments(true)} accessibilityRole="button">
            <Text style={styles.viewComments}>{t('Add a comment…')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  piecesChip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: Spacing.sm, marginLeft: Spacing.base, paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.primary },
  piecesChipText: { color: Colors.primary, fontWeight: '800', fontSize: Typography.fontSize.sm },
  piecesSheet: { flex: 1, backgroundColor: Colors.background },
  piecesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.md },
  piecesTitle: { flex: 1, fontSize: Typography.fontSize.md, fontWeight: '800', color: Colors.textPrimary },
  piecesGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: Spacing.sm, paddingBottom: Spacing.xxl },
  pieceTile: { width: '50%', aspectRatio: 0.8, padding: Spacing.xs },
  pieceImage: { width: '100%', height: '100%', backgroundColor: Colors.white, borderRadius: BorderRadius.md },
  followButton: { minWidth: 84, minHeight: 30, marginRight: Spacing.xs },
  card: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder, paddingBottom: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.cardBorder },
  name: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  meta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 1 },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  image: { backgroundColor: '#FFFDF9' },
  heartOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', opacity: 0.92 },
  pageBadge: { position: 'absolute', top: Spacing.md, right: Spacing.md, backgroundColor: 'rgba(26,26,26,0.7)', borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.sm, paddingVertical: 3 },
  pageBadgeText: { color: Colors.white, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.xs, paddingTop: Spacing.xs, gap: Spacing.xs },
  dots: { flexDirection: 'row', gap: 4, marginLeft: Spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.lightGray },
  dotActive: { backgroundColor: Colors.primary },
  shopChip: { maxWidth: '62%', flexDirection: 'row', alignItems: 'center', gap: 5, marginRight: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.primaryLight, backgroundColor: '#FFF6F4' },
  shopChipText: { flexShrink: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '800' },
  body: { paddingHorizontal: Spacing.md, gap: 3 },
  likes: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  caption: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  captionName: { fontWeight: '800' },
  viewComments: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, paddingVertical: 2 },
});
