import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
  Image,
  Switch,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
  FlatList,
  KeyboardAvoidingView,
  Keyboard,
} from 'react-native';
import AppModal from '../components/AppModal';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { supabase } from '../lib/supabase';
import { useCloset } from '../context/ClosetContext';
import KeyboardDoneBar, { KEYBOARD_DONE_ID } from '../components/KeyboardDoneBar';
import { useOutfit } from '../context/OutfitContext';
import SizePicker from '../components/SizePicker';
import { cleanUpPhoto, originalOfFilledPhoto } from '../lib/cleanPhoto';
import { pickerCategories, useCategories } from '../context/CategoryContext';
import { t } from '../i18n';
import PrintPicker from '../components/PrintPicker';
import PrintSwatch from '../components/PrintSwatch';
import { SavedChoice, loadSavedChoices as fetchSavedChoices } from '../lib/wardrobeChoices';

// Upload a local image URI to Supabase Storage and return the public URL
// Throws with the real reason when the upload fails, so the person sees it.
async function uploadImageToSupabase(localUri: string): Promise<string> {
  try {
    // getSession reads the saved sign-in on the phone (refreshing it if needed) instead of asking the server first.
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) throw new Error(t('You are signed out ({message}). Please sign in again.', { message: sessionError?.message ?? 'no session' }));
    // A photo cleaned up on the server is already saved in storage, so use it as it is.
    if (localUri.startsWith('https://')) return localUri;
    const response = await fetch(localUri);
    if (!response.ok) throw new Error(t('Unable to read the selected photo ({status}).', { status: response.status }));
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0) throw new Error(t('The selected photo was empty.'));

    const ext = localUri.match(/\.([a-zA-Z0-9]+)(?:\?.*)?$/)?.[1] ?? 'jpg';
    let filePath = `${user.id}/${Date.now()}.${ext}`;
    const contentType = response.headers.get('content-type') || 'image/jpeg';
    const send = () => supabase.storage
      .from('clothing-photos')
      .upload(filePath, arrayBuffer, { contentType, upsert: false });
    // One retry under a new name: a weak phone connection often fails only the first time.
    let { error: uploadError } = await send();
    if (uploadError) {
      filePath = `${user.id}/${Date.now()}-retry.${ext}`;
      ({ error: uploadError } = await send());
    }
    if (uploadError) {
      console.error('Upload error:', uploadError);
      throw new Error(t('Photo upload: {message} ({contentType}, {round} KB)', { message: uploadError.message, contentType: contentType, round: Math.round(arrayBuffer.byteLength / 1024) }));
    }
    const { data } = supabase.storage.from('clothing-photos').getPublicUrl(filePath);
    return data.publicUrl;
  } catch (err: any) {
    console.error('uploadImageToSupabase error:', err);
    throw new Error(err?.message ?? String(err));
  }
}


const STYLE_TAGS = [
  'Casual', 'Chic', 'Career', 'Sexy', 'Chill', 'Boho', 'Sporty',
  'Elegant', 'Edgy', 'Minimalist', 'Romantic', 'Streetwear', 'Vintage', 'Preppy',
];

const SEASONS = ['Spring/Summer', 'Fall/Winter', 'All Season'];

const COLORS_LIST = [
  { name: 'White', hex: '#FFFFFF' },
  { name: 'Black', hex: '#1A1A1A' },
  { name: 'Navy', hex: '#1B2A4A' },
  { name: 'Beige', hex: '#D4B896' },
  { name: 'Brown', hex: '#7B4F2E' },
  { name: 'Pink', hex: '#F4A7B9' },
  { name: 'Red', hex: '#D93025' },
  { name: 'Green', hex: '#2E7D32' },
  { name: 'Blue', hex: '#1565C0' },
  { name: 'Gray', hex: '#9E9E9E' },
  { name: 'Yellow', hex: '#F9A825' },
  { name: 'Purple', hex: '#6A1B9A' },
];

const COLOR_PICKER_SWATCHES = [
  '#EF4444', '#F97316', '#FBBF24', '#84CC16', '#22C55E', '#14B8A6',
  '#06B6D4', '#3B82F6', '#6366F1', '#8B5CF6', '#A855F7', '#EC4899',
  '#F43F5E', '#7F1D1D', '#92400E', '#A16207', '#365314', '#166534',
  '#115E59', '#0E7490', '#1E3A8A', '#312E81', '#581C87', '#831843',
  '#F8FAFC', '#D1D5DB', '#9CA3AF', '#4B5563', '#1F2937', '#111827',
];

