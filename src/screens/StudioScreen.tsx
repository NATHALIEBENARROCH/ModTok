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
import { t, tn } from '../i18n';

// The pro portal: Stylist studio (clients) or Influencer studio (shop-my-looks page).
export default function StudioScreen() {
  const { accountType } = usePortal();
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <ModTokLogo size="small" />
      </View>
      <PortalSwitcher />
      {accountType === 'stylist' ? <StylistStudio /> : <InfluencerStudio />}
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
    await Share.share({
      message: t('Shop my looks on ModTok: {profileLink}', { profileLink: profileLink(myUserId) }),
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

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { alignItems: 'center', paddingVertical: Spacing.sm },
  content: { paddingHorizontal: Spacing.base, paddingTop: Spacing.sm },
  title: { fontSize: Typography.fontSize.xl, fontWeight: '800', color: Colors.textPrimary },
  subtitle: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: 4, marginBottom: Spacing.base },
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
});
