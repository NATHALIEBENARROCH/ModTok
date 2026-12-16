import React, { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import ProBadge from '../components/ProBadge';
import { avatarFor, personName } from '../context/SocialContext';
import { InvitePreview, acceptClientInvite, getClientInvite } from '../lib/proClients';
import { t } from '../i18n';

// A client opened a stylist's invite link (or typed the code). Show who it is and ask to accept.
export default function AcceptInviteScreen({ navigation, route }: { navigation: any; route: any }) {
  const code = String(route.params?.code ?? '').toUpperCase();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    getClientInvite(code)
      .then(setInvite)
      .catch(() => setInvite(null))
      .finally(() => setLoading(false));
  }, [code]);

  const accept = async () => {
    try {
      setAccepting(true);
      await acceptClientInvite(code);
      Alert.alert(t('You’re connected'), t('{name} can now see your closet and add clothes and outfits for you. You can change this in Settings > My stylist.', { name: personName(invite) }));
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(t('Could not accept'), e?.message ?? t('Please try again.'));
    } finally {
      setAccepting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('Stylist invite')} onBack={() => navigation.goBack()} />
      <View style={styles.content}>
        {loading ? <ActivityIndicator color={Colors.primary} /> : !invite || invite.status === 'ended' ? (
          <>
            <Ionicons name="alert-circle-outline" size={40} color={Colors.mediumGray} />
            <Text style={styles.title}>{t('This invite isn\'t valid')}</Text>
            <Text style={styles.text}>{t('Ask your stylist to send you a new link.')}</Text>
          </>
        ) : (
          <>
            <Image source={{ uri: avatarFor(invite) }} style={styles.avatar} />
            <Text style={styles.title}>{personName(invite)}</Text>
            <ProBadge type="stylist" size="large" />
            <Text style={styles.text}>{t('wants to be your stylist on ModTok.')}</Text>
            <View style={styles.list}>
              {[
                t('See the clothes in your closet'),
                t('Add clothes for you, so you don’t have to'),
                t('Build outfits from your clothes and send them to you'),
              ].map((line) => (
                <View key={line} style={styles.listRow}>
                  <Ionicons name="checkmark-circle" size={18} color={Colors.primary} />
                  <Text style={styles.listText}>{line}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.small}>{t('You can remove your stylist any time in Settings. Everything stays yours.')}</Text>
            <TouchableOpacity style={[styles.acceptBtn, accepting && { opacity: 0.7 }]} onPress={accept} disabled={accepting}>
              {accepting ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.acceptText}>{t('Accept')}</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: Spacing.md }}>
              <Text style={styles.notNow}>{t('Not now')}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { flex: 1, alignItems: 'center', padding: Spacing.xl, gap: Spacing.sm },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: Colors.lightGray },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '800', color: Colors.textPrimary, textAlign: 'center' },
  text: { fontSize: Typography.fontSize.base, color: Colors.textSecondary, textAlign: 'center' },
  list: { alignSelf: 'stretch', backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.base, gap: Spacing.sm, marginTop: Spacing.base },
  listRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  listText: { flex: 1, fontSize: Typography.fontSize.sm, color: Colors.textPrimary },
  small: { fontSize: Typography.fontSize.xs, color: Colors.textLight, textAlign: 'center', marginTop: Spacing.sm },
  acceptBtn: { alignSelf: 'stretch', backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.base },
  acceptText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
  notNow: { color: Colors.textSecondary, fontWeight: '600' },
});
