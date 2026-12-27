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
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AppModal from './AppModal';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { colorAt, hexToHsl, hslToHex, inkOn, nameForColor, readableUri, type Hsl } from '../lib/colorTools';
import { SavedChoice, saveColorChoice } from '../lib/wardrobeChoices';
import { t } from '../i18n';

/** Starting points. The sliders and the photo reach every shade in between. */
const SHADES = [
  '#F8FAFC', '#FFF6DC', '#E8DCC8', '#C19A6B', '#92400E', '#4B2E20', '#D1D5DB', '#9CA3AF', '#4B5563', '#111827',
  '#FAD9E0', '#EC4899', '#831843', '#F9C9A5', '#EF4444', '#7F1D1D', '#FBF0A8', '#FBBF24', '#F97316', '#A16207',
  '#C9EBD9', '#A3B18A', '#84CC16', '#22C55E', '#166534', '#365314', '#CFE0F0', '#A3B8D3', '#06B6D4', '#3B82F6',
  '#1E3A8A', '#115E59', '#C3B1E1', '#A855F7', '#6366F1', '#581C87',
];
const START = '#A3B8D3';
const RAINBOW = ['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FF0000'] as const;
const KNOB = 28;

function Slider({ label, value, colors, knobColor, onChange, onDragging }: {
  label: string;
  /** 0 to 1. */
  value: number;
  colors: readonly [string, string, ...string[]];
  knobColor: string;
  onChange: (value: number) => void;
  onDragging: (dragging: boolean) => void;
}) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ width, onChange, onDragging });
  latest.current = { width, onChange, onDragging };
  const start = useRef(0);

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      latest.current.onDragging(true);
      start.current = event.nativeEvent.locationX;
      move(start.current);
    },
    onPanResponderMove: (_event, gesture) => move(start.current + gesture.dx),
    onPanResponderRelease: () => latest.current.onDragging(false),
    onPanResponderTerminate: () => latest.current.onDragging(false),
  })).current;

  function move(x: number) {
    const track = latest.current.width - KNOB;
    if (track > 0) latest.current.onChange(Math.max(0, Math.min(1, (x - KNOB / 2) / track)));
  }

  return (
    <View
      style={styles.slider}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => onChange(Math.max(0, Math.min(1, value + (event.nativeEvent.actionName === 'increment' ? 0.05 : -0.05))))}
      {...pan.panHandlers}
    >
      <LinearGradient pointerEvents="none" colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.track} />
      <View pointerEvents="none" style={[styles.knob, { left: value * Math.max(0, width - KNOB), backgroundColor: knobColor }]} />
    </View>
  );
}

/**
 * "Pick a color": tap the piece in its own photo to take its exact color, start from a shade, or
 * use the sliders. ModTok suggests a name, and the color is saved to use again on other pieces.
 */