function colorHexForLabel(label: string): string {
  const value = label.trim().toLowerCase();
  if (value.includes('silver')) return '#C0C0C0';
  if (value.includes('gold')) return '#D4AF37';
  if (value.includes('burgundy') || value.includes('wine')) return '#800020';
  if (value.includes('coral')) return '#FF7F50';
  if (value.includes('orange')) return '#F97316';
  if (value.includes('lavender')) return '#A78BFA';
  if (value.includes('cream')) return '#FFF6DC';
  if (value.includes('teal')) return '#0F766E';
  if (value.includes('olive')) return '#708238';
  return '#8E8E93';
}

// ─── STEP 1: Photo Picker ────────────────────────────────────────────────────
function StepPickPhoto({
  onNext,
  onCancel,
  initialUri,
}: {
  onNext: (uri: string, wornUri: string | null) => void;
  onCancel: () => void;
  /** A photo shared to ModTok from another app (Photos, Instagram...), already chosen. */
  initialUri?: string | null;
}) {
  const [selectedUri, setSelectedUri] = useState<string | null>(null);
  // The photo as taken, kept so a clean-up can be undone.
  const [originalUri, setOriginalUri] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState<'clean' | 'worn' | null>(null);
  const isCleaned = !!selectedUri && selectedUri !== originalUri;

  const choosePhoto = (uri: string) => {
    setOriginalUri(uri);
    setSelectedUri(uri);
  };

  useEffect(() => {
    if (initialUri) choosePhoto(initialUri);
  }, [initialUri]);

  const cleanUp = async (look: 'clean' | 'worn') => {
    if (!originalUri || cleaning) return;
    setCleaning(look);
    try {
      const { imageUrl } = await cleanUpPhoto(originalUri, look);
      setSelectedUri(imageUrl);
    } catch (error: any) {
      Alert.alert(look === 'worn' ? t('Fill it out, as if worn') : t('Clean up background'), error?.message ?? t('The clean-up did not work. Please try again.'));
    } finally {
      setCleaning(null);
    }
  };

  const openLibrary = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), t('Photo library access is required.'));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.9,
    });
    if (!result.canceled && result.assets.length > 0) {
      choosePhoto(result.assets[0].uri);
    }
  };

  const openCamera = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), t('Camera access is required.'));
        return;
      }
    }
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [3, 4],
      quality: 0.9,
    });
    if (!result.canceled && result.assets.length > 0) {
      choosePhoto(result.assets[0].uri);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onCancel}>
          <Text style={styles.cancelText}>{t('Cancel')}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Add a photo')}</Text>
        <TouchableOpacity
          onPress={() => selectedUri && !cleaning && onNext(selectedUri, isCleaned && !originalOfFilledPhoto(selectedUri) ? originalUri : null)}
          disabled={!selectedUri || !!cleaning}
        >
          <Text style={[styles.nextText, (!selectedUri || cleaning) && styles.nextTextDisabled]}>{t('Next')}</Text>
        </TouchableOpacity>
      </View>

      {/* Preview of selected photo */}
      <View style={styles.photoPreviewArea}>
        {selectedUri ? (
          <>
            <Image
              source={{ uri: selectedUri }}
              style={[styles.fullPreview, isCleaned && styles.cleanPreview]}
              resizeMode={isCleaned ? 'contain' : 'cover'}
            />
            {cleaning ? (
              <View style={styles.cleaningOverlay}>
                <ActivityIndicator color={Colors.white} size="large" />
                <Text style={styles.cleaningText}>{cleaning === 'worn' ? t('Filling out your piece. This takes about 30 seconds...') : t('Cleaning up the background...')}</Text>
              </View>
            ) : (
              <View style={styles.cleanActions}>
                {isCleaned ? (
                  <TouchableOpacity style={styles.cleanBtn} onPress={() => setSelectedUri(originalUri)}>
                    <Ionicons name="arrow-undo-outline" size={18} color={Colors.textPrimary} />
                    <Text style={styles.cleanBtnText}>{t('Back to my photo')}</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <TouchableOpacity style={[styles.cleanBtn, styles.wornLookBtn]} onPress={() => void cleanUp('worn')}>
                      <Ionicons name="sparkles" size={18} color={Colors.white} />
                      <Text style={[styles.cleanBtnText, styles.wornLookText]}>{t('Fill it out, as if worn')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.cleanBtn} onPress={() => void cleanUp('clean')}>
                      <Ionicons name="cut-outline" size={18} color={Colors.textPrimary} />
                      <Text style={styles.cleanBtnText}>{t('Clean up background')}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </>
        ) : (
          <View style={styles.photoPreviewPlaceholder}>
            <Ionicons name="image-outline" size={48} color={Colors.mediumGray} />
            <Text style={styles.photoPreviewPlaceholderText}>{t('No photo selected')}</Text>
          </View>
        )}
      </View>

      {/* Source buttons */}
      <View style={styles.sourceRow}>
        <TouchableOpacity style={styles.sourceBtn} onPress={openLibrary} disabled={!!cleaning}>
          <Ionicons name="images-outline" size={20} color={Colors.textPrimary} />
          <Text style={styles.sourceBtnText}>{t('Choose from Library')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.sourceBtn} onPress={openCamera} disabled={!!cleaning}>
          <Ionicons name="camera-outline" size={20} color={Colors.textPrimary} />
          <Text style={styles.sourceBtnText}>{t('Take a Photo')}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

// ─── STEP 2: Details ─────────────────────────────────────────────────────────
interface ItemFormData {
  name: string;
  category: string;
  brand: string;
  size: string;
  color: string;
  season: string;
  occasions: string[];
  price: string;
  tags: string[];
  imageUri: string;
}

function StepDetails({
  imageUri,
  onBack,
  onSave,
}: {
  imageUri: string;
  onBack: () => void;
  onSave: (data: ItemFormData) => void;
}) {
  const { width } = useWindowDimensions();
  const isNarrow = width < 480;

  const [caption, setCaption] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const { visibleCategories } = useCategories();
  const categoryChoices = pickerCategories(visibleCategories, selectedCategories);
  const [selectedStyleTags, setSelectedStyleTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [selectedSeason, setSelectedSeason] = useState('');
  const [selectedOccasions, setSelectedOccasions] = useState<string[]>([]);
  const [selectedColor, setSelectedColor] = useState('');
  const [brand, setBrand] = useState('');
  const [size, setSize] = useState('');
  const [price, setPrice] = useState('');
  const [savedChoices, setSavedChoices] = useState<SavedChoice[]>([]);
  const [showOccasionInput, setShowOccasionInput] = useState(false);
  const [newOccasion, setNewOccasion] = useState('');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [newColorChoice, setNewColorChoice] = useState('');
  const [pickerColorHex, setPickerColorHex] = useState('#D4AF37');
  const [showPrintPicker, setShowPrintPicker] = useState(false);
  const { occasions, addOccasion } = useOutfit();

  // One category per piece (the first one is what gets saved), so picking one replaces the last.
  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) => (prev[0] === cat ? [] : [cat]));
  };

  // Typing your own style and tapping Add turns it into a selected chip.
  const addCustomTag = () => {
    const tag = customTag.trim().replace(/\s+/g, ' ');
    if (!tag) return;
    const pretty = tag.charAt(0).toUpperCase() + tag.slice(1);
    setSelectedStyleTags((prev) => (prev.some((t) => t.toLowerCase() === pretty.toLowerCase()) ? prev : [...prev, pretty]));
    setCustomTag('');
  };

  // Adds a new occasion, or just selects it if that word is already there.
  const addNewOccasion = async () => {
    const label = newOccasion.trim().replace(/\s+/g, ' ');
    if (!label) return;
    const existing = occasions.find((occasion) => occasion.name.trim().toLowerCase() === label.toLowerCase());
    if (!existing) await addOccasion(label);
    const name = existing?.name ?? label;
    setSelectedOccasions((previous) => (previous.includes(name) ? previous : [...previous, name]));
  };

  const toggleStyleTag = (tag: string) => {
    setSelectedStyleTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const toggleOccasion = (occasion: string) => {
    setSelectedOccasions((previous) =>
      previous.includes(occasion)
        ? previous.filter((name) => name !== occasion)
        : [...previous, occasion],
    );
  };

  useEffect(() => {
    let active = true;

    async function loadSavedChoices() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const choices = await fetchSavedChoices(user.id);
      if (active) setSavedChoices(choices);
    }

    loadSavedChoices();
    return () => { active = false; };
  }, []);

  const addSavedChoice = async (
    choiceType: 'color',
    rawLabel: string,
    providedHex?: string,
  ): Promise<boolean> => {
    const label = rawLabel.trim();
    if (!label) return false;

    const existing = savedChoices.find(
      (choice) => choice.choice_type === choiceType && choice.label.toLowerCase() === label.toLowerCase(),
    );
    if (existing) {
      setSelectedColor(existing.label);
      return true;
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      Alert.alert(t('Sign in required'), t('Please sign in before saving a reusable choice.'));
      return false;
    }

    const colorHex = choiceType === 'color'
      ? (/^#[0-9A-Fa-f]{6}$/.test(providedHex ?? '') ? providedHex! : colorHexForLabel(label))
      : null;

    const { data, error } = await supabase
      .from('wardrobe_choices')
      .upsert(
        { user_id: user.id, choice_type: choiceType, label, color_hex: colorHex },
        { onConflict: 'user_id,choice_type,label' },
      )
      .select('id, choice_type, label, color_hex')
      .single();

    if (error || !data) {
      Alert.alert(t('Could not save color'), t('Please run the attached color repair in Supabase, then try one more time.'));
      return false;
    }

    const choice = data as SavedChoice;
    setSavedChoices((previous) => {
      const withoutDuplicate = previous.filter((saved) => saved.id !== choice.id);
      return [...withoutDuplicate, choice];
    });
    setSelectedColor(choice.label);
    return true;
  };

  const savePickedColor = async () => {
    if (!newColorChoice.trim()) {
      Alert.alert(t('Name your color'), t('For example: Gold, Metallic Silver, or Cherry Red.'));
      return;
    }
    const saved = await addSavedChoice('color', newColorChoice, pickerColorHex);
    if (!saved) return;
    setNewColorChoice('');
    setShowColorPicker(false);
  };

  const handleSave = () => {
    if (selectedCategories.length === 0) {
      Alert.alert(t('Category Required'), t('Please select at least one category.'));
      return;
    }
    onSave({
      name: caption.trim() || selectedCategories[0],
      category: selectedCategories[0],
      brand,
      size,
      color: selectedColor,
      season: selectedSeason,
      occasions: selectedOccasions,
      price,
      tags: customTag.trim()
        ? [...selectedStyleTags, customTag.trim()]
        : selectedStyleTags,
      imageUri,
    });
  };

  const savedColors = savedChoices.filter((choice) => choice.choice_type === 'color');

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.cancelText}>{t('Cancel')}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('New Item')}</Text>
        <TouchableOpacity onPress={() => { Keyboard.dismiss(); handleSave(); }}>
          <Text style={styles.saveText}>{t('Save')}</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* Thumbnail + Caption */}
        <View style={styles.thumbCaptionRow}>
          <Image source={{ uri: imageUri }} style={styles.thumbnail} resizeMode="cover" />
          <TextInput
            style={styles.captionInput}
            placeholder={t('Write Caption')}
            placeholderTextColor={Colors.primary}
            value={caption}
            onChangeText={setCaption}
            multiline
            textAlignVertical="top"
          />
        </View>

        {/* Brand & Price */}
        <View style={[styles.fieldRow, isNarrow && styles.fieldRowNarrow]}>
          <View style={styles.fieldHalf}>
            <Text style={styles.fieldLabel}>{t('Brand')}</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder={t('e.g. Zara')}
              placeholderTextColor={Colors.mediumGray}
              value={brand}
              onChangeText={setBrand}
            />
          </View>
          <View style={styles.fieldHalf}>
            <Text style={styles.fieldLabel}>{t('Price ($)')}</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="0.00"
              placeholderTextColor={Colors.mediumGray}
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              inputAccessoryViewID={KEYBOARD_DONE_ID}
            />
          </View>
        </View>

        {/* Choose Category */}
        <Text style={styles.sectionLabel}>{t('Choose category')}</Text>
        <Text style={styles.sectionSub}>{t('Tap one. Change which categories you see in Sort, Edit categories.')}</Text>
        <View style={styles.tagGrid}>
          {categoryChoices.map((cat) => {
            const isActive = selectedCategories[0] === cat;
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.tagPill, isActive && styles.tagPillActive]}
                onPress={() => toggleCategory(cat)}
                activeOpacity={0.7}
              >
                <Text style={[styles.tagPillText, isActive && styles.tagPillTextActive]}>{t(cat)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Size */}
        <Text style={styles.sectionLabel}>{t('Size')}</Text>
        <Text style={styles.sectionSub}>{t('Tap your size, or type another one.')}</Text>
        <View style={styles.sizeBlock}>
          <SizePicker category={selectedCategories[0]} value={size} onChange={setSize} />
        </View>

        {/* Style Tags */}
        <Text style={styles.sectionLabel}>{t('Style')}</Text>
        <Text style={styles.sectionSub}>{t('Tag the vibe of this piece')}</Text>
        <View style={styles.tagGrid}>
          {Array.from(new Set([...STYLE_TAGS, ...selectedStyleTags])).map((tag) => {
            const isActive = selectedStyleTags.includes(tag);
            return (
              <TouchableOpacity
                key={tag}
                style={[styles.tagPill, isActive && styles.tagPillActive]}
                onPress={() => toggleStyleTag(tag)}
                activeOpacity={0.7}
              >
                <Text style={[styles.tagPillText, isActive && styles.tagPillTextActive]}>
                  {t(tag)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <View style={styles.customTagRow}>
          <TextInput
            style={[styles.customFieldInput, { flex: 1, marginTop: 0 }]}
            placeholder={t('Add your own style (e.g. Sporting)')}
            placeholderTextColor={Colors.mediumGray}
            value={customTag}
            onChangeText={setCustomTag}
            onSubmitEditing={addCustomTag}
            returnKeyType="done"
          />
          <TouchableOpacity
            style={[styles.customTagAdd, !customTag.trim() && { opacity: 0.4 }]}
            onPress={addCustomTag}
            disabled={!customTag.trim()}
          >
            <Ionicons name="add" size={18} color={Colors.white} />
            <Text style={styles.customTagAddText}>{t('Add')}</Text>
          </TouchableOpacity>
        </View>

        {/* Season */}
        <Text style={styles.sectionLabel}>{t('Season')}</Text>
        <Text style={styles.sectionSub}>{t('Choose the time of year this piece works best.')}</Text>
        <View style={styles.seasonRow}>
          {SEASONS.map((season) => (
            <TouchableOpacity
              key={season}
              onPress={() => setSelectedSeason(season)}
              style={[styles.seasonPill, selectedSeason === season && styles.seasonPillActive]}
            >
              <Text style={[styles.seasonPillText, selectedSeason === season && styles.seasonPillTextActive]}>
                {t(season)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Shared occasions */}
        <Text style={styles.sectionLabel}>{t('Occasions')}</Text>
        <Text style={styles.sectionSub}>{t('Optional — select every occasion this piece can work for.')}</Text>
        <View style={styles.seasonRow}>
          {occasions.filter((occasion, index, all) => all.findIndex((o) => o.name.trim().toLowerCase() === occasion.name.trim().toLowerCase()) === index).map((occasion) => {
            const isSelected = selectedOccasions.includes(occasion.name);
            return (
              <TouchableOpacity
                key={occasion.id}
                onPress={() => toggleOccasion(occasion.name)}
                style={[styles.seasonPill, isSelected && styles.seasonPillActive]}
              >
                <Text style={[styles.seasonPillText, isSelected && styles.seasonPillTextActive]}>{occasion.name}</Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity style={styles.addChoicePill} onPress={() => setShowOccasionInput(true)}>
            <Ionicons name="add" size={15} color={Colors.primary} />
            <Text style={styles.addChoicePillText}>{t('Add occasion')}</Text>
          </TouchableOpacity>
        </View>
        {showOccasionInput && (
          <View style={styles.choiceInputRow}>
            <TextInput
              style={[styles.customFieldInput, styles.choiceInput]}
              placeholder={t('e.g. Vacation, Wedding, Work')}
              placeholderTextColor={Colors.mediumGray}
              value={newOccasion}
              onChangeText={setNewOccasion}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={async () => {
                await addNewOccasion();
                setNewOccasion('');
                setShowOccasionInput(false);
              }}
            />
            <TouchableOpacity
              style={styles.choiceAddButton}
              onPress={async () => {
                await addNewOccasion();
                setNewOccasion('');
                setShowOccasionInput(false);
              }}
            >
              <Text style={styles.choiceAddButtonText}>{t('Add')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Color */}
        <Text style={styles.sectionLabel}>{t('Color')}</Text>
        <View style={styles.colorGrid}>
          {COLORS_LIST.map((color) => {
            const isSelected = selectedColor === color.name;
            return (
              <TouchableOpacity
                key={color.name}
                style={styles.colorItem}
                onPress={() => setSelectedColor(color.name)}
                activeOpacity={0.8}
              >
                <View style={[
                  styles.colorSwatch,
                  { backgroundColor: color.hex },
                  color.name === 'White' && styles.colorSwatchBorder,
                  isSelected && styles.colorSwatchSelected,
                ]}>
                  {isSelected && (
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={['White', 'Beige', 'Yellow'].includes(color.name) ? Colors.black : Colors.white}
                    />
                  )}
                </View>
                <Text style={[styles.colorLabel, isSelected && styles.colorLabelActive]}>
                  {t(color.name)}
                </Text>
              </TouchableOpacity>
            );
          })}
          {savedColors.map((choice) => {
            const isSelected = selectedColor === choice.label;
            const hex = choice.color_hex || colorHexForLabel(choice.label);
            return (
              <TouchableOpacity
                key={choice.id}
                style={styles.colorItem}
                onPress={() => setSelectedColor(choice.label)}
                activeOpacity={0.8}
              >
                <PrintSwatch patternUrl={choice.pattern_url} hex={hex} style={isSelected && styles.colorSwatchSelected}>
                  {isSelected && (
                    <View style={choice.pattern_url ? styles.printCheck : undefined}>
                      <Ionicons name="checkmark" size={14} color={Colors.white} />
                    </View>
                  )}
                </PrintSwatch>
                <Text style={[styles.colorLabel, isSelected && styles.colorLabelActive]} numberOfLines={1}>
                  {choice.label}
                </Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            style={styles.colorItem}
            onPress={() => {
              setNewColorChoice('');
              setPickerColorHex('#D4AF37');
              setShowColorPicker(true);
            }}
            activeOpacity={0.8}
          >
            <View style={[styles.colorSwatch, styles.addColorSwatch]}>
              <Ionicons name="add" size={20} color={Colors.primary} />
            </View>
            <Text style={styles.colorLabel}>{t('Add color')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.colorItem}
            onPress={() => { Keyboard.dismiss(); setShowPrintPicker(true); }}
            activeOpacity={0.8}
          >
            <View style={[styles.colorSwatch, styles.addColorSwatch]}>
              <Ionicons name="crop-outline" size={18} color={Colors.primary} />
            </View>
            <Text style={styles.colorLabel}>{t('Add print')}</Text>
          </TouchableOpacity>
        </View>

        <PrintPicker
          visible={showPrintPicker}
          imageUri={imageUri}
          onClose={() => setShowPrintPicker(false)}
          onSaved={(choice) => {
            setSavedChoices((previous) => [...previous.filter((saved) => saved.id !== choice.id), choice]);
            setSelectedColor(choice.label);
          }}
        />

        <AppModal
          sheet
          visible={showColorPicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowColorPicker(false)}
        >
          <View style={styles.colorPickerOverlay}>
            <KeyboardAvoidingView
              style={styles.colorPickerKeyboard}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              <View style={styles.colorPickerSheet}>
                <View style={styles.colorPickerHeader}>
                  <Text style={styles.colorPickerTitle}>{t('Pick a color')}</Text>
                  <TouchableOpacity onPress={() => setShowColorPicker(false)}>
                    <Ionicons name="close" size={24} color={Colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.colorPickerHint}>{t('1. Tap a shade first')}</Text>
                <View style={styles.pickerSwatchGrid}>
                  {COLOR_PICKER_SWATCHES.map((hex) => (
                    <TouchableOpacity
                      key={hex}
                      onPress={() => setPickerColorHex(hex)}
                      style={[
                        styles.pickerSwatch,
                        { backgroundColor: hex },
                        pickerColorHex === hex && styles.pickerSwatchSelected,
                      ]}
                      activeOpacity={0.8}
                    >
                      {pickerColorHex === hex && <Ionicons name="checkmark" size={16} color={Colors.white} />}
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.colorPreviewRow}>
                  <View style={[styles.colorPreview, { backgroundColor: pickerColorHex }]} />
                  <TextInput
                    style={styles.colorNameInput}
                    placeholder={t('2. Name it (e.g. Camel)')}
                    placeholderTextColor={Colors.mediumGray}
                    value={newColorChoice}
                    onChangeText={setNewColorChoice}
                    returnKeyType="done"
                    onSubmitEditing={savePickedColor}
                  />
                </View>

                <TouchableOpacity style={styles.savePickedColorButton} onPress={savePickedColor}>
                  <Text style={styles.savePickedColorButtonText}>{t('Save color')}</Text>
                </TouchableOpacity>
              </View>
            </KeyboardAvoidingView>
          </View>
        </AppModal>

        <View style={{ height: 100 }} />
      </ScrollView>
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

// ─── Main Screen (orchestrates steps) ────────────────────────────────────────
export default function AddItemScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // A photo shared to ModTok from another app opens here, ready to add.
  const sharedPhoto: string | null = route?.params?.sharedPhoto ?? null;
  const sharedAt: number | undefined = route?.params?.sharedAt;
  const { addItem } = useCloset();
  const [step, setStep] = useState<1 | 2>(1);
  const [imageUri, setImageUri] = useState<string | null>(null);
  // When the background is cleaned up, the original photo (often you wearing it) is kept too.
  const [wornUri, setWornUri] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (sharedPhoto) {
      setImageUri(null);
      setWornUri(null);
      setStep(1);
    }
  }, [sharedAt]);

  const handleNext = (uri: string, originalUri: string | null) => {
    // The shared photo is used now; don't offer it again for the next piece.
    if (sharedPhoto) navigation.setParams({ sharedPhoto: undefined });
    setImageUri(uri);
    setWornUri(originalUri);
    setStep(2);
  };

  const handleSave = async (itemData: ItemFormData) => {
    setSaving(true);
    try {
      // Upload photo to Supabase Storage
      const imageUrl = await uploadImageToSupabase(itemData.imageUri);
      // The "Me wearing it" photo is extra: if it fails, still save the piece.
      const wornImage = wornUri ? await uploadImageToSupabase(wornUri).catch(() => null) : null;
      // Save item to database via context
      const savedItem = await addItem({
        name: itemData.name,
        category: itemData.category,
        brand: itemData.brand || undefined,
        size: itemData.size || undefined,
        color: itemData.color || undefined,
        season: itemData.season || undefined,
        occasions: itemData.occasions,
        price: itemData.price ? parseFloat(itemData.price) : undefined,
        image: imageUrl,
        image_url: imageUrl,
        wornImage,
        tags: itemData.tags,
        isFavorite: false,
      });
      if (!savedItem) {
        throw new Error(t('The item could not be saved.'));
      }
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        setImageUri(null);
        setWornUri(null);
        setStep(1);
      }, 1200);
    } catch (err: any) {
      Alert.alert(t('Could not save item'), t('{message}\n\nPlease take a screenshot of this message.', { message: err?.message ?? String(err) }));
      console.error('handleSave error:', err);
    } finally {
      setSaving(false);
    }
  };

  if (step === 1) {
    return (
      <StepPickPhoto
        key={sharedAt ?? 'add'}
        initialUri={sharedPhoto}
        onNext={handleNext}
        onCancel={() => navigation.goBack()}
      />
    );
  }

  return (
    <>
      <StepDetails
        imageUri={imageUri!}
        onBack={() => setStep(1)}
        onSave={handleSave}
      />
      {saving && (
        <View style={[styles.savedToast, { backgroundColor: Colors.primary }]}>
          <ActivityIndicator size="small" color={Colors.white} />
          <Text style={styles.savedToastText}>{t('Saving to your closet...')}</Text>
        </View>
      )}
      {saved && (
        <View style={styles.savedToast}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.white} />
          <Text style={styles.savedToastText}>{t('Item saved to your closet!')}</Text>
        </View>
      )}
    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  customTagRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
  customTagAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.primary, borderRadius: BorderRadius.pill, paddingHorizontal: Spacing.base, paddingVertical: Spacing.md },
  customTagAddText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.sm },
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  cancelText: {
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
    fontWeight: '500',
    minWidth: 56,
  },
  headerTitle: {
    flex: 1,
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  nextText: {
    fontSize: Typography.fontSize.base,
    color: Colors.primary,
    fontWeight: '700',
    minWidth: 56,
    textAlign: 'right',
  },
  nextTextDisabled: {
    color: Colors.mediumGray,
  },
  saveText: {
    fontSize: Typography.fontSize.base,
    color: Colors.primary,
    fontWeight: '700',
    minWidth: 56,
    textAlign: 'right',
  },
  // Step 1
  photoPreviewArea: {
    flex: 1,
    backgroundColor: Colors.black,
  },
  fullPreview: {
    flex: 1,
    width: '100%',
  },
  cleanPreview: {
    backgroundColor: Colors.white,
  },
  cleanActions: {
    position: 'absolute',
    bottom: Spacing.base,
    alignSelf: 'center',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  wornLookBtn: { backgroundColor: Colors.primary },
  wornLookText: { color: Colors.white },
  cleanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  cleanBtnText: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  cleaningOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  cleaningText: {
    textAlign: 'center',
    paddingHorizontal: Spacing.base,
    color: Colors.white,
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
  },
  photoPreviewPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  photoPreviewPlaceholderText: {
    color: Colors.mediumGray,
    fontSize: Typography.fontSize.base,
  },
  sourceRow: {
    flexDirection: 'row',
    backgroundColor: Colors.white,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    // Keep the photo-source buttons clear of the app's floating tab bar.
    paddingBottom: 92,
  },
  sourceBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.base,
    gap: Spacing.sm,
  },
  sourceBtnText: {
    fontSize: Typography.fontSize.base,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  // Step 2
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.base,
  },
  thumbCaptionRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.base,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.md,
  },
  thumbnail: {
    width: 90,
    height: 110,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.lightGray,
  },
  captionInput: {
    flex: 1,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    textAlignVertical: 'top',
    paddingTop: 0,
  },
  fieldRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.base,
  },
  fieldRowNarrow: {
    flexDirection: 'column',
  },
  fieldHalf: { flex: 1 },
  sizeBlock: { marginBottom: Spacing.base },
  fieldLabel: {
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    fontWeight: '600',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  fieldInput: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.sm,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  sectionLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 4,
    marginTop: Spacing.sm,
  },
  sectionSub: {
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  // Category list (switch style)
  listCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    overflow: 'hidden',
    marginBottom: Spacing.base,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.base,
  },
  listRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  listRowText: {
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    marginLeft: Spacing.md,
    fontWeight: '500',
  },
  // Style Tags
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.base,
  },
  tagPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  tagPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  tagPillText: {
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  tagPillTextActive: {
    color: Colors.white,
  },
  customFieldInput: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    marginBottom: Spacing.base,
  },
  addChoicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
    backgroundColor: Colors.white,
  },
  addChoicePillText: {
    color: Colors.primary,
    fontSize: Typography.fontSize.xs,
    fontWeight: '700',
  },
  choiceInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.base,
  },
  choiceInput: {
    flex: 1,
    marginBottom: 0,
  },
  choiceAddButton: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceAddButtonText: {
    color: Colors.white,
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  // Season
  seasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.base,
  },
  seasonPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  seasonPillActive: {
    backgroundColor: Colors.black,
    borderColor: Colors.black,
  },
  seasonPillText: {
    fontSize: Typography.fontSize.xs,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  seasonPillTextActive: { color: Colors.white },
  // Color
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    marginBottom: Spacing.base,
  },
  colorItem: {
    alignItems: 'center',
    gap: 4,
    width: 44,
  },
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchBorder: {
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
  },
  colorSwatchSelected: {
    borderWidth: 3,
    borderColor: Colors.primary,
  },
  printCheck: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  addColorSwatch: {
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
  },
  colorPickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  colorPickerKeyboard: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  colorPickerSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: BorderRadius.xl,
    borderTopRightRadius: BorderRadius.xl,
    padding: Spacing.lg,
    paddingBottom: 42,
  },
  colorPickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.base,
  },
  colorPickerTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  colorPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.base,
  },
  colorPreview: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
  },
  colorNameInput: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: Typography.fontSize.sm,
  },
  colorPickerHint: {
    color: Colors.textSecondary,
    fontSize: Typography.fontSize.xs,
    marginBottom: Spacing.sm,
    fontWeight: '600',
  },
  pickerSwatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: Spacing.lg,
  },
  pickerSwatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  pickerSwatchSelected: {
    borderWidth: 3,
    borderColor: Colors.black,
  },
  savePickedColorButton: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  savePickedColorButtonText: {
    color: Colors.white,
    fontSize: Typography.fontSize.base,
    fontWeight: '800',
  },
  colorLabel: {
    fontSize: 10,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  colorLabelActive: {
    color: Colors.primary,
    fontWeight: '700',
  },
  // Toast
  savedToast: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.green,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  savedToastText: {
    color: Colors.white,
    fontWeight: '600',
    fontSize: Typography.fontSize.sm,
  },
});
