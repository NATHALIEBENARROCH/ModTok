import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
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
import AppModal from '../components/AppModal';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { ShareStory, useOutfit } from '../context/OutfitContext';
import FollowButton from '../components/FollowButton';
import OutfitMosaic, { markLook } from '../components/OutfitMosaic';
import { useCloset } from '../context/ClosetContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatMoney } from '../types/marketplace';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { askForPushIfNeeded } from '../lib/pushNotifications';
import { PersonSummary, personName, useSocial } from '../context/SocialContext';
import DailyLookFeed from '../components/DailyLookFeed';
import FeedPostCard from '../components/FeedPostCard';
import PersonRow from '../components/PersonRow';
import { t, tn } from '../i18n';
import { useCurrency } from '../lib/currency';

function storyCover(story: ShareStory) {
  return story.image_urls?.[0] ?? '';
}

function displayName(story: ShareStory, own: boolean) {
  if (own) return t('Your Story');
  return t('Style story');
}

export default function ShareScreen({ route }: { route?: any }) {
  const navigation = useNavigation<any>();
  const { outfits, shareStories, createShareStory, loadShareStories } = useOutfit();
  const { items } = useCloset();
  const { myListings, blockSeller, listings } = useMarketplace();
  const { show } = useCurrency();
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [creatorVisible, setCreatorVisible] = useState(false);
  const [viewerStory, setViewerStory] = useState<ShareStory | null>(null);
  const [selectedOutfitId, setSelectedOutfitId] = useState<string | null>(null);
  const [taggedItemId, setTaggedItemId] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [sharing, setSharing] = useState(false);
  const {
    feed, feedLoading, feedRefreshing, followingIds, setupMissing, feedMode, setFeedMode,
    refreshFeed, loadMoreFeed, searchPeople, unreadCount, refreshUnread, createPost,
  } = useSocial();
  // A story disappears after 24 hours; also posting it keeps it on your profile and in the Feed.
  const [alsoPost, setAlsoPost] = useState(true);
  const [suggestions, setSuggestions] = useState<PersonSummary[]>([]);
  const [storyPeople, setStoryPeople] = useState<Record<string, { display_name: string | null; username: string | null }>>({});

  // Refresh the feed and stories each time the tab opens.
  useFocusEffect(useCallback(() => {
    void refreshFeed();
    void refreshUnread();
    void loadShareStories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []));

  // Ask once for phone alerts the first time someone opens the Feed.
  useEffect(() => {
    void askForPushIfNeeded();
  }, []);

  // Suggest people to follow when the feed is empty.
  useEffect(() => {
    if (feedLoading || feed.length > 0 || setupMissing) return;
    let active = true;
    searchPeople('').then((people) => { if (active) setSuggestions(people); }).catch(() => {});
    return () => { active = false; };
  }, [feed.length, feedLoading, followingIds, searchPeople, setupMissing]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setCurrentUserId(data.user?.id ?? null);
    });
    return () => { active = false; };
  }, []);

  const latestStoriesByUser = useMemo(() => {
    const seen = new Set<string>();
    return shareStories.filter((story) => {
      if (seen.has(story.user_id)) return false;
      seen.add(story.user_id);
      return true;
    });
  }, [shareStories]);

  const ownStory = latestStoriesByUser.find((story) => story.user_id === currentUserId) ?? null;
  const communityStories = latestStoriesByUser.filter((story) => story.user_id !== currentUserId);
  // Stories from people you follow come first, like Instagram.
  const orderedCommunityStories = useMemo(() => [
    ...communityStories.filter((story) => followingIds.has(story.user_id)),
    ...communityStories.filter((story) => !followingIds.has(story.user_id)),
  ], [communityStories, followingIds]);

  // Show people's names on their stories.
  useEffect(() => {
    const ids = Array.from(new Set(communityStories.map((story) => story.user_id))).filter((id) => !storyPeople[id]);
    if (ids.length === 0) return;
    supabase.from('profiles').select('id, display_name, username').in('id', ids).then(({ data }) => {
      if (!data) return;
      setStoryPeople((previous) => {
        const next = { ...previous };
        data.forEach((row: any) => { next[row.id] = { display_name: row.display_name, username: row.username }; });
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityStories]);
  const listedItems = myListings.filter((listing) => listing.status === 'active');
  const selectedOutfit = outfits.find((outfit) => outfit.id === selectedOutfitId) ?? null;
  const selectedOutfitItems = selectedOutfit
    ? selectedOutfit.item_ids.map((id) => items.find((item) => item.id === id)).filter(Boolean)
    : [];

  const resetCreator = () => {
    setCreatorVisible(false);
    setSelectedOutfitId(null);
    setTaggedItemId(null);
    setCaption('');
  };

  const openCreator = (outfitId?: string) => {
    setSelectedOutfitId(outfitId ?? outfits[0]?.id ?? null);
    setTaggedItemId(null);
    setCaption('');
    setCreatorVisible(true);
  };

  const reportStory = (story: ShareStory) => {
    const submit = async (reason: string) => {
      if (!currentUserId) return;
      try {
        const { error } = await supabase.from('marketplace_reports').insert({
          reporter_id: currentUserId,
          target_type: 'story',
          target_id: story.id,
          reason,
        });
        if (error) throw error;
        Alert.alert(t('Report received'), t('Thank you. ModTok will review this story.'));
      } catch (error: any) {
        Alert.alert(t('Could not report story'), error?.message ?? t('Please try again.'));
      }
    };
    Alert.alert(t('Report this story'), t('Why are you reporting it?'), [
      { text: t('Spam'), onPress: () => submit('spam') },
      { text: t('Harassment'), onPress: () => submit('harassment') },
      { text: t('Inappropriate'), onPress: () => submit('inappropriate') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const showStoryOptions = (story: ShareStory) => {
    Alert.alert(t('Story options'), undefined, [
      { text: t('Report story'), onPress: () => reportStory(story) },
      {
        text: t('Block this user'),
        style: 'destructive',
        onPress: () => Alert.alert(t('Block this user?'), t('Their stories and listings will no longer appear for you.'), [
          { text: t('Cancel'), style: 'cancel' },
          {
            text: t('Block'),
            style: 'destructive',
            onPress: async () => {
              try {
                await blockSeller(story.user_id);
                setViewerStory(null);
                await loadShareStories();
              } catch (error: any) {
                Alert.alert(t('Could not block user'), error?.message ?? t('Please try again.'));
              }
            },
          },
        ]),
      },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  // Just posted: show the For you feed from the top, where the new post is.
  const feedListRef = useRef<FlatList<any>>(null);
  useEffect(() => {
    if (!route?.params?.justPosted) return;
    setFeedMode('forYou');
    void refreshFeed();
    requestAnimationFrame(() => feedListRef.current?.scrollToOffset({ offset: 0, animated: true }));
    navigation.setParams({ justPosted: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.params?.justPosted]);

  useEffect(() => {
    if (route?.params?.openStoryCreator) {
      openCreator(route?.params?.storyOutfitId);
      navigation.setParams({ openStoryCreator: undefined, storyOutfitId: undefined });
    }
  }, [route?.params?.openStoryCreator]);

  const shareStory = async () => {
    if (!selectedOutfit) {
      Alert.alert(t('Choose a saved outfit'), t('Save an outfit in Style first, then come back to share it as a story.'));
      return;
    }
    // You wearing it first (if there's a photo), then every piece of the outfit.
    const pieceUrls = selectedOutfitItems
      .map((item) => item?.image_url ?? item?.image)
      .filter((url): url is string => Boolean(url));
    const imageUrls = selectedOutfit.look_image_url
      ? [markLook(selectedOutfit.look_image_url), ...pieceUrls]
      : pieceUrls;
    if (imageUrls.length === 0) {
      Alert.alert(t('No outfit photos'), t('This outfit needs at least one wardrobe photo before it can become a story.'));
      return;
    }
    const taggedItem = listedItems.find((item) => item.id === taggedItemId);
    setSharing(true);
    try {
      const created = await createShareStory({
        outfit_id: selectedOutfit.id,
        caption: caption.trim(),
        image_urls: imageUrls,
        tagged_item_id: taggedItem?.closet_item_id ?? null,
        tagged_listing_id: taggedItem?.id ?? null,
        tagged_item_name: taggedItem?.title ?? null,
        tagged_item_price: taggedItem ? taggedItem.price_cents / 100 : null,
      });
      if (!created) {
        Alert.alert(t('Could not share story'), t('Please sign in and try again.'));
        return;
      }
      if (alsoPost) {
        try {
          await createPost({
            kind: 'outfit',
            caption: caption.trim(),
            image_urls: imageUrls.slice(0, 10),
            outfit_id: selectedOutfit.id,
            tagged_listing_id: taggedItem?.id ?? null,
          });
          void refreshFeed();
        } catch (postError: any) {
          Alert.alert(t('Story shared'), t('But it could not be posted to your Feed: {message}', { message: postError?.message ?? 'please try again.' }));
        }
      }
      resetCreator();
      setViewerStory(created);
    } catch (error) {
      Alert.alert(t('Could not share story'), t('Run the Share Stories setup in Supabase, then try again.'));
      console.error('share story error:', error);
    } finally {
      setSharing(false);
    }
  };

  const openNewMenu = () => {
    Alert.alert(t('Create'), undefined, [
      { text: t('New post'), onPress: () => navigation.navigate('NewPost') },
      { text: t('Add to your story (24 hours)'), onPress: openCreator },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const storyName = (story: ShareStory) => {
    if (story.user_id === currentUserId) return t('Your Story');
    const person = storyPeople[story.user_id];
    return person ? personName(person) : displayName(story, false);
  };

  const storiesHeader = (
    <View>
      <View style={styles.storySection}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storyRow}>
          <View style={styles.ownStoryWrap}>
            <TouchableOpacity
              style={styles.storyItem}
              onPress={() => ownStory ? setViewerStory(ownStory) : openCreator()}
              activeOpacity={0.82}
            >
              <View style={[styles.storyRing, !ownStory && styles.storyRingEmpty]}>
                {ownStory ? (
                  <Image source={{ uri: storyCover(ownStory) }} style={styles.storyAvatar} />
                ) : (
                  <Ionicons name="person-outline" size={25} color={Colors.primary} />
                )}
              </View>
              <Text style={styles.storyLabel}>{t('Your Story')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.addStoryBadge} onPress={() => openCreator()} activeOpacity={0.8}>
              <Ionicons name="add" size={16} color={Colors.white} />
            </TouchableOpacity>
          </View>

          {orderedCommunityStories.map((story) => (
            <TouchableOpacity key={story.id} style={styles.storyItem} onPress={() => setViewerStory(story)} activeOpacity={0.82}>
              <View style={styles.storyRing}>
                {storyCover(story) ? (
                  <Image source={{ uri: storyCover(story) }} style={styles.storyAvatar} />
                ) : (
                  <Ionicons name="shirt-outline" size={25} color={Colors.primary} />
                )}
              </View>
              <Text style={styles.storyLabel} numberOfLines={1}>{storyName(story)}</Text>
            </TouchableOpacity>
          ))}

          {/* Follow more people to see their stories here. */}
          <TouchableOpacity style={styles.storyItem} onPress={() => navigation.navigate('FindPeople')} activeOpacity={0.82} accessibilityLabel={t('Find people to follow')}>
            <View style={[styles.storyRing, styles.storyRingEmpty]}>
              <Ionicons name="person-add-outline" size={24} color={Colors.primary} />
            </View>
            <Text style={styles.storyLabel} numberOfLines={1}>{t('Find people')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
      <View style={styles.feedTabs}>
        {([['forYou', t('For you')], ['following', t('Following')]] as const).map(([mode, label]) => (
          <TouchableOpacity
            key={mode}
            style={[styles.feedTab, feedMode === mode && styles.feedTabActive]}
            onPress={() => setFeedMode(mode)}
            accessibilityRole="tab"
            accessibilityState={{ selected: feedMode === mode }}
          >
            <Text style={[styles.feedTabText, feedMode === mode && styles.feedTabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {feedMode === 'forYou' && <DailyLookFeed refreshing={feedRefreshing} />}
      {setupMissing && (
        <View style={styles.noticeCard}>
          <Ionicons name="construct-outline" size={20} color={Colors.primary} />
          <Text style={styles.noticeText}>{t('The feed is almost ready. Run supabase/v1_2_follow_and_feed.sql in Supabase to turn on following and posts.')}</Text>
        </View>
      )}
    </View>
  );

  const emptyFeed = feedLoading ? (
    <View style={styles.feedLoading}><ActivityIndicator color={Colors.primary} /></View>
  ) : (
    <View style={styles.emptyFeed}>
      <View style={styles.emptyIconCircle}>
        <Ionicons name="people-outline" size={36} color={Colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{feedMode === 'following' && followingIds.size === 0 ? t('Follow people you love') : t('No posts yet')}</Text>
      <Text style={styles.emptyText}>
        {feedMode === 'forYou'
          ? t('Be the first to post: share an outfit or a closet find.')
          : followingIds.size === 0
          ? t('When you follow people, their outfits and closet finds show up here. You can also post your own looks.')
          : t('The people you follow haven’t posted yet. Be the first: share an outfit or a closet find.')}
      </Text>
      <View style={styles.emptyButtons}>
        <TouchableOpacity style={styles.createStoryButton} onPress={() => navigation.navigate('FindPeople')}>
          <Ionicons name="person-add-outline" size={18} color={Colors.white} />
          <Text style={styles.createStoryText}>{t('Find people')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.outlineButton} onPress={() => navigation.navigate('NewPost')}>
          <Ionicons name="add" size={19} color={Colors.textPrimary} />
          <Text style={styles.outlineButtonText}>{t('New post')}</Text>
        </TouchableOpacity>
      </View>
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          <Text style={styles.suggestionsTitle}>{t('Suggested for you')}</Text>
          {suggestions.slice(0, 5).map((person) => (
            <PersonRow key={person.id} person={person} onPress={() => navigation.navigate('UserProfile', { userId: person.id })} />
          ))}
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.navigate('FindPeople')} accessibilityLabel={t('Find people')}>
          <Ionicons name="person-add-outline" size={22} color={Colors.black} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('Feed')}</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.navigate('Activity')} accessibilityLabel={unreadCount > 0 ? t('Activity, {unreadCount} new', { unreadCount: unreadCount }) : t('Activity')}>
            <Ionicons name="notifications-outline" size={23} color={Colors.black} />
            {unreadCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn} onPress={openNewMenu} accessibilityLabel={t('Create a post or story')}>
            <Ionicons name="add-circle-outline" size={25} color={Colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        ref={feedListRef}
        data={feed}
        keyExtractor={(post) => post.id}
        ListHeaderComponent={storiesHeader}
        renderItem={({ item }) => <FeedPostCard post={item} />}
        ListEmptyComponent={emptyFeed}
        onEndReached={() => { void loadMoreFeed(); }}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl
            refreshing={feedRefreshing && !feedLoading}
            onRefresh={() => { void refreshFeed(); void loadShareStories(); }}
            tintColor={Colors.primary}
          />
        }
        ListFooterComponent={<View style={{ height: 114 }} />}
        showsVerticalScrollIndicator={false}
      />

      <AppModal visible={creatorVisible} animationType="slide" onRequestClose={resetCreator}>
        <SafeAreaView style={styles.modalSafeArea}>
          <KeyboardAvoidingView style={styles.creatorKeyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.creatorHeader}>
              <Text style={styles.creatorTitle}>{t('Add Story')}</Text>
            </View>
            <ScrollView contentContainerStyle={styles.creatorContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.fieldLabel}>{t('CHOOSE A SAVED OUTFIT')}</Text>
              {outfits.length === 0 ? (
                <View style={styles.noOutfitsCard}>
                  <Ionicons name="bookmark-outline" size={32} color={Colors.mediumGray} />
                  <Text style={styles.noOutfitsText}>{t('Save an outfit in Style before creating a story.')}</Text>
                </View>
              ) : (
                outfits.map((outfit) => {
                  const active = selectedOutfitId === outfit.id;
                  const outfitItems = outfit.item_ids.map((id) => items.find((item) => item.id === id)).filter(Boolean);
                  // Show the whole outfit (your look photo + every piece), not just one piece.
                  const pieceUrls = outfitItems.map((item) => item?.image_url ?? item?.image).filter((u): u is string => !!u);
                  const coverUrls = outfit.look_image_url ? [markLook(outfit.look_image_url), ...pieceUrls] : pieceUrls;
                  return (
                    <TouchableOpacity key={outfit.id} style={[styles.outfitChoice, active && styles.outfitChoiceActive]} onPress={() => setSelectedOutfitId(outfit.id)}>
                      {coverUrls.length > 0 ? <View style={styles.outfitChoiceImage}><OutfitMosaic urls={coverUrls} compact /></View> : <View style={styles.outfitChoiceFallback}><Ionicons name="shirt-outline" size={24} color={Colors.primary} /></View>}
                      <View style={styles.outfitChoiceCopy}>
                        <Text style={styles.outfitChoiceName}>{outfit.name}</Text>
                        <Text style={styles.outfitChoiceMeta}>{tn(outfitItems.length, '{n} item', '{n} items')}</Text>
                      </View>
                      <Ionicons name={active ? 'checkmark-circle' : 'ellipse-outline'} size={23} color={active ? Colors.primary : Colors.mediumGray} />
                    </TouchableOpacity>
                  );
                })
              )}

              <Text style={styles.fieldLabel}>{t('CAPTION')}{' '}<Text style={styles.optionalLabel}>{t('(OPTIONAL)')}</Text></Text>
              <TextInput
                style={styles.captionInput}
                placeholder={t('Say something about this look')}
                placeholderTextColor={Colors.mediumGray}
                value={caption}
                onChangeText={setCaption}
                multiline
              />

              <Text style={styles.fieldLabel}>{t('TAG A LISTED ITEM')}{' '}<Text style={styles.optionalLabel}>{t('(OPTIONAL)')}</Text></Text>
              <TouchableOpacity style={[styles.tagChoice, taggedItemId === null && styles.tagChoiceActive]} onPress={() => setTaggedItemId(null)}>
                <Text style={[styles.tagChoiceText, taggedItemId === null && styles.tagChoiceTextActive]}>{t('No item tag')}</Text>
              </TouchableOpacity>
              {listedItems.map((item) => {
                const active = taggedItemId === item.id;
                return (
                  <TouchableOpacity key={item.id} style={[styles.tagChoice, active && styles.tagChoiceActive]} onPress={() => setTaggedItemId(item.id)}>
                    <Text style={[styles.tagChoiceText, active && styles.tagChoiceTextActive]}>{item.title} · {formatMoney(item.price_cents, item.currency)}</Text>
                    {active && <Ionicons name="checkmark" size={16} color={Colors.white} />}
                  </TouchableOpacity>
                );
              })}
              {listedItems.length === 0 && <Text style={styles.helperText}>{t('You have no listed items yet. Stories can still be shared without a shop tag.')}</Text>}
              <View style={{ height: Spacing.md }} />
            </ScrollView>
            <TouchableOpacity style={styles.alsoPostRow} onPress={() => setAlsoPost((v) => !v)} activeOpacity={0.8}>
              <Ionicons name={alsoPost ? 'checkbox' : 'square-outline'} size={22} color={Colors.primary} />
              <Text style={styles.alsoPostText}>{t('Also post it to my Feed and profile (stories disappear after 24 hours)')}</Text>
            </TouchableOpacity>
            <View style={styles.creatorFooter}>
              <TouchableOpacity style={styles.cancelButton} onPress={resetCreator} disabled={sharing}>
                <Text style={styles.cancelButtonText}>{t('Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.shareButton, sharing && styles.shareButtonDisabled]} onPress={shareStory} disabled={sharing || outfits.length === 0}>
                <Ionicons name="paper-plane-outline" size={18} color={Colors.white} />
                <Text style={styles.shareButtonText}>{sharing ? t('Sharing...') : t('Share Story')}</Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </AppModal>

      <AppModal visible={Boolean(viewerStory)} animationType="fade" onRequestClose={() => setViewerStory(null)}>
        <View style={styles.viewerRoot}>
          <SafeAreaView style={styles.viewerSafeArea}>
            <View style={styles.viewerTopBar}>
              <View style={styles.viewerIdentity}>
                <View style={styles.viewerMiniRing}>
                  {viewerStory && storyCover(viewerStory) ? <Image source={{ uri: storyCover(viewerStory) }} style={styles.viewerMiniAvatar} /> : <Ionicons name="shirt-outline" size={16} color={Colors.white} />}
                </View>
                <TouchableOpacity
                  disabled={!viewerStory || viewerStory.user_id === currentUserId}
                  onPress={() => {
                    if (!viewerStory) return;
                    const userId = viewerStory.user_id;
                    setViewerStory(null);
                    navigation.navigate('UserProfile', { userId });
                  }}
                >
                  <Text style={styles.viewerName}>{viewerStory ? storyName(viewerStory) : ''}</Text>
                </TouchableOpacity>
              </View>
              {viewerStory && viewerStory.user_id !== currentUserId && !followingIds.has(viewerStory.user_id) && (
                <FollowButton userId={viewerStory.user_id} compact style={styles.viewerFollow} />
              )}
              {viewerStory && viewerStory.user_id !== currentUserId ? (
                <TouchableOpacity style={styles.viewerOptionsButton} onPress={() => showStoryOptions(viewerStory)}>
                  <Ionicons name="ellipsis-horizontal" size={22} color={Colors.white} />
                </TouchableOpacity>
              ) : <View style={styles.viewerOptionsButton} />}
            </View>
            <View style={styles.viewerContent}>
              <View style={styles.viewerGrid}>
                {viewerStory && viewerStory.image_urls.length === 1 ? (
                  <Image source={{ uri: viewerStory.image_urls[0] }} style={styles.viewerSingle} resizeMode="contain" />
                ) : viewerStory ? (
                  <OutfitMosaic urls={viewerStory.image_urls} />
                ) : null}
              </View>
              {!!viewerStory?.caption && <Text style={styles.viewerCaption}>{viewerStory.caption}</Text>}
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
                  <Text style={styles.storyTagText}>{viewerStory.tagged_item_name}{viewerStory.tagged_item_price ? ` · ${show(Math.round(viewerStory.tagged_item_price * 100), [...listings, ...myListings].find((item) => item.id === viewerStory.tagged_listing_id)?.currency ?? 'usd')}` : ''}</Text>
                  {!!viewerStory.tagged_listing_id && <Ionicons name="chevron-forward" size={16} color={Colors.primary} />}
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.viewerFooter}>
              <TouchableOpacity style={styles.viewerCloseButton} onPress={() => setViewerStory(null)}>
                <Ionicons name="close" size={19} color={Colors.white} />
                <Text style={styles.viewerCloseButtonText}>{t('Close')}</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </View>
      </AppModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  headerSpacer: { width: 36 },
  title: { flex: 1, fontSize: Typography.fontSize.xl, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -0.5, textAlign: 'center' },
  headerRight: { flexDirection: 'row', gap: Spacing.xs },
  headerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  bellBadge: { position: 'absolute', top: 2, right: 0, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  bellBadgeText: { color: Colors.white, fontSize: 10, fontWeight: '800' },
  feedTabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.cardBorder, backgroundColor: Colors.background },
  feedTab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  feedTabActive: { borderBottomColor: Colors.black },
  feedTabText: { color: Colors.textSecondary, fontSize: Typography.fontSize.base, fontWeight: '600' },
  feedTabTextActive: { color: Colors.textPrimary, fontWeight: '800' },
  storySection: { borderBottomWidth: 1, borderBottomColor: Colors.cardBorder, backgroundColor: Colors.background },
  viewerFollow: { minWidth: 84, minHeight: 30, marginRight: Spacing.xs },
  alsoPostRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  alsoPostText: { flex: 1, fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textPrimary },
  storyRow: { paddingHorizontal: Spacing.base, paddingBottom: Spacing.md, gap: Spacing.md },
  ownStoryWrap: { width: 66, alignItems: 'center' },
  storyItem: { alignItems: 'center', width: 66 },
  storyRing: { width: 60, height: 60, borderRadius: 30, borderWidth: 2.5, borderColor: Colors.primary, padding: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.white },
  storyRingEmpty: { borderStyle: 'dashed', backgroundColor: Colors.white },
  storyAvatar: { width: 49, height: 49, borderRadius: 25, backgroundColor: Colors.cardBorder },
  storyLabel: { marginTop: 5, width: 66, textAlign: 'center', color: Colors.textSecondary, fontSize: 10, fontWeight: '600' },
  addStoryBadge: { position: 'absolute', right: 0, top: 40, width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', borderColor: Colors.white, borderWidth: 2 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xxxl, paddingBottom: 85 },
  emptyIconCircle: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#F9E5E1', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { marginTop: Spacing.base, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  emptyText: { marginTop: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 20, textAlign: 'center' },
  createStoryButton: { marginTop: Spacing.lg, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: Colors.primary, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: BorderRadius.pill },
  createStoryText: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  storyFeed: { padding: Spacing.base },
  feedLoading: { padding: Spacing.xxl, alignItems: 'center' },
  emptyFeed: { alignItems: 'center', paddingHorizontal: Spacing.xl, paddingTop: Spacing.xxl },
  emptyButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: Spacing.sm },
  outlineButton: { marginTop: Spacing.lg, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderWidth: 1.5, borderColor: Colors.cardBorder, backgroundColor: Colors.white, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderRadius: BorderRadius.pill },
  outlineButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  suggestions: { alignSelf: 'stretch', marginTop: Spacing.xl, marginHorizontal: -Spacing.xl, backgroundColor: Colors.white, borderTopWidth: 1, borderBottomWidth: 1, borderColor: Colors.cardBorder, paddingVertical: Spacing.sm },
  suggestionsTitle: { paddingHorizontal: Spacing.base, paddingVertical: Spacing.xs, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  noticeCard: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', margin: Spacing.base, padding: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: '#FFF6F4', borderWidth: 1, borderColor: Colors.primaryLight },
  noticeText: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  feedTitle: { marginBottom: Spacing.sm, color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  feedCard: { overflow: 'hidden', backgroundColor: Colors.white, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder },
  feedImageRow: { height: 172, flexDirection: 'row', backgroundColor: '#FFFDF9' },
  feedImage: { flex: 1, height: '100%', backgroundColor: '#FFFDF9' },
  feedCardFooter: { padding: Spacing.md },
  feedCardTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  feedCardSubtitle: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  modalSafeArea: { flex: 1, backgroundColor: Colors.background },
  creatorKeyboard: { flex: 1 },
  creatorHeader: { alignItems: 'center', paddingHorizontal: Spacing.base, paddingVertical: Spacing.md, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  creatorTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  creatorContent: { padding: Spacing.base },
  fieldLabel: { marginTop: Spacing.sm, marginBottom: Spacing.sm, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6 },
  optionalLabel: { fontWeight: '500', letterSpacing: 0 },
  noOutfitsCard: { padding: Spacing.lg, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, alignItems: 'center', gap: Spacing.sm },
  noOutfitsText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, textAlign: 'center' },
  outfitChoice: { minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: BorderRadius.md, padding: Spacing.sm, marginBottom: Spacing.sm },
  outfitChoiceActive: { borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: '#FFF6F4' },
  outfitChoiceImage: { width: 110, height: 130, borderRadius: BorderRadius.sm, overflow: 'hidden', backgroundColor: '#FFFDF9' },
  outfitChoiceFallback: { width: 52, height: 58, borderRadius: BorderRadius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F9E5E1' },
  outfitChoiceCopy: { flex: 1 },
  outfitChoiceName: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  outfitChoiceMeta: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '600' },
  captionInput: { minHeight: 86, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, color: Colors.textPrimary, fontSize: Typography.fontSize.sm, textAlignVertical: 'top' },
  tagChoice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, marginBottom: Spacing.sm },
  tagChoiceActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  tagChoiceText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  tagChoiceTextActive: { color: Colors.white },
  helperText: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
  creatorFooter: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  cancelButton: { flex: 0.85, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.cardBorder },
  cancelButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  shareButton: { flex: 1.5, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  shareButtonDisabled: { backgroundColor: Colors.mediumGray },
  shareButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  viewerRoot: { flex: 1, backgroundColor: Colors.black },
  viewerSafeArea: { flex: 1 },
  viewerTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingTop: Spacing.sm },
  viewerIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  viewerMiniRing: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: Colors.primary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  viewerMiniAvatar: { width: '100%', height: '100%' },
  viewerName: { color: Colors.white, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  viewerOptionsButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  viewerFooter: { paddingHorizontal: Spacing.base, paddingTop: Spacing.sm, paddingBottom: Spacing.base },
  viewerCloseButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill },
  viewerCloseButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  viewerContent: { flex: 1, justifyContent: 'center', padding: Spacing.base },
  viewerGrid: { width: '100%', aspectRatio: 0.75, borderRadius: BorderRadius.lg, overflow: 'hidden', backgroundColor: '#1D1D1D' },
  viewerSingle: { width: '100%', height: '100%' },
  viewerImage: { width: '50%', height: 170, backgroundColor: '#F5F0EB' },
  viewerCaption: { marginTop: Spacing.base, color: Colors.white, fontSize: Typography.fontSize.base, lineHeight: 22, fontWeight: '600' },
  storyTag: { alignSelf: 'flex-start', marginTop: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, backgroundColor: Colors.white, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill },
  storyTagText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
});
