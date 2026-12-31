import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, Alert, Image, Linking, RefreshControl, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import ScreenHeader from '../components/ScreenHeader';
import { ClothingItem, useCloset } from '../context/ClosetContext';
import { agreeToEmailReading, hasAgreedToEmailReading, PurchaseEmail, PurchaseInbox, purchaseInbox } from '../lib/purchases';
import { openLink, PRIVACY_URL } from '../lib/legal';
import { askForPushIfNeeded } from '../lib/pushNotifications';
import { formatDate, t, tn } from '../i18n';
import { BorderRadius, Colors, Shadows, Spacing, Typography } from '../theme';

/** Pasted into Gmail's search box so only order emails are forwarded, in the app's four languages. */
const GMAIL_SEARCH = 'subject:("order confirmation" OR "order confirmed" OR "your order" OR "thank you for your order" OR "votre commande" OR "confirmation de commande" OR "il tuo ordine" OR "conferma ordine" OR "tu pedido" OR "confirmación de pedido")';

type Provider = 'gmail' | 'icloud' | 'outlook';
const PROVIDERS: { id: Provider; name: string }[] = [
  { id: 'gmail', name: 'Gmail' },
  { id: 'icloud', name: 'iCloud' },
  { id: 'outlook', name: 'Outlook' },
];
const STEPS: Record<Provider, string[]> = {
  gmail: [
    t('On a computer, open Gmail. Click the gear, then See all settings, then Forwarding and POP/IMAP.'),
    t('Click Add a forwarding address and paste your ModTok address. Gmail then sends a confirmation, and a button to confirm appears at the top of this page.'),
    t('Paste the search text below into Gmail’s search box and press Enter. Click the filter icon in the search box, then Create filter.'),
    t('Tick Forward it to, choose your ModTok address, and click Create filter. Done!'),
  ],
  icloud: [
    t('In a browser, open icloud.com/mail and sign in.'),
    t('Open Settings, then Rules, then Add a rule.'),
    t('Choose emails whose subject contains “order”, then Forward to, and paste your ModTok address.'),
    t('Save the rule. Add another one for any other word your shops use, such as “receipt”.'),
  ],
  outlook: [
    t('In a browser, open outlook.com and sign in.'),
    t('Open Settings, then Mail, then Rules, then Add new rule.'),
    t('Choose Subject includes “order”, then Forward to, and paste your ModTok address.'),
    t('Save the rule. Add another one for any other word your shops use, such as “receipt”.'),
  ],
};

function emailText(email: PurchaseEmail): string {
  switch (email.status) {
    case 'added': return tn(email.items_added, '{n} piece added', '{n} pieces added');
    case 'reading': return t('Reading your order...');
    case 'duplicate': return t('Already in your closet');
    case 'no_clothes': return t('No clothes in this order');
    case 'limit': return t('Daily limit reached. Forward it again tomorrow.');
    default: return t('Could not read this one. Try forwarding it again.');
  }
}

