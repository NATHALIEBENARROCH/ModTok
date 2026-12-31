import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AppModal from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { ClothingItem, useCloset } from '../context/ClosetContext';
import { useOutfits } from '../context/OutfitContext';
import { useAccount } from '../context/AccountContext';
import { styleMe, StyledOutfit, StyleMeResult } from '../lib/aiStylist';
import { tryOnCategory } from '../lib/tryOn';
import TryOnSheet from './TryOnSheet';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t, tn } from '../i18n';
import { useCurrency } from '../lib/currency';

const OCCASIONS = ['Everyday', 'Work', 'Date night', 'Weekend brunch', 'Party', 'Wedding guest', 'Travel', 'Workout'];
const WEATHER: { key: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'Hot', icon: 'sunny' },
  { key: 'Warm', icon: 'partly-sunny' },
  { key: 'Mild', icon: 'cloudy' },
  { key: 'Cold', icon: 'snow-outline' },
  { key: 'Rainy', icon: 'rainy' },
  { key: 'Snowy', icon: 'snow' },
];

// Top to toe, so the outfit reads naturally and the try-on collage is in order.
const rank = (item: ClothingItem) => {
  const kind = tryOnCategory(item.category);
  if (kind === 'tops' || kind === 'one-pieces') return 0;
  if (kind === 'bottoms') return 1;
  return 2;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Puts the chosen outfit on the Style screen. */
  onWear: (items: ClothingItem[]) => void;
};

