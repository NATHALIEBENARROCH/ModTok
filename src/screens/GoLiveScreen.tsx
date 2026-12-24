import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigationBarInset } from '../hooks/useNavigationBarInset';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useMarketplace } from '../context/MarketplaceContext';
import { startShow } from '../lib/liveAuctions';
import { formatMoney } from '../types/marketplace';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t, tn } from '../i18n';

/** A friendly starting bid: half the shop price, in whole units, at least 1. */
function suggestedStart(priceCents: number): string {
  return String(Math.max(1, Math.round(priceCents / 200)));
}

/** Seller picks the pieces to auction (from their active listings) and goes live. */
export default function GoLiveScreen() {
  const navigationBarInset = useNavigationBarInset();
  const navigation = useNavigation<any>();
  const { myListings } = useMarketplace();
  const active = useMemo(() => myListings.filter((listing) => listing.status === 'active'), [myListings]);
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [starts, setStarts] = useState<Record<string, string>>({});
  const [starting, setStarting] = useState(false);

  const toggle = (id: string, priceCents: number) => {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setStarts((prev) => (prev[id] ? prev : { ...prev, [id]: suggestedStart(priceCents) }));
  };

  const goLive = async () => {
    if (picked.length === 0) {
      Alert.alert(t('Choose your pieces'), t('Pick at least one item to auction.'));
      return;
    }
    const lots = picked.map((id) => ({
      listing_id: id,
      starting_bid_cents: Math.round(parseFloat((starts[id] ?? '1').replace(',', '.')) * 100),
    }));
    if (lots.some((lot) => !Number.isFinite(lot.starting_bid_cents) || lot.starting_bid_cents < 100)) {
      Alert.alert(t('Check starting bids'), t('Every starting bid must be at least 1.'));
      return;
    }
    setStarting(true);
    try {
      const show = await startShow(title.trim() || t('Closet sale'), lots);
      navigation.replace('LiveShow', { showId: show.id });
    } catch (error: any) {
      Alert.alert(t('Could not go live'), error?.message ?? t('Please try again.'));
    } finally {
      setStarting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={25} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('Go live')}</Text>
        <View style={styles.back} />
      </View>

      <FlatList
        data={active}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, { paddingBottom: 120 + navigationBarInset }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            <Text style={styles.label}>{t('Show title')}</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
              placeholder={t('Closet sale: dresses and bags')}
              placeholderTextColor={Colors.mediumGray}
              maxLength={80}
            />
            <Text style={styles.help}>
              {t('Your followers get a notification. You auction one piece at a time with a countdown; a bid in the last 10 seconds adds 10 seconds. Winners pay when you end the show, one shipping fee each, and you print one label per buyer. Items with no bids stay in your shop.')}
            </Text>
            <Text style={styles.label}>{t('Pieces to auction and starting bids')}</Text>
          </>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.help}>{t('You have no items on sale yet. List a few pieces on the Sell tab first.')}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const on = picked.includes(item.id);
          return (
            <TouchableOpacity style={[styles.row, on && styles.rowOn]} onPress={() => toggle(item.id, item.price_cents)} activeOpacity={0.85}>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? Colors.primary : Colors.mediumGray} />
              {item.image_urls?.[0] ? <Image source={{ uri: item.image_urls[0] }} style={styles.image} /> : <View style={styles.image} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.itemMeta}>{t('Shop price {price}', { price: formatMoney(item.price_cents, item.currency) })}</Text>
              </View>
              {on && (
                <View style={styles.startBox}>
                  <Text style={styles.startLabel}>{t('Start')}</Text>
                  <TextInput
                    style={styles.startInput}
                    value={starts[item.id] ?? ''}
                    onChangeText={(value) => setStarts((prev) => ({ ...prev, [item.id]: value }))}
                    keyboardType="decimal-pad"
                    inputAccessoryViewID={KEYBOARD_DONE_ID}
                  />
                </View>
              )}
            </TouchableOpacity>
          );
        }}
      />

      <View style={[styles.footer, navigationBarInset > 0 && { paddingBottom: Spacing.base + navigationBarInset }]}>
        <TouchableOpacity style={[styles.goButton, starting && { opacity: 0.7 }]} onPress={goLive} disabled={starting}>
          {starting ? <ActivityIndicator color={Colors.white} /> : (
            <>
              <Ionicons name="videocam" size={20} color={Colors.white} />
              <Text style={styles.goText}>{picked.length ? tn(picked.length, 'Go live with {n} piece', 'Go live with {n} pieces') : t('Go live')}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  back: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.fontSize.xl, fontWeight: '700', color: Colors.textPrimary },
  content: { padding: Spacing.base, paddingBottom: 120 },
  label: { fontWeight: '700', color: Colors.textPrimary, marginTop: Spacing.md, marginBottom: Spacing.sm },
  input: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, padding: Spacing.md, fontSize: Typography.fontSize.base, color: Colors.textPrimary },
  help: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, marginTop: Spacing.sm, lineHeight: 19 },
  empty: { paddingVertical: Spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.sm, marginBottom: Spacing.sm, borderWidth: 1, borderColor: 'transparent' },
  rowOn: { borderColor: Colors.primary },
  image: { width: 52, height: 52, borderRadius: BorderRadius.sm, backgroundColor: Colors.cream },
  itemTitle: { fontWeight: '700', color: Colors.textPrimary },
  itemMeta: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, marginTop: 2 },
  startBox: { alignItems: 'center' },
  startLabel: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary },
  startInput: { width: 64, borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: BorderRadius.sm, paddingVertical: 6, textAlign: 'center', fontWeight: '700', color: Colors.textPrimary },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: Spacing.base, paddingBottom: Spacing.xl, backgroundColor: Colors.background },
  goButton: { height: 52, borderRadius: 26, backgroundColor: '#E53935', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  goText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
});
