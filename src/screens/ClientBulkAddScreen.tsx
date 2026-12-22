import React, { useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, Switch, Alert, Platform, ActivityIndicator } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import { CLOTHING_CATEGORIES } from '../data/categories';
import { uploadImageToSupabase } from '../lib/uploadImage';
import { cleanUpPhoto } from '../lib/cleanPhoto';
import { addPieceForClient } from '../lib/clientCloset';
import { useCloset } from '../context/ClosetContext';
import { t } from '../i18n';
import SizePicker from '../components/SizePicker';

type Status = 'waiting' | 'working' | 'done' | 'failed';
type QueuedPhoto = { key: string; uri: string; category: string; size: string; status: Status; note?: string };

// Stylist adds many pieces to a client's closet at once: pick a category, then choose
// or take photos. Each photo is uploaded, cleaned up (optional) and saved to the client.
// Brands use the same screen (own: true) to upload their collection to their own closet.
export default function ClientBulkAddScreen({ navigation, route }: { navigation: any; route: any }) {
  const { clientId, name, own, brandName } = route.params as { clientId?: string; name: string; own?: boolean; brandName?: string };
  const { addItem } = useCloset();
  const [category, setCategory] = useState('Tops');
  const [size, setSize] = useState('');
  const [cleanBackgrounds, setCleanBackgrounds] = useState(true);
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  const update = (key: string, changes: Partial<QueuedPhoto>) =>
    setQueue((list) => list.map((p) => (p.key === key ? { ...p, ...changes } : p)));

  const processPhotos = async (photos: QueuedPhoto[]) => {
    setBusy(true);
    let cleanOn = cleanBackgrounds;
    for (const photo of photos) {
      update(photo.key, { status: 'working' });
      try {
        let imageUrl: string | null = null;
        if (cleanOn) {
          try {
            imageUrl = (await cleanUpPhoto(photo.uri)).imageUrl;
          } catch (e: any) {
            // Daily clean-up limit or a hiccup: keep going with the original photo.
            cleanOn = false;
            update(photo.key, { note: t('Saved without clean-up') });
          }
        }
        if (!imageUrl) imageUrl = await uploadImageToSupabase(photo.uri, 'client-item');
        if (!imageUrl) throw new Error(t('Photo upload failed.'));
        if (own) {
          await addItem({ name: photo.category, category: photo.category, brand: brandName || undefined, image_url: imageUrl, tags: [], isFavorite: false });
        } else {
          await addPieceForClient(clientId!, { category: photo.category, size: photo.size, image_url: imageUrl });
        }
        update(photo.key, { status: 'done' });
      } catch (e: any) {
        update(photo.key, { status: 'failed', note: e?.message ?? t('Not saved') });
      }
    }
    setBusy(false);
  };

  const enqueue = (uris: string[]) => {
    const photos = uris.map((uri, i) => ({ key: `${Date.now()}-${i}`, uri, category, size, status: 'waiting' as Status }));
    setQueue((list) => [...photos, ...list]);
    void processPhotos(photos);
  };

  const choosePhotos = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') return Alert.alert(t('Permission needed'), t('Photo library access is required.'));
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: 30,
      quality: 0.9,
    });
    if (!result.canceled) enqueue(result.assets.map((a) => a.uri));
  };

  const takePhoto = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') return Alert.alert(t('Permission needed'), t('Camera access is required.'));
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    if (!result.canceled && result.assets.length > 0) {
      enqueue([result.assets[0].uri]);
      // Straight to the next piece, so a whole rail goes quickly.
      setTimeout(() => void takePhoto(), 400);
    }
  };

  const doneCount = queue.filter((p) => p.status === 'done').length;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={own ? t('Add to your collection') : t('Add to {name}\'s closet', { name: name })} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.step}>{t('1. What are you adding?')}</Text>
        <View style={styles.chips}>
          {CLOTHING_CATEGORIES.map((cat) => (
            <TouchableOpacity key={cat} style={[styles.chip, category === cat && styles.chipActive]} onPress={() => { setCategory(cat); setSize(''); }}>
              <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{cat}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Brands choose sizes and stock when they list each piece. */}
        {!own && (
          <>
            <Text style={styles.sizeTitle}>{t('Size (optional)')}</Text>
            <Text style={styles.cleanText}>{t('Goes on the next photos you add. Change it any time.')}</Text>
            <View style={styles.sizeBlock}>
              <SizePicker key={category} category={category} value={size} onChange={setSize} />
            </View>
          </>
        )}

        <View style={styles.cleanRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cleanTitle}>{t('Clean up backgrounds')}</Text>
            <Text style={styles.cleanText}>{t('Puts each piece on white. Up to 30 photos a day.')}</Text>
          </View>
          <Switch value={cleanBackgrounds} onValueChange={setCleanBackgrounds} trackColor={{ true: Colors.primary, false: Colors.lightGray }} />
        </View>

        <Text style={styles.step}>{t('2. Add photos')}</Text>
        <View style={styles.btnRow}>
          <TouchableOpacity style={styles.bigBtn} onPress={takePhoto}>
            <Ionicons name="camera-outline" size={22} color={Colors.white} />
            <Text style={styles.bigBtnText}>{t('Take photos')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.bigBtn, styles.bigBtnLight]} onPress={choosePhotos}>
            <Ionicons name="images-outline" size={22} color={Colors.textPrimary} />
            <Text style={[styles.bigBtnText, { color: Colors.textPrimary }]}>{t('Choose photos')}</Text>
          </TouchableOpacity>
        </View>

        {queue.length > 0 && (
          <Text style={styles.progress}>
            {busy ? <ActivityIndicator size="small" color={Colors.primary} /> : null} {own
              ? t('{done} of {total} added to your collection', { done: doneCount, total: queue.length })
              : t('{done} of {total} added to {name}\'s closet', { done: doneCount, total: queue.length, name })}
          </Text>
        )}
        <View style={styles.grid}>
          {queue.map((p) => (
            <View key={p.key} style={styles.tile}>
              <Image source={{ uri: p.uri }} style={styles.tileImage} />
              <View style={styles.tileBadge}>
                {p.status === 'working' ? <ActivityIndicator size="small" color={Colors.white} /> : (
                  <Ionicons
                    name={p.status === 'done' ? 'checkmark' : p.status === 'failed' ? 'alert' : 'time-outline'}
                    size={14}
                    color={Colors.white}
                  />
                )}
              </View>
              <Text style={styles.tileText} numberOfLines={1}>{p.note ?? p.category}</Text>
            </View>
          ))}
        </View>
        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.base },
  step: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.sm, marginTop: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  chipText: { fontSize: Typography.fontSize.sm, color: Colors.textPrimary },
  chipTextActive: { color: Colors.white, fontWeight: '600' },
  sizeTitle: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary, marginTop: Spacing.base },
  sizeBlock: { marginTop: Spacing.sm, marginBottom: Spacing.base },
  cleanRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, marginVertical: Spacing.base },
  cleanTitle: { fontSize: Typography.fontSize.base, fontWeight: '600', color: Colors.textPrimary },
  cleanText: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, marginTop: 2 },
  btnRow: { flexDirection: 'row', gap: Spacing.sm },
  bigBtn: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: 14 },
  bigBtnLight: { backgroundColor: Colors.white, borderWidth: 1, borderColor: Colors.cardBorder },
  bigBtnText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
  progress: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, marginTop: Spacing.base },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  tile: { width: '31%', aspectRatio: 0.8, backgroundColor: Colors.white, borderRadius: BorderRadius.md, overflow: 'hidden' },
  tileImage: { flex: 1 },
  tileBadge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  tileText: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, padding: 4, textAlign: 'center' },
});
