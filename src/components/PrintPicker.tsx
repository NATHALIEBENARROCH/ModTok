import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import AppModal from './AppModal';
import { Ionicons } from '@expo/vector-icons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { uploadImageToSupabase } from '../lib/uploadImage';
import { SavedChoice, savePrintChoice } from '../lib/wardrobeChoices';
import { t } from '../i18n';

const PRINT_NAMES = ['Leopard', 'Floral', 'Stripes', 'Plaid', 'Polka dot', 'Zebra', 'Paisley', 'Houndstooth'];

type Frame = { x: number; y: number; size: number };

/** The photo can be on the phone (file://) or already online (https://). The cropper needs a local or data URI. */
async function readableUri(uri: string): Promise<string> {
  if (!uri.startsWith('http')) return uri;
  const response = await fetch(uri);
  if (!response.ok) throw new Error(t('Could not read that photo.'));
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t('Could not read that photo.')));
    reader.readAsDataURL(blob);
  });
}

/**
 * "Add print": the person drags a small square over the print on the piece's own photo,
 * names it (Leopard, Floral…), and it is saved as a round swatch they can pick like a color.
 */
export default function PrintPicker({
  visible,
  imageUri,
  onClose,
  onSaved,
}: {
  visible: boolean;
  imageUri?: string | null;
  onClose: () => void;
  onSaved: (choice: SavedChoice) => void;
}) {
  const { width: windowWidth } = useWindowDimensions();
  const box = Math.min(windowWidth - Spacing.lg * 2 - Spacing.base * 2, 360);
  const [photoSize, setPhotoSize] = useState<{ width: number; height: number } | null>(null);
  const [frame, setFrame] = useState<Frame>({ x: 0, y: 0, size: 80 });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Where the photo actually sits inside the square box (it is shown whole, letterboxed).
  const rect = useMemo(() => {
    if (!photoSize) return { left: 0, top: 0, width: box, height: box };
    const aspect = photoSize.width / photoSize.height;
    if (aspect >= 1) {
      const height = box / aspect;
      return { left: 0, top: (box - height) / 2, width: box, height };
    }
    const width = box * aspect;
    return { left: (box - width) / 2, top: 0, width, height: box };
  }, [photoSize, box]);

  const rectRef = useRef(rect);
  rectRef.current = rect;
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const dragStart = useRef<Frame>(frame);

  const clamp = (next: Frame): Frame => {
    const r = rectRef.current;
    const size = Math.max(36, Math.min(next.size, r.width, r.height));
    return {
      size,
      x: Math.max(r.left, Math.min(next.x, r.left + r.width - size)),
      y: Math.max(r.top, Math.min(next.y, r.top + r.height - size)),
    };
  };

  useEffect(() => {
    if (!visible) return;
    setName('');
    setPhotoSize(null);
    if (!imageUri) return;
    Image.getSize(
      imageUri,
      (width, height) => setPhotoSize({ width, height }),
      () => setPhotoSize({ width: 1, height: 1 }),
    );
  }, [visible, imageUri]);

  // Start with the square in the middle of the photo.
  useEffect(() => {
    const size = Math.round(Math.min(rect.width, rect.height) * 0.4);
    setFrame({ size, x: rect.left + (rect.width - size) / 2, y: rect.top + (rect.height - size) / 2 });
  }, [rect]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => { dragStart.current = frameRef.current; setDragging(true); },
      onPanResponderRelease: () => setDragging(false),
      onPanResponderTerminate: () => setDragging(false),
      onPanResponderMove: (_event, gesture) => {
        const start = dragStart.current;
        setFrame(clamp({ size: start.size, x: start.x + gesture.dx, y: start.y + gesture.dy }));
      },
    }),
  ).current;

  const resize = (factor: number) => {
    const current = frameRef.current;
    const size = current.size * factor;
    const centerX = current.x + current.size / 2;
    const centerY = current.y + current.size / 2;
    setFrame(clamp({ size, x: centerX - size / 2, y: centerY - size / 2 }));
  };

  const save = async () => {
    const label = name.trim().replace(/\s+/g, ' ');
    if (!label) {
      Alert.alert(t('Name your print'), t('For example: Leopard, Floral or Stripes.'));
      return;
    }
    if (!imageUri || !photoSize) return;
    setBusy(true);
    try {
      // Turn the square on screen into the same square on the full-size photo.
      const scaleX = photoSize.width / rect.width;
      const scaleY = photoSize.height / rect.height;
      const originX = Math.max(0, Math.round((frame.x - rect.left) * scaleX));
      const originY = Math.max(0, Math.round((frame.y - rect.top) * scaleY));
      const width = Math.min(Math.round(frame.size * scaleX), photoSize.width - originX);
      const height = Math.min(Math.round(frame.size * scaleY), photoSize.height - originY);

      const context = ImageManipulator.manipulate(await readableUri(imageUri));
      context.crop({ originX, originY, width, height });
      context.resize({ width: 240 });
      const rendered = await context.renderAsync();
      const swatch = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });

      const patternUrl = await uploadImageToSupabase(swatch.uri, 'print');
      if (!patternUrl) throw new Error(t('The print photo could not be uploaded. Please check your connection and try again.'));
      const choice = await savePrintChoice(label, patternUrl);
      onSaved(choice);
      onClose();
    } catch (error: any) {
      const message = String(error?.message ?? error);
      if (message === 'needs-sql') {
        Alert.alert(t('Could not save print'), t('Prints need a quick update in Supabase first (prints.sql). Please run it, then try again.'));
      } else if (message === 'signed-out') {
        Alert.alert(t('Sign in required'), t('Please sign in before saving a reusable choice.'));
      } else {
        Alert.alert(t('Could not save print'), message);
      }
    } finally {
      setBusy(false);
    }
  };

  // Live round preview of exactly what is inside the square.
  const preview = 64;
  const zoom = preview / frame.size;

  return (
    <AppModal sheet visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled" bounces={false} scrollEnabled={!dragging}>
            <View style={styles.header}>
              <Text style={styles.title}>{t('Add a print')}</Text>
              <TouchableOpacity onPress={onClose} disabled={busy}>
                <Ionicons name="close" size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>

            {!imageUri ? (
              <Text style={styles.hint}>{t('Add a photo of the piece first, then you can take its print.')}</Text>
            ) : (
              <>
                <Text style={styles.hint}>{t('1. Drag the square onto the print')}</Text>
                <View style={[styles.box, { width: box, height: box }]}>
                  <Image source={{ uri: imageUri }} style={{ width: box, height: box }} resizeMode="contain" />
                  {!!photoSize && (
                    <View
                      {...pan.panHandlers}
                      style={[styles.frame, { left: frame.x, top: frame.y, width: frame.size, height: frame.size }]}
                    />
                  )}
                  {!photoSize && <ActivityIndicator style={StyleSheet.absoluteFill} color={Colors.primary} />}
                </View>

                <View style={styles.sizeRow}>
                  <TouchableOpacity style={styles.sizeButton} onPress={() => resize(1 / 1.25)}>
                    <Ionicons name="remove" size={18} color={Colors.primary} />
                    <Text style={styles.sizeText}>{t('Smaller')}</Text>
                  </TouchableOpacity>
                  <View style={[styles.preview, { width: preview, height: preview, borderRadius: preview / 2 }]}>
                    <Image
                      source={{ uri: imageUri }}
                      resizeMode="stretch"
                      style={{
                        position: 'absolute',
                        width: rect.width * zoom,
                        height: rect.height * zoom,
                        left: -(frame.x - rect.left) * zoom,
                        top: -(frame.y - rect.top) * zoom,
                      }}
                    />
                  </View>
                  <TouchableOpacity style={styles.sizeButton} onPress={() => resize(1.25)}>
                    <Ionicons name="add" size={18} color={Colors.primary} />
                    <Text style={styles.sizeText}>{t('Bigger')}</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.hint}>{t('2. Name it')}</Text>
                <View style={styles.suggestions}>
                  {PRINT_NAMES.map((suggestion) => (
                    <TouchableOpacity
                      key={suggestion}
                      style={[styles.suggestion, name === t(suggestion) && styles.suggestionActive]}
                      onPress={() => setName(t(suggestion))}
                    >
                      <Text style={[styles.suggestionText, name === t(suggestion) && styles.suggestionTextActive]}>{t(suggestion)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder={t('Or type your own (e.g. Tropical)')}
                  placeholderTextColor={Colors.mediumGray}
                  value={name}
                  onChangeText={setName}
                  returnKeyType="done"
                  onSubmitEditing={save}
                />

                <TouchableOpacity style={[styles.saveButton, busy && { opacity: 0.6 }]} onPress={save} disabled={busy}>
                  {busy ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.saveText}>{t('Save print')}</Text>}
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  keyboard: { width: '100%', maxHeight: '94%' },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl,
    alignItems: 'center',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', alignSelf: 'stretch', marginBottom: Spacing.sm },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '800', color: Colors.textPrimary },
  hint: { alignSelf: 'stretch', fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textSecondary, marginVertical: Spacing.sm },
  box: { backgroundColor: '#FFFDF9', borderRadius: BorderRadius.md, overflow: 'hidden' },
  frame: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: Colors.white,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 0 },
  },
  sizeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.lg, marginTop: Spacing.md },
  sizeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  sizeText: { color: Colors.primary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  preview: { overflow: 'hidden', borderWidth: 2, borderColor: Colors.cardBorder, backgroundColor: Colors.lightGray },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, alignSelf: 'stretch' },
  suggestion: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  suggestionActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  suggestionText: { fontSize: Typography.fontSize.sm, fontWeight: '600', color: Colors.textPrimary },
  suggestionTextActive: { color: Colors.white },
  input: {
    alignSelf: 'stretch',
    marginTop: Spacing.md,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  saveButton: {
    alignSelf: 'stretch',
    marginTop: Spacing.lg,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  saveText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
});
