import React, { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigationBarInset } from '../hooks/useNavigationBarInset';
import { View, Text, StyleSheet, FlatList, Image, ActivityIndicator, TouchableOpacity, Alert, TextInput, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import { endClientLink } from '../lib/proClients';
import { ClientPiece, getClientPieces, sendOutfitToClient } from '../lib/clientCloset';
import { LinkBilling, getLinkBilling } from '../lib/stylingPayments';
import { t } from '../i18n';

// Stylist view of one client's closet: add clothes for them, and build outfits to send.
export default function ClientClosetScreen({ navigation, route }: { navigation: any; route: any }) {
  const navigationBarInset = useNavigationBarInset();
  const { linkId, clientId, name } = route.params as { linkId: string; clientId: string; name: string };
  const [pieces, setPieces] = useState<ClientPiece[]>([]);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [lookName, setLookName] = useState('');
  const [sending, setSending] = useState(false);
  const [billing, setBilling] = useState<LinkBilling | null>(null);
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 430) - Spacing.base * 2 - Spacing.sm * 2) / 3);

  useFocusEffect(useCallback(() => {
    let active = true;
    getLinkBilling(linkId).then((b) => active && setBilling(b)).catch(() => undefined);
    getClientPieces(clientId)
      .then((list) => active && setPieces(list))
      .catch(() => active && setPieces([]))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [clientId, linkId]));

  const toggle = (id: string) =>
    setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const send = async () => {
    try {
      setSending(true);
      await sendOutfitToClient(clientId, { name: lookName, item_ids: selected });
      Alert.alert(t('Outfit sent'), t('{name} will find it in their saved outfits, marked “From your stylist”.', { name: name }));
      setPicking(false);
      setSelected([]);
      setLookName('');
    } catch (e: any) {
      Alert.alert(t('Not sent'), e?.message ?? t('Please try again.'));
    } finally {
      setSending(false);
    }
  };

  const removeClient = () => {
    Alert.alert(t('Stop working with {name}?', { name: name }), t('You will no longer see their closet. They keep everything in it.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Remove client'), style: 'destructive', onPress: async () => { await endClientLink(linkId); navigation.goBack(); } },
    ]);
  };

  const header = picking ? (
    <View style={styles.pickCard}>
      <Text style={styles.pickTitle}>{t('Tap the pieces for this outfit')}</Text>
      <TextInput
        style={styles.input}
        placeholder={t('Name this look (e.g. Friday dinner)')}
        placeholderTextColor={Colors.mediumGray}
        value={lookName}
        onChangeText={setLookName}
      />
    </View>
  ) : (
    <View>
    {billing && (
      <Text style={styles.billing}>
        {billing.setupPaid ? t('Setup fee paid') : t('Setup fee not paid')} · {
          billing.monthly?.status === 'active' ? t('Monthly plan active')
          : billing.monthly?.status === 'canceling' ? t('Monthly plan ending')
          : billing.monthly?.status === 'past_due' ? t('Monthly payment failed')
          : t('No monthly plan')}
      </Text>
    )}
    <View style={styles.actions}>
      <TouchableOpacity style={styles.actionBtn} onPress={() => navigation.navigate('ClientBulkAdd', { clientId, name })}>
        <Ionicons name="add-circle-outline" size={20} color={Colors.white} />
        <Text style={styles.actionText}>{t('Add clothes')}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.actionBtn, styles.actionBtnLight, pieces.length < 2 && { opacity: 0.5 }]}
        disabled={pieces.length < 2}
        onPress={() => setPicking(true)}
      >
        <Ionicons name="sparkles-outline" size={20} color={Colors.textPrimary} />
        <Text style={[styles.actionText, { color: Colors.textPrimary }]}>{t('Send an outfit')}</Text>
      </TouchableOpacity>
    </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('{name}\'s closet', { name: name })} onBack={() => navigation.goBack()} />
      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xl }} />
      ) : (
        <FlatList
          data={pieces}
          keyExtractor={(p) => p.id}
          numColumns={3}
          columnWrapperStyle={{ gap: Spacing.sm }}
          contentContainerStyle={styles.content}
          ListHeaderComponent={header}
          ListEmptyComponent={<Text style={styles.empty}>{t('{name}\'s closet is empty. Tap “Add clothes” to set it up.', { name })}</Text>}
          renderItem={({ item }) => {
            const isSelected = selected.includes(item.id);
            return (
              <TouchableOpacity
                activeOpacity={picking ? 0.7 : 1}
                onPress={() => picking && toggle(item.id)}
                style={[styles.tile, { width: tile, height: tile }, isSelected && styles.tileSelected]}
              >
                {item.image_url ? (
                  <Image source={{ uri: item.image_url }} style={styles.image} resizeMode="contain" />
                ) : (
                  <Ionicons name="shirt-outline" size={28} color={Colors.mediumGray} />
                )}
                {isSelected && (
                  <View style={styles.check}><Ionicons name="checkmark" size={14} color={Colors.white} /></View>
                )}
              </TouchableOpacity>
            );
          }}
          ListFooterComponent={picking ? <View style={{ height: 120 }} /> : (
            <TouchableOpacity style={styles.removeBtn} onPress={removeClient}>
              <Text style={styles.removeText}>{t('Remove client')}</Text>
            </TouchableOpacity>
          )}
        />
      )}
      {picking && (
        <View style={[styles.sendBar, navigationBarInset > 0 && { paddingBottom: Spacing.base + navigationBarInset }]}>
          <TouchableOpacity onPress={() => { setPicking(false); setSelected([]); }} style={{ padding: Spacing.md }}>
            <Text style={styles.cancelText}>{t('Cancel')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.sendBtn, (selected.length < 2 || sending) && { opacity: 0.5 }]}
            disabled={selected.length < 2 || sending}
            onPress={send}
          >
            {sending ? <ActivityIndicator color={Colors.white} /> : (
              <Text style={styles.sendText}>{t('Send outfit ({count} pieces)', { count: selected.length })}</Text>
            )}
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: Spacing.base, paddingBottom: 60, gap: Spacing.sm },
  billing: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginBottom: Spacing.sm, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  actionBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: 12 },
  actionBtnLight: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  actionText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.sm },
  pickCard: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, gap: Spacing.sm, marginBottom: Spacing.sm },
  pickTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  input: { borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: BorderRadius.sm, paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: Typography.fontSize.base, color: Colors.textPrimary },
  tile: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  tileSelected: { borderColor: Colors.primary },
  check: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  image: { width: '90%', height: '90%' },
  empty: { textAlign: 'center', color: Colors.textSecondary, marginTop: Spacing.xl, paddingHorizontal: Spacing.xl },
  removeBtn: { alignSelf: 'center', marginTop: Spacing.xl, padding: Spacing.md },
  removeText: { color: Colors.primaryDark, fontWeight: '600' },
  sendBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.base, paddingBottom: Spacing.xl, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  cancelText: { color: Colors.textSecondary, fontWeight: '600' },
  sendBtn: { flex: 1, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: 14, alignItems: 'center' },
  sendText: { color: Colors.white, fontWeight: '700' },
});
