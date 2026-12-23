import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AppModal from './AppModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { captureRef } from 'react-native-view-shot';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';
import { useSocial } from '../context/SocialContext';
import { uploadImageToSupabase } from '../lib/uploadImage';
import { t } from '../i18n';

const PREVIEW = 240;
const MIN_SCALE = 0.3;
const MAX_SCALE = 2;
const STEP = 1.12;

type PickedLogo = { uri: string; width: number; height: number };

/** Biggest size at which the whole logo, corners included, still fits inside the circle. */
function fitInCircle({ width, height }: PickedLogo) {
  if (!width || !height) return 0.66;
  return 0.92 * (Math.max(width, height) / Math.hypot(width, height));
}

type Props = {
  visible: boolean;
  onClose: () => void;
};

/**
 * Lets a brand upload its logo. No forced square crop: the whole logo is placed on a white or
 * black square and saved as the brand's profile picture, so it shows everywhere a profile
 * picture already does (profile, feed, comments, item pages, live shows).
 */
export default function LogoSheet({ visible, onClose }: Props) {
  const { updateMyProfile } = useSocial();
  const [logo, setLogo] = useState<PickedLogo | null>(null);
  const [scale, setScale] = useState(0.66);
  const [dark, setDark] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const squareRef = useRef<View>(null);

  useEffect(() => {
    if (!visible) {
      setLogo(null);
      setDark(false);
      setReady(false);
    }
  }, [visible]);

  const close = () => {
    if (!busy) onClose();
  };

  const pick = async () => {
    try {
      if (Platform.OS !== 'web') {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(t('Permission needed'), t('Photo library access is required.'));
          return;
        }
      }
      // Full quality and no editing keep a see-through (PNG) logo see-through.
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
      if (result.canceled || !result.assets.length) return;
      const { uri, width, height } = result.assets[0];
      const next = { uri, width, height };
      if (uri !== logo?.uri) setReady(false);
      setLogo(next);
      setScale(fitInCircle(next));
    } catch (error: any) {
      Alert.alert(t('Could not save your logo'), error?.message ?? t('Please try again.'));
    }
  };

  const resize = (factor: number) => setScale((now) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, now * factor)));

  const save = async () => {
    if (!logo || !ready || busy) return;
    setBusy(true);
    try {
      const path = await captureRef(squareRef, { format: 'jpg', quality: 0.95, result: 'tmpfile' });
      const uri = path.startsWith('/') ? `file://${path}` : path;
      const url = await uploadImageToSupabase(uri, 'logo');
      if (!url) throw new Error(t('The logo could not be uploaded. Please check your connection and try again.'));
      await updateMyProfile({ avatar_url: url });
      onClose();
    } catch (error: any) {
      Alert.alert(t('Could not save your logo'), error?.message ?? t('Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const background = dark ? '#000000' : '#FFFFFF';
  const size = PREVIEW * scale;

  return (
    <AppModal visible={visible} animationType="slide" presentationStyle="pageSheet" padTop onRequestClose={close}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.headerBtn} onPress={close} disabled={busy} accessibilityLabel={t('Close')}>
            <Ionicons name="close" size={24} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('Your logo')}</Text>
          <View style={styles.headerBtn} />
        </View>

        <View style={styles.content}>
          <View style={styles.circle}>
            {logo ? (
              // This square is what gets saved. The circle around it only shows how it will look.
              <View ref={squareRef} collapsable={false} style={[styles.square, { backgroundColor: background }]}>
                <Image
                  source={{ uri: logo.uri }}
                  style={{ width: size, height: size }}
                  resizeMode="contain"
                  onLoad={() => setReady(true)}
                  onError={() => Alert.alert(t('Could not open this picture'), t('Please choose a PNG or JPG picture of your logo.'))}
                />
              </View>
            ) : (
              <TouchableOpacity style={[styles.square, styles.empty]} onPress={pick} accessibilityLabel={t('Choose your logo')}>
                <Ionicons name="image-outline" size={44} color={Colors.mediumGray} />
              </TouchableOpacity>
            )}
          </View>

          {logo ? (
            <>
              <View style={styles.row}>
                <TouchableOpacity style={styles.option} onPress={() => resize(1 / STEP)} disabled={busy}>
                  <Ionicons name="remove" size={18} color={Colors.textPrimary} />
                  <Text style={styles.optionText}>{t('Smaller')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.option} onPress={() => resize(STEP)} disabled={busy}>
                  <Ionicons name="add" size={18} color={Colors.textPrimary} />
                  <Text style={styles.optionText}>{t('Bigger')}</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.row}>
                {[false, true].map((value) => (
                  <TouchableOpacity
                    key={String(value)}
                    style={[styles.option, dark === value && styles.optionActive]}
                    onPress={() => setDark(value)}
                    disabled={busy}
                    accessibilityState={{ selected: dark === value }}
                  >
                    <View style={[styles.dot, { backgroundColor: value ? '#000000' : '#FFFFFF' }]} />
                    <Text style={styles.optionText}>{value ? t('Black background') : t('White background')}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[styles.primaryBtn, (busy || !ready) && { opacity: 0.6 }]} onPress={save} disabled={busy || !ready}>
                {busy ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.primaryText}>{t('Save logo')}</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.linkBtn} onPress={pick} disabled={busy}>
                <Text style={styles.linkText}>{t('Choose another picture')}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.help}>{t('Your logo shows on your profile, your posts and every piece you sell.')}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={pick}>
                <Text style={styles.primaryText}>{t('Choose your logo')}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </SafeAreaView>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.base },
  headerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary },
  content: { alignItems: 'center', paddingHorizontal: Spacing.base, paddingTop: Spacing.base },
  circle: {
    width: PREVIEW,
    height: PREVIEW,
    borderRadius: PREVIEW / 2,
    overflow: 'hidden',
    marginBottom: Spacing.xl,
  },
  square: { width: PREVIEW, height: PREVIEW, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  empty: { backgroundColor: Colors.white },
  help: { fontSize: Typography.fontSize.base, color: Colors.textSecondary, textAlign: 'center', lineHeight: 21, marginBottom: Spacing.xl },
  row: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md, alignSelf: 'stretch' },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    paddingVertical: 11,
    paddingHorizontal: Spacing.sm,
  },
  optionActive: { borderColor: Colors.primary },
  optionText: { fontSize: Typography.fontSize.sm, fontWeight: '600', color: Colors.textPrimary },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: Colors.cardBorder },
  primaryBtn: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    marginTop: Spacing.sm,
  },
  primaryText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '700' },
  linkBtn: { padding: Spacing.base },
  linkText: { color: Colors.primary, fontSize: Typography.fontSize.base, fontWeight: '600' },
});