/** Settings > Add my purchases: the private address, how to forward order emails, and what arrived. */
export default function PurchasesScreen({ navigation }: { navigation: any }) {
  const { items, refresh } = useCloset();
  const [inbox, setInbox] = useState<PurchaseInbox | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [agreeing, setAgreeing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState<'address' | 'search' | 'code' | null>(null);
  const [provider, setProvider] = useState<Provider>('gmail');
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const run = useCallback(async (action?: Parameters<typeof purchaseInbox>[0]) => {
    try {
      const [next, ok] = await Promise.all([purchaseInbox(action), hasAgreedToEmailReading(), refresh()]);
      setAgreed(ok);
      setInbox(next);
      setError(null);
    } catch (err: any) {
      const message = err?.message ?? t('Please try again.');
      if (action) Alert.alert(t('Not saved'), message);
      else setError(message);
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);

  useFocusEffect(useCallback(() => { void run(); }, [run]));
  useEffect(() => () => clearTimeout(copiedTimer.current), []);
  useEffect(() => {
    if (agreed) void askForPushIfNeeded();
  }, [agreed]);

  // While an email is being read, look again every few seconds.
  const reading = inbox?.emails?.some((email) => email.status === 'reading' && Date.now() - Date.parse(email.created_at) < 3 * 60 * 1000);
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => void run(), 5000);
    return () => clearTimeout(timer);
  }, [reading, inbox, run]);

  const copy = async (what: 'address' | 'search' | 'code', text: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(what);
    clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(null), 2000);
  };

  const agree = async () => {
    setAgreeing(true);
    try {
      await agreeToEmailReading();
      setAgreed(true);
    } catch (err: any) {
      Alert.alert(t('Not saved'), err?.message ?? t('Please try again.'));
    } finally {
      setAgreeing(false);
    }
  };

  const changeAddress = () => {
    Alert.alert(
      t('Get a new address?'),
      t('Your current address stops working. If you forward emails automatically, you will need to paste the new one there.'),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('New address'), style: 'destructive', onPress: () => void run('new_address') },
      ],
    );
  };

  const added = items.filter((item) => item.source).slice(0, 30);

  const renderPiece = (item: ClothingItem) => (
    <TouchableOpacity key={item.id} style={styles.piece} onPress={() => navigation.navigate('ItemDetail', { item })}>
      <View style={styles.pieceImage}>
        {item.image
          ? <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          : (
            <>
              <Ionicons name="camera-outline" size={24} color={Colors.primary} />
              <Text style={styles.addPhoto}>{t('Add a photo')}</Text>
            </>
          )}
      </View>
      <Text style={styles.pieceName} numberOfLines={1}>{item.name}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('Add my purchases')} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void run(); }} tintColor={Colors.primary} />}
      >
        {!inbox && !error && <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xl }} />}
        {!inbox && !!error && <Text style={styles.intro}>{error}</Text>}
        {inbox && !inbox.enabled && <Text style={styles.intro}>{t('This is coming soon.')}</Text>}
        {inbox?.enabled && !agreed && (
          <>
            <Text style={styles.headline}>{t('You buy it. ModTok hangs it up.')}</Text>
            <Text style={styles.intro}>{t('Send your order emails to a private ModTok address, and the pieces appear in your closet with their photos.')}</Text>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('Before you start')}</Text>
              <Text style={styles.text}>{t('ModTok never sees your mailbox, only the emails you send to this address.')}</Text>
              <Text style={styles.text}>{t('Our email service, Resend, receives them and keeps them for about 30 days.')}</Text>
              <Text style={styles.text}>{t('Claude, an AI made by Anthropic, reads them to find what you bought. Order emails often include your name, delivery address and prices.')}</Text>
              <Text style={styles.text}>{t('You can stop at any time.')}</Text>
              <TouchableOpacity style={styles.primaryBtn} disabled={agreeing} onPress={() => void agree()}>
                {agreeing ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.primaryBtnText}>{t('I agree')}</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => openLink(PRIVACY_URL)}>
                <Text style={[styles.linkText, { textAlign: 'center' }]}>{t('Privacy Policy')}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
        {inbox?.enabled && agreed && (
          <>
            {!!inbox.gmail && (
              <View style={[styles.card, styles.gmailCard]}>
                <Text style={styles.cardTitle}>{t('One last step for Gmail')}</Text>
                <Text style={styles.text}>{t('Gmail wants to know that this address is yours. Tap Confirm, then finish the steps below.')}</Text>
                {!!inbox.gmail.link && (
                  <TouchableOpacity style={styles.primaryBtn} onPress={() => void Linking.openURL(inbox.gmail!.link!)}>
                    <Text style={styles.primaryBtnText}>{t('Confirm')}</Text>
                  </TouchableOpacity>
                )}
                {!!inbox.gmail.code && (
                  <TouchableOpacity onPress={() => void copy('code', inbox.gmail!.code!)}>
                    <Text style={styles.linkText}>{copied === 'code' ? t('Copied') : t('Or type this code in Gmail: {code}', { code: inbox.gmail.code })}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => void run('gmail_done')}>
                  <Text style={styles.linkText}>{t('I did it')}</Text>
                </TouchableOpacity>
              </View>
            )}

            <Text style={styles.headline}>{t('You buy it. ModTok hangs it up.')}</Text>
            <Text style={styles.intro}>{t('Send your order emails to your private ModTok address. The pieces, with their photos, appear in your closet about a minute later.')}</Text>

            <View style={styles.card}>
              <Text style={styles.label}>{t('Your private address')}</Text>
              <Text style={styles.address} selectable>{inbox.address}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => void copy('address', inbox.address)}>
                <Ionicons name={copied === 'address' ? 'checkmark' : 'copy-outline'} size={18} color={Colors.white} />
                <Text style={styles.primaryBtnText}>{copied === 'address' ? t('Copied') : t('Copy address')}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('Try it now')}</Text>
              <Text style={styles.text}>{t('Open any order email on your phone, even an old one, tap Forward, and paste your address. It works with most shops.')}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('Make it automatic')}</Text>
              <Text style={styles.text}>{t('Set this up once, and every new order is added by itself.')}</Text>
              <View style={styles.tabs}>
                {PROVIDERS.map(({ id, name }) => (
                  <TouchableOpacity
                    key={id}
                    style={[styles.tab, provider === id && styles.tabActive]}
                    onPress={() => setProvider(id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: provider === id }}
                  >
                    <Text style={[styles.tabText, provider === id && styles.tabTextActive]}>{name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {STEPS[provider].map((step, index) => (
                <View key={index} style={styles.step}>
                  <Text style={styles.stepNumber}>{index + 1}</Text>
                  <Text style={[styles.text, { flex: 1 }]}>{step}</Text>
                </View>
              ))}
              {provider === 'gmail' && (
                <View style={styles.searchBox}>
                  <Text style={styles.searchText} selectable>{GMAIL_SEARCH}</Text>
                  <TouchableOpacity onPress={() => void copy('search', GMAIL_SEARCH)}>
                    <Text style={styles.linkText}>{copied === 'search' ? t('Copied') : t('Copy search text')}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {added.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>{t('Added for you')}</Text>
                <View style={styles.pieces}>{added.map(renderPiece)}</View>
              </>
            )}

            {inbox.emails.length > 0 && (
              <>
                <Text style={styles.sectionTitle}>{t('Recent order emails')}</Text>
                <View style={styles.card}>
                  {inbox.emails.map((email) => (
                    <View key={email.id} style={styles.emailRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.emailShop} numberOfLines={1}>{email.shop || t('Order')}</Text>
                        <Text style={styles.small}>{emailText(email)}</Text>
                      </View>
                      <Text style={styles.small}>{formatDate(email.created_at)}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}

            <View style={styles.card}>
              <View style={styles.emailRow}>
                <Text style={[styles.emailShop, { flex: 1 }]}>{t('Add pieces from my order emails')}</Text>
                <Switch
                  value={inbox.active}
                  onValueChange={(on) => { setInbox({ ...inbox, active: on }); void run(on ? 'resume' : 'pause'); }}
                  trackColor={{ true: Colors.primary, false: Colors.lightGray }}
                />
              </View>
              <Text style={styles.small}>{t('ModTok never sees your mailbox, only the emails sent to this address. AI reads them to find your pieces, and the emails are erased after 30 days.')}</Text>
              <TouchableOpacity onPress={changeAddress}>
                <Text style={styles.linkText}>{t('Get a new address')}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.small}>{t('Pieces you buy on ModTok are added by themselves.')}</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.base, paddingBottom: 60, gap: Spacing.md },
  headline: { fontSize: Typography.fontSize.xl, fontWeight: '800', color: Colors.textPrimary },
  intro: { fontSize: Typography.fontSize.base, color: Colors.textSecondary, lineHeight: 21 },
  card: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.base, gap: Spacing.md, ...Shadows.card },
  gmailCard: { borderWidth: 2, borderColor: Colors.primary },
  cardTitle: { fontSize: Typography.fontSize.md, fontWeight: '800', color: Colors.textPrimary },
  text: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, lineHeight: 19 },
  label: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary },
  address: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  primaryBtn: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  primaryBtnText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  linkText: { color: Colors.primaryDark, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: Spacing.sm },
  tab: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder },
  tabActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  tabText: { fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textPrimary },
  tabTextActive: { color: Colors.white },
  step: { flexDirection: 'row', gap: Spacing.md },
  stepNumber: { width: 22, height: 22, borderRadius: 11, overflow: 'hidden', backgroundColor: Colors.primary, color: Colors.white, textAlign: 'center', lineHeight: 22, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  searchBox: { backgroundColor: Colors.background, borderRadius: BorderRadius.md, padding: Spacing.md, gap: Spacing.sm },
  searchText: { fontSize: Typography.fontSize.xs, color: Colors.textPrimary, lineHeight: 16 },
  sectionTitle: { fontSize: Typography.fontSize.md, fontWeight: '800', color: Colors.textPrimary, marginTop: Spacing.sm },
  pieces: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  piece: { width: '30%' },
  pieceImage: { aspectRatio: 0.8, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  pieceName: { marginTop: 4, fontSize: Typography.fontSize.xs, color: Colors.textPrimary },
  addPhoto: { marginTop: 2, fontSize: Typography.fontSize.xs, fontWeight: '700', color: Colors.primaryDark, textAlign: 'center' },
  emailRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  emailShop: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary },
  small: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, lineHeight: 16 },
});
