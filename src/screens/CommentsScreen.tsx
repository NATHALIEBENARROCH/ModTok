import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Typography, BorderRadius } from '../theme';
import {
  COMMENT_MAX_LENGTH,
  FeedPost,
  PostComment,
  avatarFor,
  personName,
  timeAgo,
  useSocial,
} from '../context/SocialContext';
import { useMarketplace } from '../context/MarketplaceContext';
import { t } from '../i18n';

export default function CommentsScreen({ navigation, route }: { navigation: any; route: any }) {
  const post: FeedPost = route?.params?.post;
  const focusInput: boolean = Boolean(route?.params?.focusInput);
  const { myUserId, myProfile, getComments, addComment, deleteComment, reportComment, refreshFeed } = useSocial();
  const { blockSeller } = useMarketplace();
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<PostComment>>(null);
  const ownPost = post?.user_id === myUserId;

  const load = useCallback(async () => {
    if (!post) return;
    try {
      setComments(await getComments(post.id));
      setError(null);
    } catch (err: any) {
      setError(err?.message ?? t('Could not load comments.'));
    } finally {
      setLoading(false);
    }
  }, [getComments, post]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    if (!post || sending) return;
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      const created = await addComment(post.id, text);
      setComments((previous) => [...previous, created]);
      setDraft('');
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err: any) {
      Alert.alert(t('Could not post comment'), err?.message ?? t('Please try again.'));
    } finally {
      setSending(false);
    }
  };

  const remove = (comment: PostComment) => {
    Alert.alert(t('Delete this comment?'), undefined, [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteComment(comment);
            setComments((previous) => previous.filter((item) => item.id !== comment.id));
          } catch (err: any) {
            Alert.alert(t('Could not delete comment'), err?.message ?? t('Please try again.'));
          }
        },
      },
    ]);
  };

  const report = (comment: PostComment) => {
    const submit = async (reason: string) => {
      try {
        await reportComment(comment.id, reason);
        Alert.alert(t('Report received'), t('Thank you. ModTok will review this comment.'));
      } catch (err: any) {
        Alert.alert(t('Could not report comment'), err?.message ?? t('Please try again.'));
      }
    };
    Alert.alert(t('Report this comment'), t('Why are you reporting it?'), [
      { text: t('Spam'), onPress: () => submit('spam') },
      { text: t('Harassment'), onPress: () => submit('harassment') },
      { text: t('Inappropriate'), onPress: () => submit('inappropriate') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const block = (comment: PostComment) => {
    Alert.alert(t('Block {name}?', { name: personName(comment) }), t('Their comments, posts, stories and listings will no longer appear for you, and you will stop following each other.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Block'),
        style: 'destructive',
        onPress: async () => {
          try {
            await blockSeller(comment.user_id);
            setComments((previous) => previous.filter((item) => item.user_id !== comment.user_id));
            void refreshFeed();
          } catch (err: any) {
            Alert.alert(t('Could not block user'), err?.message ?? t('Please try again.'));
          }
        },
      },
    ]);
  };

  const showOptions = (comment: PostComment) => {
    const mine = comment.user_id === myUserId;
    const options: any[] = [];
    if (mine || ownPost) options.push({ text: t('Delete comment'), style: 'destructive', onPress: () => remove(comment) });
    if (!mine) {
      options.push({ text: t('Report comment'), onPress: () => report(comment) });
      options.push({ text: t('Block this user'), style: 'destructive', onPress: () => block(comment) });
    }
    options.push({ text: t('Cancel'), style: 'cancel' });
    Alert.alert(t('Comment'), undefined, options);
  };

  const openProfile = (userId: string) => navigation.push('UserProfile', { userId });

  const renderComment = ({ item }: { item: PostComment }) => (
    <TouchableOpacity style={styles.row} onLongPress={() => showOptions(item)} activeOpacity={0.9} delayLongPress={300}>
      <TouchableOpacity onPress={() => openProfile(item.user_id)}>
        <Image source={{ uri: avatarFor(item) }} style={styles.avatar} />
      </TouchableOpacity>
      <View style={{ flex: 1 }}>
        <Text style={styles.body}>
          <Text style={styles.name} onPress={() => openProfile(item.user_id)}>{personName(item)} </Text>
          {item.body}
        </Text>
        <Text style={styles.meta}>{timeAgo(item.created_at)}</Text>
      </View>
      <TouchableOpacity style={styles.moreBtn} onPress={() => showOptions(item)} accessibilityLabel={t('Comment options')}>
        <Ionicons name="ellipsis-horizontal" size={16} color={Colors.mediumGray} />
      </TouchableOpacity>
    </TouchableOpacity>
  );

  const header = post?.caption ? (
    <View style={[styles.row, styles.captionRow]}>
      <Image source={{ uri: avatarFor(post) }} style={styles.avatar} />
      <View style={{ flex: 1 }}>
        <Text style={styles.body}>
          <Text style={styles.name}>{personName(post)} </Text>
          {post.caption}
        </Text>
        <Text style={styles.meta}>{timeAgo(post.created_at)}</Text>
      </View>
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.goBack()} accessibilityLabel={t('Back')}>
          <Ionicons name="chevron-back" size={26} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Comments')}</Text>
        <View style={styles.headerBtn} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
        ) : (
          <FlatList
            ref={listRef}
            data={comments}
            keyExtractor={(item) => item.id}
            renderItem={renderComment}
            ListHeaderComponent={header}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>{error ?? t('No comments yet')}</Text>
                {!error && <Text style={styles.emptyText}>{t('Be the first to say something nice.')}</Text>}
              </View>
            }
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: Spacing.lg }}
          />
        )}
        <View style={styles.inputBar}>
          <Image source={{ uri: avatarFor(myProfile) }} style={styles.inputAvatar} />
          <TextInput
            style={styles.input}
            placeholder={t('Add a comment for {name}…', { name: personName(post) })}
            placeholderTextColor={Colors.mediumGray}
            value={draft}
            onChangeText={setDraft}
            maxLength={COMMENT_MAX_LENGTH}
            multiline
            autoFocus={focusInput}
          />
          <TouchableOpacity onPress={send} disabled={!draft.trim() || sending} accessibilityLabel={t('Post comment')}>
            {sending
              ? <ActivityIndicator color={Colors.primary} />
              : <Text style={[styles.postBtn, !draft.trim() && { opacity: 0.4 }]}>{t('Post')}</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.white },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  captionRow: { borderBottomWidth: 1, borderBottomColor: Colors.cardBorder, paddingBottom: Spacing.md, marginBottom: Spacing.xs },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.cardBorder },
  name: { fontWeight: '800', color: Colors.textPrimary },
  body: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  meta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 3 },
  moreBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingTop: Spacing.xxxl, paddingHorizontal: Spacing.xl },
  emptyTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, marginTop: Spacing.xs },
  inputBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.cardBorder, backgroundColor: Colors.white },
  inputAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.cardBorder },
  input: { flex: 1, maxHeight: 100, minHeight: 36, paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, color: Colors.textPrimary, fontSize: Typography.fontSize.sm },
  postBtn: { color: Colors.primary, fontWeight: '800', fontSize: Typography.fontSize.sm },
});
