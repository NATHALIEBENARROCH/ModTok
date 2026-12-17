import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { LiveShow, LiveWin, endShowAndCharge, listLiveShows, myShowsToFinish, myUnpaidWins, payWin } from '../lib/liveAuctions';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatMoney } from '../types/marketplace';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t } from '../i18n';

/** ModTok Live: who is live now, your unpaid wins, and Go live for sellers. */
export default function LiveShowsScreen() {
  const navigation = useNavigation<any>();
  const { sellerStatus } = useMarketplace();
  const sellerReady = sellerStatus.details_submitted && sellerStatus.charges_enabled && sellerStatus.payouts_enabled;
  const [userId, setUserId] = useState<string | null>(null);
  const [shows, setShows] = useState<LiveShow[]>([]);
  const [mine, setMine] = useState<LiveShow[]>([]);
  const [wins, setWins] = useState<LiveWin[]>([]);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState<string | null>(null);
  const [finishing, setFinishing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const id = session?.user?.id ?? null;
      setUserId(id);
      const [live, myShows, myWins] = await Promise.all([
        listLiveShows(),
        id ? myShowsToFinish(id) : Promise.resolve([]),
        id ? myUnpaidWins(id) : Promise.resolve([]),
      ]);
      setShows(live.filter((show) => show.host_id !== id));
      setMine(myShows);
      setWins(myWins);
    } catch (error: any) {
      Alert.alert(t('ModTok Live'), error?.message ?? t('Could not load live shows.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  // Refresh the list every 20 seconds while it is open.
  useEffect(() => {
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const goLive = () => {
    if (!sellerReady) {
      Alert.alert(t('Set up selling first'), t('Add your ship-from address and payouts on the Sell tab, list a few pieces, then come back to go live.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Open Sell'), onPress: () => navigation.navigate('Main', { screen: 'Sell' }) },
      ]);
      return;
    }
    navigation.navigate('GoLive');
  };

  const pay = async (win: LiveWin) => {
    setPaying(win.id);
    try {
      const paid = await payWin(win.id);
      if (paid) {
        Alert.alert(t('Paid'), t('Thank you! The seller will ship everything in one package.'));
        setTimeout(load, 1500);
      }
    } catch (error: any) {
      Alert.alert(t('Payment did not go through'), error?.message ?? t('Please try again.'));
    } finally {
      setPaying(null);
    }
  };

  const finish = async (show: LiveShow) => {
    setFinishing(show.id);
    try {
      const result = await endShowAndCharge(show.id);
      Alert.alert(t('Show ended'), t('{charged} winners paid. {waiting} still need to pay; we sent them a notification.', {
        charged: result.charged,
        waiting: result.needs_action + result.failed,
      }));
      load();
    } catch (error: any) {
      Alert.alert(t('Could not end the show'), error?.message ?? t('Please try again.'));
    } finally {
      setFinishing(null);
    }
  };

  const header = (
    <>
      <TouchableOpacity style={styles.goLive} onPress={goLive} activeOpacity={0.86}>
        <View style={styles.goLiveIcon}><Ionicons name="videocam" size={22} color={Colors.white} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.goLiveTitle}>{t('Go live from your closet')}</Text>
          <Text style={styles.goLiveText}>{t('Auction your pieces on video. No seller fees, buyers can try on while they watch.')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={Colors.white} />
      </TouchableOpacity>

      {mine.map((show) => (
        <View key={show.id} style={styles.notice}>
          <Ionicons name={show.status === 'live' ? 'radio' : 'card-outline'} size={20} color={Colors.primaryDark} />
          <Text style={styles.noticeText}>
            {show.status === 'live' ? t('Your show "{title}" is still live.', { title: show.title }) : t('Your show "{title}" ended. Charge the winners now.', { title: show.title })}
          </Text>
          {show.status === 'live' && (
            <TouchableOpacity style={styles.smallButton} onPress={() => navigation.navigate('LiveShow', { showId: show.id })}>
              <Text style={styles.smallButtonText}>{t('Return')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[styles.smallButton, styles.smallDark]} onPress={() => finish(show)} disabled={finishing === show.id}>
            {finishing === show.id ? <ActivityIndicator color={Colors.white} size="small" /> : (
              <Text style={styles.smallButtonText}>{show.status === 'live' ? t('End') : t('Charge')}</Text>
            )}
          </TouchableOpacity>
        </View>
      ))}

      {wins.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('Your wins to pay')}</Text>
          {wins.map((win) => (
            <View key={win.id} style={styles.winRow}>
              {win.listing_snapshot?.image_urls?.[0] ? (
                <Image source={{ uri: win.listing_snapshot.image_urls[0] }} style={styles.winImage} />
              ) : <View style={styles.winImage} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.winTitle} numberOfLines={1}>{win.listing_snapshot?.title ?? t('Live win')}</Text>
                <Text style={styles.winMeta}>
                  {win.stripe_payment_intent_id ? t('Your card was not charged') : t('Charged when the show ends')}
                </Text>
              </View>
              <TouchableOpacity style={styles.payButton} onPress={() => pay(win)} disabled={paying === win.id}>
                {paying === win.id ? <ActivityIndicator color={Colors.white} size="small" /> : (
                  <Text style={styles.smallButtonText}>{t('Pay {amount}', { amount: formatMoney(win.total_amount_cents, win.currency) })}</Text>
                )}
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.sectionTitle}>{t('Live now')}</Text>
    </>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Main'))}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('ModTok Live')}</Text>
        <TouchableOpacity style={styles.back} onPress={() => navigation.navigate('BidderSetup')} accessibilityLabel={t('Bidding settings')}>
          <Ionicons name="card-outline" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>
      <FlatList
        data={shows}
        keyExtractor={(show) => show.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={Colors.primary} />}
        ListEmptyComponent={loading ? null : (
          <View style={styles.empty}>
            <Ionicons name="videocam-outline" size={40} color={Colors.mediumGray} />
            <Text style={styles.emptyText}>{t('No one is live right now. Follow sellers you like: you get a notification when they go live.')}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.showCard} onPress={() => navigation.navigate('LiveShow', { showId: item.id })} activeOpacity={0.86}>
            {item.host?.avatar_url ? (
              <Image source={{ uri: item.host.avatar_url }} style={styles.showAvatar} />
            ) : (
              <View style={[styles.showAvatar, styles.showAvatarEmpty]}><Ionicons name="person" size={22} color={Colors.white} /></View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.showHost} numberOfLines={1}>{item.host?.display_name || item.host?.username || t('Seller')}</Text>
              <Text style={styles.showTitle} numberOfLines={1}>{item.title}</Text>
            </View>
            <View style={styles.liveBadge}><Text style={styles.liveText}>{t('LIVE')}</Text></View>
          </TouchableOpacity>
        )}
      />
      {!userId && loading ? <ActivityIndicator style={{ marginTop: Spacing.lg }} color={Colors.primary} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.fontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  content: { padding: Spacing.base, paddingBottom: Spacing.xxxl },
  goLive: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.black, borderRadius: BorderRadius.lg, padding: Spacing.base },
  goLiveIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#E53935', alignItems: 'center', justifyContent: 'center' },
  goLiveTitle: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
  goLiveText: { color: Colors.white, opacity: 0.8, fontSize: Typography.fontSize.xs, marginTop: 2 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, marginTop: Spacing.md, borderWidth: 1, borderColor: Colors.primaryLight },
  noticeText: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.sm },
  smallButton: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.md, height: 34, alignItems: 'center', justifyContent: 'center' },
  smallDark: { backgroundColor: Colors.black },
  smallButtonText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.sm },
  section: { marginTop: Spacing.lg },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  winRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.sm, marginBottom: Spacing.sm },
  winImage: { width: 48, height: 48, borderRadius: BorderRadius.sm, backgroundColor: Colors.cream },
  winTitle: { fontWeight: '700', color: Colors.textPrimary },
  winMeta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 },
  payButton: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.md, height: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', padding: Spacing.xl, gap: Spacing.md },
  emptyText: { color: Colors.textSecondary, textAlign: 'center' },
  showCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.md, marginBottom: Spacing.sm },
  showAvatar: { width: 52, height: 52, borderRadius: 26 },
  showAvatarEmpty: { backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  showHost: { fontWeight: '700', color: Colors.textPrimary, fontSize: Typography.fontSize.base },
  showTitle: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, marginTop: 2 },
  liveBadge: { backgroundColor: '#E53935', borderRadius: BorderRadius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  liveText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.xs },
});
