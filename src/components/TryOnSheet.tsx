import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AppModal from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation } from '@react-navigation/native';
import { useAccount } from '../context/AccountContext';
import { captureRef } from 'react-native-view-shot';
import { runTryOn, TryOnCancelled, TryOnCategory, TryOnPerson } from '../lib/tryOn';
import OutfitCollage, { OUTFIT_COLLAGE_MAX } from './OutfitCollage';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { t, tn } from '../i18n';

// The shopper's own photo is kept in memory only while the app is open, so they can try on
// several pieces without picking it again. It is never saved to the phone or to ModTok.
let rememberedSelfPhoto: string | null = null;

type Props = {
  visible: boolean;
  onClose: () => void;
  /** One piece of clothing. Leave out when trying on a whole outfit. */
  garmentImage?: string;
  category: TryOnCategory;
  title?: string;
  /** Photos of every piece in an outfit (shoes and bags too), tried on together. */
  outfitImages?: string[];
  /** Wardrobe category of each of those pieces. */
  outfitPieces?: string[];
  /** When given, a "Use this photo" button appears under the result (e.g. as a look's photo). */
  onUseResult?: (uri: string) => void | Promise<void>;
  /** Text on that button. */
  useLabel?: string;
};

/** "Try it on" sheet: put a piece of clothing on your own photo or on a model, using AI. */
export default function TryOnSheet({ visible, onClose, garmentImage, category, title, outfitImages, outfitPieces, onUseResult, useLabel }: Props) {
  const [usingResult, setUsingResult] = useState(false);
  const navigation = useNavigation<any>();
  const { isGuest } = useAccount();
  const [loading, setLoading] = useState<TryOnPerson | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | undefined>(undefined);
  const running = useRef<AbortController | null>(null);
  const isOutfit = !!outfitImages?.length;
  const collageRef = useRef<View>(null);
  const collageReady = useRef(false);

  // The outfit is sent as one picture: the collage shown on screen, captured as a JPEG.
  const outfitPicture = async (): Promise<string> => {
    const waitUntil = Date.now() + 8000;
    while (!collageReady.current && Date.now() < waitUntil) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return captureRef(collageRef, { format: 'jpg', quality: 0.9, width: 900, result: 'tmpfile' });
  };

  const close = () => {
    if (loading) return;
    setResult(null);
    onClose();
  };

  const tryOn = async (person: TryOnPerson, personPhotoUri?: string) => {
    const controller = new AbortController();
    running.current = controller;
    setLoading(person);
    try {
      const garment = isOutfit ? await outfitPicture() : garmentImage;
      if (!garment) throw new Error(t('This piece has no photo yet.'));
      const { image, remainingToday } = await runTryOn({ garmentImage: garment, category, person, personPhotoUri, pieces: outfitPieces?.slice(0, OUTFIT_COLLAGE_MAX), signal: controller.signal });
      setResult(image);
      setRemaining(remainingToday);
    } catch (error: any) {
      // Once the AI has started, a cancelled try-on still counts for today.
      if (error instanceof TryOnCancelled) {
        if (error.sent) setRemaining((left) => (left === undefined ? left : Math.max(0, left - 1)));
        return;
      }
      if (controller.signal.aborted) return;
      Alert.alert(t('Try-on'), error?.message ?? t('Please try again.'));
    } finally {
      // After a cancel, a new try-on may already be running: leave that one alone.
      if (running.current === controller) {
        running.current = null;
        setLoading(null);
      }
    }
  };

  const cancelTryOn = () => {
    running.current?.abort();
    running.current = null;
    setLoading(null);
  };

  const pickPhoto = async (source: 'camera' | 'library') => {
    if (Platform.OS !== 'web') {
      const { status } = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), source === 'camera' ? t('Camera access is required.') : t('Photo library access is required.'));
        return;
      }
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.9 };
    const picked = source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets.length) return;
    rememberedSelfPhoto = picked.assets[0].uri;
    tryOn('self', rememberedSelfPhoto);
  };

  const onTryOnYou = () => {
    const choices: any[] = [
      { text: t('Take a photo'), onPress: () => pickPhoto('camera') },
      { text: t('Choose from library'), onPress: () => pickPhoto('library') },
      { text: t('Cancel'), style: 'cancel' },
    ];
    if (rememberedSelfPhoto) {
      choices.unshift({ text: t('Use my last photo'), onPress: () => tryOn('self', rememberedSelfPhoto!) });
    }
    Alert.alert(
      t('Try on you'),
      t('For the best result, use a well-lit, full-body photo of yourself standing and facing the camera.'),
      choices,
    );
  };

  const createAccount = () => {
    close();
    navigation.navigate('CreateAccount');
  };

  return (
    <AppModal visible={visible} animationType="slide" presentationStyle="pageSheet" padTop onRequestClose={close}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.iconButton} onPress={close} disabled={!!loading}>
            <Ionicons name="chevron-down" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>{title ? t('Try on {title}', { title: title }) : t('Try it on')}</Text>
          <View style={styles.iconButton} />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.imageFrame}>
            {isOutfit ? (
              <OutfitCollage ref={collageRef} images={outfitImages!} onReady={() => { collageReady.current = true; }} />
            ) : (
              <Image source={{ uri: garmentImage }} style={styles.image} resizeMode="contain" />
            )}
            {!!result && <Image source={{ uri: result }} style={[StyleSheet.absoluteFillObject, styles.result]} resizeMode="contain" />}
            {loading && (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color={Colors.white} />
                <Text style={styles.loadingText}>{loading === 'self' ? t('Dressing you up…') : t('Dressing the model up…')}</Text>
                <Text style={styles.loadingSub}>{isOutfit ? t('A whole outfit takes about 30 seconds') : t('This takes about 15 seconds')}</Text>
                <TouchableOpacity style={styles.cancelButton} onPress={cancelTryOn} accessibilityRole="button">
                  <Text style={styles.cancelText}>{t('Cancel')}</Text>
                </TouchableOpacity>
                <Text style={styles.cancelNote}>{t('A cancelled try-on still counts for today')}</Text>
              </View>
            )}
            {result && !loading && (
              <View style={styles.aiBadge}>
                <Ionicons name="sparkles" size={12} color={Colors.white} />
                <Text style={styles.aiBadgeText}>{t('AI preview')}</Text>
              </View>
            )}
          </View>

          {isGuest ? (
            <>
              <Text style={styles.guestText}>{t('Create a free account to see how clothes look on you.')}</Text>
              <TouchableOpacity style={styles.primaryButton} onPress={createAccount}>
                <Text style={styles.primaryButtonText}>{t('Create free account')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {!!result && !loading && !!onUseResult && (
                <TouchableOpacity
                  style={[styles.primaryButton, styles.useButton, usingResult && styles.disabled]}
                  disabled={usingResult}
                  onPress={async () => {
                    setUsingResult(true);
                    try {
                      await onUseResult(result);
                      setResult(null);
                      onClose();
                    } catch (error: any) {
                      Alert.alert(t('Not saved'), error?.message ?? t('Please try again.'));
                    } finally {
                      setUsingResult(false);
                    }
                  }}
                >
                  {usingResult ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="checkmark-circle-outline" size={21} color={Colors.white} />}
                  <Text style={styles.primaryButtonText}>{usingResult ? t('Saving...') : useLabel ?? t('Use this as my look photo')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.primaryButton, !!loading && styles.disabled]} onPress={onTryOnYou} disabled={!!loading}>
                <Ionicons name="camera-outline" size={21} color={Colors.white} />
                <Text style={styles.primaryButtonText}>{t('Try on you')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.secondaryButton, !!loading && styles.disabled]} onPress={() => tryOn('female')} disabled={!!loading}>
                <Text style={styles.secondaryButtonText}>{t('Try on a female model')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.secondaryButton, !!loading && styles.disabled]} onPress={() => tryOn('male')} disabled={!!loading}>
                <Text style={styles.secondaryButtonText}>{t('Try on a male model')}</Text>
              </TouchableOpacity>
              {remaining !== undefined && (
                <Text style={styles.remaining}>{tn(remaining, '{n} try-on left today', '{n} try-ons left today')}</Text>
              )}
            </>
          )}

          <Text style={styles.disclaimer}>
            {t('Only upload a photo of yourself. Your photo is used for this try-on only and is never saved by ModTok. Results are created by AI and may include mistakes, so fit and color can differ from the real piece.')}
          </Text>
        </ScrollView>
      </SafeAreaView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.sm },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  content: { padding: Spacing.base, paddingBottom: Spacing.xxl },
  imageFrame: { width: '100%', aspectRatio: 0.72, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.xl, borderWidth: 1, borderColor: Colors.cardBorder, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  result: { backgroundColor: Colors.white },
  useButton: { backgroundColor: Colors.textPrimary },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,26,26,0.55)' },
  loadingText: { marginTop: Spacing.md, color: Colors.white, fontSize: Typography.fontSize.md, fontWeight: '800' },
  loadingSub: { marginTop: 4, color: Colors.white, fontSize: Typography.fontSize.sm },
  cancelButton: { marginTop: Spacing.lg, minHeight: 44, minWidth: 140, paddingHorizontal: Spacing.xl, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.white },
  cancelText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  cancelNote: { marginTop: Spacing.sm, color: Colors.white, fontSize: Typography.fontSize.xs },
  aiBadge: { position: 'absolute', top: Spacing.md, left: Spacing.md, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: BorderRadius.pill, backgroundColor: 'rgba(26,26,26,0.7)' },
  aiBadgeText: { color: Colors.white, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  primaryButton: { marginTop: Spacing.lg, minHeight: 54, flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  primaryButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
  secondaryButton: { marginTop: Spacing.md, minHeight: 54, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.lightGray },
  secondaryButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  remaining: { marginTop: Spacing.md, textAlign: 'center', color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '600' },
  guestText: { marginTop: Spacing.lg, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '600' },
  disclaimer: { marginTop: Spacing.lg, textAlign: 'center', color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 18 },
});