export default function ColorPicker({ visible, imageUri, takenNames, onClose, onSaved }: {
  visible: boolean;
  imageUri?: string | null;
  /** Names already used by a color or print, so a new shade never hides behind an old one. */
  takenNames: string[];
  onClose: () => void;
  onSaved: (choice: SavedChoice) => void;
}) {
  const window = useWindowDimensions();
  const boxWidth = window.width - Spacing.lg * 2;
  const boxHeight = Math.min(230, window.height * 0.27);
  const [color, setColor] = useState<Hsl>(hexToHsl(START));
  const [typedName, setTypedName] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [tap, setTap] = useState<{ x: number; y: number } | null>(null);
  const [missed, setMissed] = useState(false);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const lastTap = useRef(0);
  const hex = hslToHex(color);

  useEffect(() => {
    lastTap.current += 1;
    if (!visible) return undefined;
    let active = true;
    setColor(hexToHsl(START));
    setTypedName(null);
    setPhoto(null);
    setTap(null);
    setMissed(false);
    setReading(false);
    if (imageUri) {
      readableUri(imageUri)
        .then((uri) => Image.getSize(uri, (width, height) => active && setPhoto({ uri, width, height }), () => {}))
        .catch(() => {}); // The shades and sliders still work without the photo.
    }
    return () => { active = false; };
  }, [visible, imageUri]);

  // Where the photo sits inside its box (it is shown whole).
  const rect = useMemo(() => {
    if (!photo) return null;
    const scale = Math.min(boxWidth / photo.width, boxHeight / photo.height);
    return { width: photo.width * scale, height: photo.height * scale };
  }, [photo, boxWidth, boxHeight]);

  const suggestedName = useMemo(() => {
    const base = nameForColor(hex);
    const taken = new Set(takenNames.map((name) => name.trim().toLowerCase()));
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n += 1) name = `${base} ${n}`;
    return name;
  }, [hex, takenNames]);
  const name = typedName ?? suggestedName;

  const takeFromPhoto = async (x: number, y: number) => {
    if (!photo || !rect) return;
    const turn = ++lastTap.current;
    setTap({ x, y });
    setMissed(false);
    setReading(true);
    try {
      const found = await colorAt(photo.uri, photo, x / rect.width, y / rect.height);
      if (turn !== lastTap.current) return;
      if (found) setColor(hexToHsl(found));
      else setMissed(true);
    } catch (error) {
      console.warn('Could not read the color', error);
      if (turn === lastTap.current) Alert.alert(t('Could not read that photo.'), t('Please use the shades or the sliders instead.'));
    } finally {
      if (turn === lastTap.current) setReading(false);
    }
  };

  /** Shades and sliders: the mark on the photo no longer shows where the color came from. */
  const choose = (next: Hsl) => {
    lastTap.current += 1;
    setReading(false);
    setMissed(false);
    setTap(null);
    setColor(next);
  };

  const save = async () => {
    const label = name.trim().replace(/\s+/g, ' ');
    if (!label) {
      Alert.alert(t('Name your color'), t('For example: Gold, Metallic Silver, or Cherry Red.'));
      return;
    }
    if (takenNames.some((taken) => taken.trim().toLowerCase() === label.toLowerCase())) {
      Alert.alert(t('You already have “{name}”', { name: label }), t('Please give this color another name.'));
      return;
    }
    setBusy(true);
    try {
      onSaved(await saveColorChoice(label, hex));
      onClose();
    } catch (error: any) {
      const signedOut = error?.message === 'signed-out';
      Alert.alert(
        signedOut ? t('Sign in required') : t('Could not save color'),
        signedOut ? t('Please sign in before saving a reusable choice.') : t('Please check your connection and try again.'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppModal sheet visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={[styles.sheetScroll, { maxHeight: window.height * 0.92 }]}
            contentContainerStyle={styles.sheet}
            keyboardShouldPersistTaps="handled"
            bounces={false}
            scrollEnabled={!dragging}
          >
            <View style={styles.header}>
              <Text style={styles.title}>{t('Pick a color')}</Text>
              <TouchableOpacity onPress={onClose} disabled={busy} hitSlop={10} accessibilityLabel={t('Close')}>
                <Ionicons name="close" size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>

            {!!photo && !!rect && (
              <>
                <Text style={styles.hint}>
                  {missed ? t('That’s the background. Tap on the piece itself.') : t('Tap the piece to take its exact color')}
                </Text>
                <View style={[styles.photoBox, { height: boxHeight }]}>
                  <View
                    style={rect}
                    onStartShouldSetResponder={() => true}
                    onResponderRelease={(event) => takeFromPhoto(event.nativeEvent.locationX, event.nativeEvent.locationY)}
                    accessibilityLabel={t('Tap the piece to take its exact color')}
                  >
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                      <Image source={{ uri: photo.uri }} style={styles.photo} resizeMode="contain" />
                      {!!tap && (
                        <View style={[styles.mark, { left: tap.x - 17, top: tap.y - 17, backgroundColor: missed || reading ? 'transparent' : hex }]}>
                          {reading && <ActivityIndicator size="small" color={Colors.white} />}
                        </View>
                      )}
                    </View>
                  </View>
                </View>
              </>
            )}

            <Text style={styles.hint}>{photo ? t('Or start from a shade') : t('Start from a shade')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shades} contentContainerStyle={styles.shadesContent} keyboardShouldPersistTaps="handled">
              {SHADES.map((shade) => (
                <TouchableOpacity
                  key={shade}
                  onPress={() => choose(hexToHsl(shade))}
                  style={[styles.shade, { backgroundColor: shade }, hex === shade && styles.shadeSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={nameForColor(shade)}
                >
                  {hex === shade && <Ionicons name="checkmark" size={16} color={inkOn(shade)} />}
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.hint}>{t('Then adjust it')}</Text>
            <Slider
              label={t('Color')}
              value={color.h / 360}
              colors={RAINBOW}
              knobColor={hslToHex({ h: color.h, s: 1, l: 0.5 })}
              onChange={(v) => choose({ ...color, h: v * 360, s: Math.max(color.s, 0.15) })}
              onDragging={setDragging}
            />
            <Slider
              label={t('Soft to bright')}
              value={color.s}
              colors={[hslToHex({ ...color, s: 0 }), hslToHex({ ...color, s: 1 })]}
              knobColor={hex}
              onChange={(v) => choose({ ...color, s: v })}
              onDragging={setDragging}
            />
            <Slider
              label={t('Dark to light')}
              value={color.l}
              colors={['#000000', hslToHex({ ...color, l: 0.5 }), '#FFFFFF']}
              knobColor={hex}
              onChange={(v) => choose({ ...color, l: v })}
              onDragging={setDragging}
            />

            <View style={styles.previewRow}>
              <View style={[styles.preview, { backgroundColor: hex }]} />
              <TextInput
                style={styles.input}
                placeholder={t('Name it (e.g. Camel)')}
                placeholderTextColor={Colors.mediumGray}
                value={name}
                onChangeText={setTypedName}
                selectTextOnFocus
                returnKeyType="done"
                onSubmitEditing={save}
              />
            </View>

            <TouchableOpacity style={[styles.saveButton, (busy || reading) && { opacity: 0.6 }]} onPress={save} disabled={busy || reading}>
              {busy ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.saveText}>{t('Save color')}</Text>}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.38)' },
  keyboard: { flex: 1, justifyContent: 'flex-end' },
  sheetScroll: { flexGrow: 0, backgroundColor: Colors.white, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
  sheet: { padding: Spacing.lg, paddingBottom: 42 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm },
  title: { fontSize: Typography.fontSize.lg, fontWeight: '800', color: Colors.textPrimary },
  hint: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, marginBottom: Spacing.sm, fontWeight: '600' },
  photoBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, borderRadius: BorderRadius.md, overflow: 'hidden', marginBottom: Spacing.md },
  photo: { width: '100%', height: '100%' },
  mark: {
    position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: Colors.white,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 4, shadowOffset: { width: 0, height: 1 },
  },
  shades: { marginHorizontal: -Spacing.lg, marginBottom: Spacing.md, flexGrow: 0 },
  shadesContent: { paddingHorizontal: Spacing.lg, gap: 10 },
  shade: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  shadeSelected: { borderWidth: 3, borderColor: Colors.black },
  slider: { height: 40, justifyContent: 'center' },
  track: { height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  knob: {
    position: 'absolute', width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 3, borderColor: Colors.white,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 3,
  },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: Spacing.sm, marginBottom: Spacing.base },
  preview: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: Colors.cardBorder },
  input: {
    flex: 1, minHeight: 46, backgroundColor: Colors.background, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder,
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, color: Colors.textPrimary, fontSize: Typography.fontSize.base,
  },
  saveButton: { backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingVertical: Spacing.md, alignItems: 'center' },
  saveText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