/** "Style me": pick an occasion and the weather, get 3 outfits from your own closet. */
export default function StyleMeSheet({ visible, onClose, onWear }: Props) {
  const navigation = useNavigation<any>();
  const { show } = useCurrency();
  const { isGuest } = useAccount();
  const { items } = useCloset();
  const { occasions, saveOutfit } = useOutfits();
  const [occasion, setOccasion] = useState('Everyday');
  const [weather, setWeather] = useState('Mild');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<StyleMeResult | null>(null);
  const [savedIndex, setSavedIndex] = useState<number[]>([]);
  const [tryOn, setTryOn] = useState<{ images: string[]; categories: string[]; name: string } | null>(null);

  // The person's own occasions come first, then a few common ones.
  const occasionChoices = useMemo(() => {
    const own = occasions.map((o) => o.name).filter(Boolean);
    return Array.from(new Set([...own, ...OCCASIONS])).slice(0, 14);
  }, [occasions]);

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const piecesOf = (outfit: StyledOutfit) =>
    outfit.item_ids.map((id) => byId.get(id)).filter(Boolean).sort((a, b) => rank(a!) - rank(b!)) as ClothingItem[];

  const run = async () => {
    if (isGuest) {
      Alert.alert(t('Create a free account'), t('Create a free account to get styled.'), [
        { text: t('Not now'), style: 'cancel' },
        { text: t('Create account'), onPress: () => { onClose(); navigation.navigate('CreateAccount'); } },
      ]);
      return;
    }
    setLoading(true);
    setSavedIndex([]);
    try {
      setResult(await styleMe({ occasion: t(occasion), weather: t(weather), note: note.trim() || undefined }));
    } catch (error: any) {
      Alert.alert(t('Style me'), error?.message ?? t('Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const save = async (outfit: StyledOutfit, index: number) => {
    try {
      const occasionRecord = occasions.find((o) => o.name === occasion);
      await saveOutfit({ name: outfit.name, item_ids: piecesOf(outfit).map((p) => p.id), occasion_id: occasionRecord?.id ?? null, look_image_url: null });
      setSavedIndex((prev) => [...prev, index]);
    } catch (error: any) {
      Alert.alert(t('Could not save'), error?.message ?? t('Please try again.'));
    }
  };

  const startTryOn = (outfit: StyledOutfit) => {
    const pieces = piecesOf(outfit).filter((p) => !!(p.image_url ?? p.image));
    const images = pieces.map((p) => (p.image_url ?? p.image)!);
    if (!pieces.some((p) => tryOnCategory(p.category)) || images.length === 0) {
      Alert.alert(t('Try it on'), t('This look needs a top, bottom or dress with a photo to try on.'));
      return;
    }
    setTryOn({ images, categories: pieces.map((p) => p.category), name: outfit.name });
  };

  const close = () => {
    setTryOn(null);
    onClose();
  };

  const formScroll = useRef<ScrollView>(null);

  return (
    <AppModal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          {result ? (
            <TouchableOpacity onPress={() => setResult(null)} style={styles.headerButton} accessibilityLabel={t('Back')}>
              <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
            </TouchableOpacity>
          ) : <View style={styles.headerButton} />}
          <Text style={styles.title}>{t('Style me')}</Text>
          <TouchableOpacity onPress={close} style={styles.headerButton} accessibilityLabel={t('Close')}>
            <Ionicons name="close" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>

        {!result ? (
          <ScrollView
            ref={formScroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
          >
            <Text style={styles.intro}>{t('Your AI stylist puts together 3 outfits from your own closet.')}</Text>
            <Text style={styles.label}>{t("What's the occasion?")}</Text>
            <View style={styles.chips}>
              {occasionChoices.map((name) => (
                <TouchableOpacity key={name} style={[styles.chip, occasion === name && styles.chipOn]} onPress={() => setOccasion(name)}>
                  <Text style={[styles.chipText, occasion === name && styles.chipTextOn]}>{t(name)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>{t('And the weather?')}</Text>
            <View style={styles.chips}>
              {WEATHER.map(({ key, icon }) => (
                <TouchableOpacity key={key} style={[styles.chip, weather === key && styles.chipOn]} onPress={() => setWeather(key)}>
                  <Ionicons name={icon} size={14} color={weather === key ? Colors.white : Colors.textPrimary} />
                  <Text style={[styles.chipText, weather === key && styles.chipTextOn]}>{t(key)}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>{t('Anything else? (optional)')}</Text>
            <TextInput
              style={styles.note}
              value={note}
              onChangeText={setNote}
              placeholder={t('For example: comfy shoes, wear my red bag')}
              placeholderTextColor={Colors.mediumGray}
              maxLength={200}
              returnKeyType="done"
              onFocus={() => setTimeout(() => formScroll.current?.scrollToEnd({ animated: true }), 350)}
            />
            <TouchableOpacity style={[styles.go, loading && { opacity: 0.75 }]} onPress={run} disabled={loading}>
              {loading ? (
                <>
                  <ActivityIndicator color={Colors.white} />
                  <Text style={styles.goText}>{t('Styling you…')}</Text>
                </>
              ) : (
                <>
                  <Ionicons name="sparkles" size={18} color={Colors.white} />
                  <Text style={styles.goText}>{t('Style me')}</Text>
                </>
              )}
            </TouchableOpacity>
            <Text style={styles.small}>{t('Want a real person? Stylists on ModTok can style your closet for you.')}</Text>
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.resultTitle}>{t('{occasion} · {weather}', { occasion: t(occasion), weather: t(weather) })}</Text>
            {result.outfits.map((outfit, index) => {
              const pieces = piecesOf(outfit);
              return (
                <View key={`${outfit.name}-${index}`} style={styles.card}>
                  <Text style={styles.cardTitle}>{outfit.name}</Text>
                  {!!outfit.why && <Text style={styles.cardWhy}>{outfit.why}</Text>}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pieces}>
                    {pieces.map((piece) => (
                      <View key={piece.id} style={styles.piece}>
                        {piece.image_url || piece.image ? (
                          <Image source={{ uri: (piece.image_url ?? piece.image)! }} style={styles.pieceImage} resizeMode="contain" />
                        ) : (
                          <View style={[styles.pieceImage, styles.pieceEmpty]}><Ionicons name="shirt-outline" size={26} color={Colors.mediumGray} /></View>
                        )}
                        <Text style={styles.pieceName} numberOfLines={1}>{piece.name}</Text>
                      </View>
                    ))}
                  </ScrollView>
                  <View style={styles.cardActions}>
                    <TouchableOpacity style={styles.action} onPress={() => { onWear(pieces); close(); }}>
                      <Ionicons name="color-wand-outline" size={16} color={Colors.textPrimary} />
                      <Text style={styles.actionText}>{t('Wear this')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.action} onPress={() => startTryOn(outfit)}>
                      <Ionicons name="sparkles-outline" size={16} color={Colors.textPrimary} />
                      <Text style={styles.actionText}>{t('Try it on')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.action} onPress={() => save(outfit, index)} disabled={savedIndex.includes(index)}>
                      <Ionicons name={savedIndex.includes(index) ? 'bookmark' : 'bookmark-outline'} size={16} color={savedIndex.includes(index) ? Colors.primary : Colors.textPrimary} />
                      <Text style={styles.actionText}>{savedIndex.includes(index) ? t('Saved') : t('Save')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}

            {(result.gaps.length > 0 || result.listings.length > 0) && (
              <View style={styles.complete}>
                <Text style={styles.completeTitle}>{t('Complete the look')}</Text>
                {result.gaps.map((gap) => (
                  <Text key={gap.category} style={styles.gap}>• {t(gap.category)}: {gap.why}</Text>
                ))}
                {result.listings.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pieces}>
                    {result.listings.map((listing) => (
                      <TouchableOpacity key={listing.id} style={styles.listing} onPress={() => { close(); navigation.navigate('ProductDetail', { listingId: listing.id }); }}>
                        {listing.image_urls?.[0] ? (
                          <Image source={{ uri: listing.image_urls[0] }} style={styles.listingImage} resizeMode="contain" />
                        ) : <View style={[styles.listingImage, styles.pieceEmpty]} />}
                        <Text style={styles.pieceName} numberOfLines={1}>{listing.title}</Text>
                        <Text style={styles.listingPrice}>{show(listing.price_cents, listing.currency)}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={styles.small}>{t('Nothing for sale in these categories right now. Check the marketplace soon.')}</Text>
                )}
              </View>
            )}

            <TouchableOpacity style={styles.again} onPress={run} disabled={loading}>
              {loading ? <ActivityIndicator color={Colors.primaryDark} /> : (
                <>
                  <Ionicons name="refresh" size={16} color={Colors.primaryDark} />
                  <Text style={styles.againText}>{t('Show me 3 more')}</Text>
                </>
              )}
            </TouchableOpacity>
            {result.remaining_today != null && (
              <Text style={styles.small}>{tn(result.remaining_today, '{n} styling left today', '{n} stylings left today')}</Text>
            )}
          </ScrollView>
        )}

        {tryOn && (
          <TryOnSheet
            visible
            onClose={() => setTryOn(null)}
            category="outfit"
            outfitImages={tryOn.images}
            outfitPieces={tryOn.categories}
            title={tryOn.name}
          />
        )}
      </SafeAreaView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.base, paddingVertical: Spacing.sm },
  headerButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '700', color: Colors.textPrimary },
  content: { padding: Spacing.base, paddingBottom: Spacing.xxxl },
  intro: { color: Colors.textSecondary, fontSize: Typography.fontSize.base, marginBottom: Spacing.sm },
  label: { fontWeight: '700', color: Colors.textPrimary, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill, backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  chipOn: { backgroundColor: Colors.black, borderColor: Colors.black },
  chipText: { color: Colors.textPrimary, fontWeight: '600', fontSize: Typography.fontSize.sm },
  chipTextOn: { color: Colors.white },
  note: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, padding: Spacing.md, color: Colors.textPrimary },
  go: { flexDirection: 'row', gap: Spacing.sm, height: 52, borderRadius: 26, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.xl },
  goText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
  small: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, textAlign: 'center', marginTop: Spacing.md },
  resultTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.sm },
  card: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.md, marginBottom: Spacing.md },
  cardTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary },
  cardWhy: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, marginTop: 2 },
  pieces: { gap: Spacing.sm, paddingVertical: Spacing.sm },
  piece: { width: 84 },
  pieceImage: { width: 84, height: 100, borderRadius: BorderRadius.sm, backgroundColor: Colors.cream },
  pieceEmpty: { alignItems: 'center', justifyContent: 'center' },
  pieceName: { fontSize: Typography.fontSize.xs, color: Colors.textPrimary, marginTop: 4 },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 38, borderRadius: 19, borderWidth: 1, borderColor: Colors.cardBorder },
  actionText: { color: Colors.textPrimary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  complete: { backgroundColor: Colors.white, borderRadius: BorderRadius.lg, padding: Spacing.md, marginTop: Spacing.sm },
  completeTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary, marginBottom: 4 },
  gap: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, marginTop: 2 },
  listing: { width: 110 },
  listingImage: { width: 110, height: 130, borderRadius: BorderRadius.sm, backgroundColor: Colors.cream },
  listingPrice: { fontWeight: '700', color: Colors.textPrimary, fontSize: Typography.fontSize.sm },
  again: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: Spacing.lg, height: 44 },
  againText: { color: Colors.primaryDark, fontWeight: '700' },
});
