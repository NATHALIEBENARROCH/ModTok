import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Typography } from '../theme';
import { ActivityItem, avatarFor, timeAgo, useSocial } from '../context/SocialContext';
import { askForPushIfNeeded, clearBadge } from '../lib/pushNotifications';
import { openActivity } from '../navigation/openActivity';
import { t } from '../i18n';

const ICONS: Record<string, any> = {
  sale: 'pricetag',
  shipped: 'cube',
  delivered: 'checkmark-circle',
  live: 'radio',
  report: 'bug',
  closet: 'shirt',
};

export default function ActivityScreen({ navigation }: { navigation: any }) {
  const social = useSocial();
  const { getActivity, markActivityRead } = social;
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await getActivity());
      setError(null);
      void markActivityRead();
      void clearBadge();
    } catch (err: any) {
      setError(err?.message ?? t('Could not load activity.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [getActivity, markActivityRead]);

  useEffect(() => {
    void load();
    void askForPushIfNeeded();
  }, [load]);

  const open = async (item: ActivityItem) => {
    const ok = await openActivity(navigation, social, { ...item.data, type: item.type, postId: item.post_id ?? item.data?.postId, userId: item.actor_id ?? item.data?.userId });
    if (!ok) Alert.alert(t('Not available'), t('This post may have been deleted.'));
  };

  const renderItem = ({ item }: { item: ActivityItem }) => {
    const person = { avatar_url: item.actor_avatar_url, display_name: item.actor_display_name, username: item.actor_username };
    return (
      <TouchableOpacity style={[styles.row, !item.read_at && styles.unread]} onPress={() => open(item)} activeOpacity={0.85}>
        {item.actor_id ? (
          <Image source={{ uri: avatarFor(person) }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.iconCircle]}>
            <Ionicons name={ICONS[item.type] ?? 'notifications'} size={20} color={Colors.primary} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.body} numberOfLines={2}>{item.body}</Text>
          <Text style={styles.meta}>{timeAgo(item.created_at)}</Text>
        </View>
        {!!item.post_image_url && <Image source={{ uri: item.post_image_url }} style={styles.thumb} />}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.goBack()} accessibilityLabel={t('Back')}>
          <Ionicons name="chevron-back" size={26} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Activity')}</Text>
        <View style={styles.headerBtn} />
      </View>
      {loading ? (
        <View style={styles.center}><ActivityIndicator color={Colors.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="notifications-outline" size={40} color={Colors.mediumGray} />
              <Text style={styles.emptyTitle}>{error ?? t('Nothing yet')}</Text>
              {!error && <Text style={styles.emptyText}>{t('New followers, likes, comments and sales will show up here.')}</Text>}
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.white },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md },
  unread: { backgroundColor: '#FFF6F4' },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.cardBorder },
  iconCircle: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0EE' },
  title: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  body: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, marginTop: 1 },
  meta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 3 },
  thumb: { width: 44, height: 44, borderRadius: 6, backgroundColor: Colors.cardBorder },
  empty: { alignItems: 'center', paddingTop: Spacing.xxxl, paddingHorizontal: Spacing.xl, gap: Spacing.sm },
  emptyTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, textAlign: 'center' },
});
