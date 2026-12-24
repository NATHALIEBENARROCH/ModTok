import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { captureRef } from 'react-native-view-shot';
import { Colors, Spacing, Typography } from '../theme';
import OutfitMosaic, { isLook } from '../components/OutfitMosaic';
import { sharePicture } from '../lib/sharePicture';
import { t } from '../i18n';

type Format = 'story' | 'post';

/**
 * "Share to Instagram" and "Share to TikTok": turns a post or outfit into one ModTok-branded picture (9:16 for a
 * Story or TikTok, 4:5 for a feed post), then opens the iPhone share sheet. Instagram's own button in
 * that sheet lets the person pick Story, Post or Message. TikTok is
 * in the same sheet. No Instagram/Facebook/TikTok app ID needed.
 *
 * Params: app ('instagram' or 'tiktok'), urls (photos; a "wearing it" photo is marked with #look), title, credit (e.g. @name),
 * subtitle, stars (your 1 to 5 rating), footnote (replaces the "Styled by" line).
 */
export default function InstagramShareScreen({ navigation, route }: { navigation: any; route: any }) {
  const tiktok = route?.params?.app === 'tiktok';
  const urls: string[] = (route?.params?.urls ?? []).filter(Boolean);
  const title: string | undefined = route?.params?.title || undefined;
  const credit: string | undefined = route?.params?.credit || undefined;
  const subtitle: string | undefined = route?.params?.subtitle || undefined;
  const stars: number = route?.params?.stars ?? 0;
  const footnote: string | undefined = route?.params?.footnote || undefined;

  const { width } = useWindowDimensions();
  const [format, setFormat] = useState<Format>('story');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const cardRef = useRef<View>(null);

  // Load every photo first so the saved picture never has blank tiles.
  useEffect(() => {
    let alive = true;
    const plain = urls.map((url) => (isLook(url) ? url.replace(/#look$/, '') : url));
    Promise.allSettled(plain.map((url) => Image.prefetch(url))).then(() => {
      if (alive) setTimeout(() => alive && setReady(true), 250);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls.join('|')]);

  // The preview fits on screen; the saved picture is 1080 px wide (Instagram's size).
  const cardWidth = Math.min(width - Spacing.lg * 2, format === 'story' ? 290 : 340);
  const cardHeight = format === 'story' ? cardWidth * (16 / 9) : cardWidth * (5 / 4);
  const scale = cardWidth / 300;

  const share = async () => {
    if (!cardRef.current || busy) return;
    setBusy(true);
    try {
      const path = await captureRef(cardRef, { format: 'jpg', quality: 0.92, width: 1080, result: 'tmpfile' });
      const fileUrl = path.startsWith('file://') ? path : `file://${path}`;
      await sharePicture(fileUrl);
    } catch (error: any) {
      Alert.alert(t('Could not make the picture'), error?.message ?? t('Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const single = urls.length === 1;
  const photo = single ? urls[0].replace(/#look$/, '') : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.goBack()} accessibilityLabel={t('Close')}>
          <Ionicons name="close" size={26} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tiktok ? t('Share to TikTok') : t('Share to Instagram')}</Text>
        <View style={styles.headerBtn} />
      </View>

      {!tiktok && <View style={styles.tabs}>
        {(['story', 'post'] as Format[]).map((option) => (
          <TouchableOpacity
            key={option}
            style={[styles.tab, format === option && styles.tabActive]}
            onPress={() => setFormat(option)}
            accessibilityRole="button"
          >
            <Text style={[styles.tabText, format === option && styles.tabTextActive]}>
              {option === 'story' ? t('Story') : t('Post')}
            </Text>
          </TouchableOpacity>
        ))}
      </View>}

      <View style={styles.previewArea}>
        <View
          ref={cardRef}
          collapsable={false}
          style={[styles.card, { width: cardWidth, height: cardHeight, padding: 14 * scale }]}
        >
          <Image
            source={require('../../assets/logo.png')}
            style={{ width: 96 * scale, height: 44 * scale, alignSelf: 'center' }}
            resizeMode="contain"
          />
          <View style={[styles.photoFrame, { borderRadius: 14 * scale, marginVertical: 10 * scale }]}>
            {photo ? (
              <Image source={{ uri: photo }} style={styles.fill} resizeMode="contain" />
            ) : urls.length > 1 ? (
              <OutfitMosaic urls={urls} />
            ) : null}
          </View>
          {!!title && (
            <Text style={[styles.cardTitle, { fontSize: 15 * scale }]} numberOfLines={1}>
              {title}
            </Text>
          )}
          {!!subtitle && (
            <Text style={[styles.cardSubtitle, { fontSize: 12 * scale }]} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
          {stars > 0 && (
            <View style={[styles.rating, { gap: 2 * scale, marginVertical: 4 * scale }]}>
              <Text style={[styles.ratingText, { fontSize: 12 * scale, marginRight: 3 * scale }]}>{t('My rating')}</Text>
              {[1, 2, 3, 4, 5].map((star) => (
                <Ionicons key={star} name={star <= stars ? 'star' : 'star-outline'} size={17 * scale} color={Colors.primary} />
              ))}
            </View>
          )}
          <Text style={[styles.cardCredit, { fontSize: 11 * scale }]} numberOfLines={1}>
            {footnote ? footnote : credit ? t('Styled by {name} on ModTok', { name: credit }) : t('Styled on ModTok')}
          </Text>
          <View style={[styles.linkPill, { marginTop: 8 * scale, paddingVertical: 6 * scale, paddingHorizontal: 14 * scale }]}>
            <Text style={[styles.linkText, { fontSize: 12 * scale }]}>modtokapp.com</Text>
          </View>
        </View>
      </View>

      <View style={styles.footer}>
        <Text style={styles.tip}>
          {tiktok
            ? t('Next, tap TikTok. If you don’t see it, swipe the row of apps left and tap More.')
            : format === 'story'
            ? t('Next, tap Instagram (or More), then Story. Add a Link sticker with modtokapp.com so friends can find ModTok.')
            : t('Next, tap Instagram (or More), then Post. Mention modtokapp.com in your caption.')}
        </Text>
        <TouchableOpacity
          style={[styles.shareButton, (!ready || busy) && { opacity: 0.6 }]}
          onPress={share}
          disabled={!ready || busy}
          accessibilityRole="button"
        >
          {!ready || busy ? (
            <ActivityIndicator color={Colors.white} />
          ) : (
            <>
              <Ionicons name={tiktok ? 'logo-tiktok' : 'logo-instagram'} size={22} color={Colors.white} />
              <Text style={styles.shareButtonText}>{tiktok ? t('Share to TikTok') : t('Share to Instagram')}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm },
  headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  tabs: { flexDirection: 'row', alignSelf: 'center', backgroundColor: Colors.lightGray, borderRadius: 20, padding: 3 },
  tab: { paddingVertical: 7, paddingHorizontal: 22, borderRadius: 17 },
  tabActive: { backgroundColor: Colors.white },
  tabText: { color: Colors.textSecondary, fontWeight: '700' },
  tabTextActive: { color: Colors.textPrimary },
  previewArea: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: Spacing.md },
  card: {
    backgroundColor: Colors.cream,
    alignItems: 'stretch',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  photoFrame: { flex: 1, backgroundColor: Colors.white, overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  cardTitle: { textAlign: 'center', color: Colors.textPrimary, fontWeight: '800' },
  cardSubtitle: { textAlign: 'center', color: Colors.textPrimary, fontWeight: '600', marginTop: 1 },
  rating: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  ratingText: { color: Colors.textPrimary, fontWeight: '800' },
  cardCredit: { textAlign: 'center', color: Colors.textSecondary, marginTop: 2 },
  linkPill: { alignSelf: 'center', backgroundColor: Colors.primary, borderRadius: 999 },
  linkText: { color: Colors.white, fontWeight: '800', letterSpacing: 0.3 },
  footer: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: Spacing.sm },
  tip: { color: Colors.textSecondary, textAlign: 'center', fontSize: Typography.fontSize.sm },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 15,
  },
  shareButtonText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.md },
});
