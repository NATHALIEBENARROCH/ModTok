import React, { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, ScrollView, Image, Switch, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography, Shadows } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import StylingPlanCard from '../components/StylingPlanCard';
import { avatarFor, personName } from '../context/SocialContext';
import { StylistLink, endClientLink, getMyStylists, setClientLinkEditing } from '../lib/proClients';
import { t } from '../i18n';

// Settings > My stylist (for clients): who can see my closet, and an invite code box.
export default function MyStylistsScreen({ navigation }: { navigation: any }) {
  const [stylists, setStylists] = useState<StylistLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');

  const load = useCallback(async () => {
    try {
      setStylists(await getMyStylists());
    } catch {
      setStylists([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggleEditing = async (link: StylistLink, allowed: boolean) => {
    setStylists((list) => list.map((s) => (s.link_id === link.link_id ? { ...s, can_edit_closet: allowed } : s)));
    try {
      await setClientLinkEditing(link.link_id, allowed);
    } catch (e: any) {
      Alert.alert(t('Not saved'), e?.message ?? t('Please try again.'));
      void load();
    }
  };

  const remove = (link: StylistLink) => {
    Alert.alert(t('Remove {name}?', { name: personName(link) }), t('They will no longer see your closet. Everything they added stays yours.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Remove'), style: 'destructive', onPress: async () => { await endClientLink(link.link_id); void load(); } },
    ]);
  };

  const cleanCode = code.trim().toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('My stylist')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {loading ? <ActivityIndicator color={Colors.primary} /> : stylists.length === 0 ? (
          <Text style={styles.intro}>{t('You\'re not working with a stylist yet. If a stylist sent you a code, enter it below.')}</Text>
        ) : stylists.map((link) => (
          <View key={link.link_id} style={styles.card}>
            <View style={styles.row}>
              <Image source={{ uri: avatarFor(link) }} style={styles.avatar} />
              <Text style={styles.name}>{personName(link)}</Text>
              <TouchableOpacity onPress={() => remove(link)}>
                <Text style={styles.removeText}>{t('Remove')}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.row}>
              <Text style={styles.toggleLabel}>{t('Can add and edit clothes in my closet')}</Text>
              <Switch
                value={link.can_edit_closet}
                onValueChange={(v) => toggleEditing(link, v)}
                trackColor={{ true: Colors.primary, false: Colors.lightGray }}
              />
            </View>
            <StylingPlanCard linkId={link.link_id} proId={link.pro_id} stylistName={personName(link)} />
          </View>
        ))}

        <Text style={styles.sectionTitle}>{t('Have an invite code?')}</Text>
        <View style={styles.codeRow}>
          <TextInput
            style={styles.codeInput}
            placeholder={t('e.g. AB12CD34')}
            placeholderTextColor={Colors.mediumGray}
            autoCapitalize="characters"
            autoCorrect={false}
            value={code}
            onChangeText={setCode}
          />
          <TouchableOpacity
            style={[styles.codeBtn, cleanCode.length < 6 && { opacity: 0.5 }]}
            disabled={cleanCode.length < 6}
            onPress={() => { setCode(''); navigation.navigate('AcceptInvite', { code: cleanCode }); }}
          >
            <Text style={styles.codeBtnText}>{t('Continue')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.base, gap: Spacing.sm },
  intro: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, lineHeight: 19 },
  card: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, gap: Spacing.md, ...Shadows.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.lightGray },
  name: { flex: 1, fontSize: Typography.fontSize.base, fontWeight: '600', color: Colors.textPrimary },
  removeText: { color: Colors.primaryDark, fontWeight: '600' },
  toggleLabel: { flex: 1, fontSize: Typography.fontSize.sm, color: Colors.textSecondary },
  sectionTitle: { fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.lg, textTransform: 'uppercase', letterSpacing: 0.5 },
  codeRow: { flexDirection: 'row', gap: Spacing.sm },
  codeInput: { flex: 1, backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, paddingHorizontal: Spacing.md, fontSize: Typography.fontSize.base, color: Colors.textPrimary, letterSpacing: 1 },
  codeBtn: { backgroundColor: Colors.black, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.base, justifyContent: 'center' },
  codeBtnText: { color: Colors.white, fontWeight: '700' },
});
