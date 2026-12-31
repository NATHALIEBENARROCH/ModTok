import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Switch,
  Alert,
  useWindowDimensions,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import AppModal from '../components/AppModal';
import * as ImagePicker from 'expo-image-picker';
import { originalOfFilledPhoto } from '../lib/cleanPhoto';
import { uploadImageToSupabase } from '../lib/uploadImage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useCloset } from '../context/ClosetContext';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import KeyboardDoneBar from '../components/KeyboardDoneBar';
import PriceInput from '../components/PriceInput';
import { CurrencyCode, priceCurrencyOf, useCurrency } from '../lib/currency';
import { ClothingItem } from '../context/ClosetContext';
import { supabase } from '../lib/supabase';
import { Occasion, useOutfit } from '../context/OutfitContext';
import TryOnSheet from '../components/TryOnSheet';
import { tryOnCategory } from '../lib/tryOn';
import SizePicker from '../components/SizePicker';
import ColorPicker from '../components/ColorPicker';
import PrintPicker from '../components/PrintPicker';
import PrintSwatch from '../components/PrintSwatch';
import { SavedChoice, loadSavedChoices as fetchSavedChoices } from '../lib/wardrobeChoices';
import { pickerCategories, useCategories } from '../context/CategoryContext';
import { t } from '../i18n';
import { useMarketplace } from '../context/MarketplaceContext';
import { formatMoney } from '../types/marketplace';


const DEFAULT_STYLE_TAGS = [
  'Casual', 'Chic', 'Career', 'Sexy', 'Chill', 'Boho', 'Sporty',
  'Elegant', 'Edgy', 'Minimalist', 'Romantic', 'Streetwear', 'Vintage', 'Preppy',
];

const DEFAULT_SEASONS = ['Spring/Summer', 'Fall/Winter', 'All Season'];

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

function fallbackColorHex(label: string): string {
  const value = label.toLowerCase();
  if (value.includes('silver')) return '#C0C0C0';
  if (value.includes('gold')) return '#D4AF37';
  if (value.includes('burgundy') || value.includes('wine')) return '#800020';
  if (value.includes('green')) return '#2E7D32';
  return '#8E8E93';
}

// Starts the file name of a saved try-on on a model, so its photo isn't titled "Me wearing it".
const MODEL_PHOTO = 'worn-on-model';

export default function ItemDetailScreen() {
  const { sellerCurrency, myListings, setListingSize } = useMarketplace();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isNarrow = width < 480;
  const route = useRoute<any>();
  const item: ClothingItem = route.params?.item;

  const { removeItem, updateItem } = useCloset();
  const { occasions, addOccasion, renameOccasion, deleteOccasion } = useOutfit();
  const [isFavorite, setIsFavorite] = useState(item?.isFavorite || false);
  const [saved, setSaved] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showCategoryAlert, setShowCategoryAlert] = useState(false);
  const [showTryOn, setShowTryOn] = useState(false);

  // Main photo and "me wearing it" photo, both changeable here.
  const [mainImage, setMainImage] = useState<string | undefined>(item?.image);
  const [wornImage, setWornImage] = useState<string | null>(item?.wornImage ?? null);
  const [feedPhoto, setFeedPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState<'main' | 'worn' | null>(null);

  // If there's no worn photo yet, show the photo from your own Feed post of this piece.
  useEffect(() => {
    if (!item?.id || item?.wornImage) return;
    let active = true;
    supabase.auth.getUser().then(async ({ data }) => {
      const userId = data.user?.id;
      if (!userId) return;
      const { data: posts } = await supabase
        .from('feed_posts')
        .select('image_urls')
        .eq('user_id', userId)
        .eq('closet_item_id', item.id)
        .order('created_at', { ascending: false })
        .limit(1);
      const url = (posts?.[0] as any)?.image_urls?.[0];
      if (active && url) setFeedPhoto(url);
    });
    return () => { active = false; };
  }, [item?.id, item?.wornImage]);

  const pickPhoto = (onPicked: (uri: string) => void) => {
    const fromLibrary = async () => {
      if (Platform.OS !== 'web') {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
          Alert.alert(t('Permission needed'), t('Photo library access is required.'));
          return;
        }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.9 });
      if (!result.canceled && result.assets.length > 0) onPicked(result.assets[0].uri);
    };
    const fromCamera = async () => {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), t('Camera access is required.'));
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
      if (!result.canceled && result.assets.length > 0) onPicked(result.assets[0].uri);
    };
    if (Platform.OS === 'web') {
      void fromLibrary();
      return;
    }
    Alert.alert(t('Add a photo'), undefined, [
      { text: t('Choose from Library'), onPress: () => void fromLibrary() },
      { text: t('Take a Photo'), onPress: () => void fromCamera() },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const savePhoto = async (kind: 'main' | 'worn', uri: string) => {
    setPhotoBusy(kind);
    try {
      const url = await uploadImageToSupabase(uri, kind === 'main' ? 'item' : 'worn');
      if (!url) throw new Error(t('The photo could not be uploaded.'));
      const updated = await updateItem(item.id, kind === 'main' ? { image: url } : { wornImage: url });
      if (!updated) {
        throw new Error(kind === 'worn'
          ? t('The photo could not be saved. (Supabase step: run item-worn-photo.sql.)')
          : t('The photo could not be saved.'));
      }
      if (kind === 'main') setMainImage(url);
      else setWornImage(url);
    } catch (error: any) {
      Alert.alert(t('Photo not saved'), error?.message ?? t('Please try again.'));
    } finally {
      setPhotoBusy(null);
    }
  };

  // Swaps a "Fill it out, as if worn" picture back to the real photo it was made from.
  const originalPhoto = originalOfFilledPhoto(mainImage);
  const useOriginalPhoto = async () => {
    if (!originalPhoto) return;
    setPhotoBusy('main');
    const updated = await updateItem(item.id, { image: originalPhoto });
    setPhotoBusy(null);
    if (updated) setMainImage(originalPhoto);
    else Alert.alert(t('Photo not saved'), t('Please try again.'));
  };

  const removeWornPhoto = () => {
    Alert.alert(t('Remove this photo?'), t('The piece stays in your closet.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Remove'),
        style: 'destructive',
        onPress: async () => {
          const updated = await updateItem(item.id, { wornImage: null });
          if (updated) setWornImage(null);
          else Alert.alert(t('Could not remove the photo'), t('Please try again.'));
        },
      },
    ]);
  };
  const shownWorn = wornImage ?? feedPhoto;

  // Editable fields
  const [name, setName] = useState(item?.name || '');
  const [brand, setBrand] = useState(item?.brand || '');
  const [size, setSize] = useState(item?.size || '');
  const [price, setPrice] = useState(item?.price ? String(item.price) : '');
  const { currency } = useCurrency();
  const [pickedCurrency, setPickedCurrency] = useState<CurrencyCode | null>(null);
  const priceCurrency = pickedCurrency ?? priceCurrencyOf(item) ?? currency;
  const [caption, setCaption] = useState(item?.notes || '');
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    item?.category ? [item.category] : []
  );
  const { visibleCategories } = useCategories();
  const categoryChoices = pickerCategories(visibleCategories, selectedCategories);

  // Style tags — preset + custom
  const [selectedStyleTags, setSelectedStyleTags] = useState<string[]>(item?.tags || []);
  const [customStyleTags, setCustomStyleTags] = useState<string[]>([]);
  const [showStyleInput, setShowStyleInput] = useState(false);
  const [newStyleTag, setNewStyleTag] = useState('');

  // Saved seasons, occasions, and custom colors
  const [selectedSeason, setSelectedSeason] = useState(item?.season || '');
  const [selectedOccasions, setSelectedOccasions] = useState<string[]>(item?.occasions || []);
  const [showOccasionInput, setShowOccasionInput] = useState(false);
  const [newOccasion, setNewOccasion] = useState('');
  const [showOccasionManager, setShowOccasionManager] = useState(false);
  const [editingOccasion, setEditingOccasion] = useState<Occasion | null>(null);
  const [occasionLabelDraft, setOccasionLabelDraft] = useState('');
  const [selectedColor, setSelectedColor] = useState(item?.color || '');
  const [savedChoices, setSavedChoices] = useState<SavedChoice[]>([]);
  const [showChoiceManager, setShowChoiceManager] = useState(false);
  const [editingChoice, setEditingChoice] = useState<SavedChoice | null>(null);
  const [choiceLabelDraft, setChoiceLabelDraft] = useState('');
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showPrintPicker, setShowPrintPicker] = useState(false);
  const editorScrollRef = useRef<ScrollView>(null);
  const styleSectionY = useRef(0);
  const seasonSectionY = useRef(0);

  const bringFieldAboveKeyboard = (sectionY: number) => {
    setTimeout(() => {
      editorScrollRef.current?.scrollTo({ y: Math.max(0, sectionY - 72), animated: true });
    }, 280);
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

  if (!item) return null;

  const allStyleTags = Array.from(new Set([...DEFAULT_STYLE_TAGS, ...selectedStyleTags, ...customStyleTags]));
  const savedColors = savedChoices.filter((choice) => choice.choice_type === 'color');
  const allSeasons = DEFAULT_SEASONS;
  const currentCustomColor = !COLORS_LIST.some((color) => color.name === selectedColor) && selectedColor
    ? { id: 'current-item-color', choice_type: 'color' as const, label: selectedColor, color_hex: null, pattern_url: null }
    : null;
  const allCustomColors = currentCustomColor && !savedColors.some((choice) => choice.label === currentCustomColor.label)
    ? [...savedColors, currentCustomColor]
    : savedColors;

  // One category per piece (the first one is what gets saved), so picking one replaces the last.
  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) => (prev[0] === cat ? [] : [cat]));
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

  const addCustomStyleTag = () => {
    const tag = newStyleTag.trim();
    if (!tag) return;
    if (!customStyleTags.includes(tag)) setCustomStyleTags((p) => [...p, tag]);
    setSelectedStyleTags((p) => p.includes(tag) ? p : [...p, tag]);
    setNewStyleTag('');
    setShowStyleInput(false);
  };

  const addSharedOccasion = async () => {
    const label = newOccasion.trim();
    if (!label) return;
    const existing = occasions.find((occasion) => occasion.name.toLowerCase() === label.toLowerCase());
    try {
      if (!existing) await addOccasion(label);
      setSelectedOccasions((previous) => previous.includes(existing?.name ?? label) ? previous : [...previous, existing?.name ?? label]);
      setNewOccasion('');
      setShowOccasionInput(false);
    } catch {
      Alert.alert(t('Could not save occasion'), t('Please choose a different name and try again.'));
    }
  };

  const saveOccasionRename = async () => {
    if (!editingOccasion || !occasionLabelDraft.trim()) return;
    const nextName = occasionLabelDraft.trim();
    try {
      await renameOccasion(editingOccasion.id, nextName);
      setSelectedOccasions((previous) => previous.map((name) => name === editingOccasion.name ? nextName : name));
      setEditingOccasion(null);
      setOccasionLabelDraft('');
    } catch {
      Alert.alert(t('Could not rename occasion'), t('Please choose a different name and try again.'));
    }
  };

  const removeSharedOccasion = (occasion: Occasion) => {
    Alert.alert(
      t('Delete {name}?', { name: occasion.name }),
      t('This removes the reusable occasion. It does not delete any clothing items or outfits.'),
      [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t('Delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteOccasion(occasion.id);
              setSelectedOccasions((previous) => previous.filter((name) => name !== occasion.name));
              if (editingOccasion?.id === occasion.id) setEditingOccasion(null);
            } catch {
              Alert.alert(t('Could not delete occasion'), t('Please try again.'));
            }
          },
        },
      ],
    );
  };

  const saveChoiceRename = async () => {
    if (!editingChoice || !choiceLabelDraft.trim()) return;
    const label = choiceLabelDraft.trim();
    const { data, error } = await supabase
      .from('wardrobe_choices')
      .update({ label })
      .eq('id', editingChoice.id)
      .select('id, choice_type, label, color_hex')
      .single();

    if (error) {
      Alert.alert(t('Could not rename choice'), t('Please choose a different name and try again.'));
      return;
    }

    const updated = data as SavedChoice;
    // Keep the print photo: the rename only reads back the name and color.
    setSavedChoices((previous) => previous.map((choice) => choice.id === updated.id ? { ...choice, ...updated } : choice));
    if (selectedColor === editingChoice.label) setSelectedColor(updated.label);
    setEditingChoice(null);
    setChoiceLabelDraft('');
  };

  const deleteSavedChoice = (choice: SavedChoice) => {
    Alert.alert(
      t('Delete {label}?', { label: choice.label }),
      t('This removes the reusable choice. It does not delete any clothing items.'),
      [
        { text: t('Cancel'), style: 'cancel' },
        {
          text: t('Delete'),
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase.from('wardrobe_choices').delete().eq('id', choice.id);
            if (error) {
              Alert.alert(t('Could not delete choice'), t('Please try again.'));
              return;
            }
            setSavedChoices((previous) => previous.filter((savedChoice) => savedChoice.id !== choice.id));
            if (selectedColor === choice.label) setSelectedColor('');
            if (editingChoice?.id === choice.id) setEditingChoice(null);
          },
        },
      ],
    );
  };

  const handleDelete = () => {
    setShowDeleteModal(true);
  };

  const confirmDelete = () => {
    setShowDeleteModal(false);
    removeItem(item.id);
    navigation.goBack();
  };

  const handleSave = async () => {
    if (selectedCategories.length === 0) {
      setShowCategoryAlert(true);
      return;
    }

    const updatedItem = await updateItem(item.id, {
      name: name.trim() || item.name,
      category: selectedCategories[0],
      brand: brand.trim() || undefined,
      size, // an empty size clears it
      price: Number(price.replace(',', '.')) || undefined,
      priceCurrency: Number(price.replace(',', '.')) ? priceCurrency : undefined,
      notes: caption.trim() || undefined,
      tags: selectedStyleTags,
      season: selectedSeason || undefined,
      occasions: selectedOccasions,
      color: selectedColor || undefined,
      isFavorite,
    });

    if (!updatedItem) {
      Alert.alert(t('Could not save changes'), t('Please try again.'));
      return;
    }

    // If this piece is for sale, buyers see the new size too.
    const listing = myListings.find((l) => l.closet_item_id === item.id && l.status === 'active');
    if (listing && size && size !== (listing.size ?? '')) {
      try {
        await setListingSize(listing.id, size);
      } catch {
        Alert.alert(t('Size not updated on your listing'), t('Your closet is saved, but buyers still see the old size. Please try again.'));
        return;
      }
    }

    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      navigation.goBack();
    }, 1200);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.black} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{name || item.name}</Text>
        <TouchableOpacity onPress={() => setIsFavorite(!isFavorite)} style={styles.iconBtn}>
          <Ionicons
            name={isFavorite ? 'heart' : 'heart-outline'}
            size={22}
            color={isFavorite ? Colors.primary : Colors.black}
          />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={editorScrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >

        {/* Item Image */}
        <View style={styles.imageContainer}>
          {mainImage
            ? <Image source={{ uri: mainImage }} style={styles.image} resizeMode="contain" />
            : <Ionicons name="shirt-outline" size={72} color={Colors.mediumGray} />}
          <TouchableOpacity style={styles.changePhotoOverlay} onPress={() => pickPhoto((uri) => void savePhoto('main', uri))} disabled={!!photoBusy}>
            {photoBusy === 'main' ? <ActivityIndicator color={Colors.white} size="small" /> : <Ionicons name="camera" size={18} color={Colors.white} />}
            <Text style={styles.changePhotoText}>{photoBusy === 'main' ? t('Saving...') : t('Change Photo')}</Text>
          </TouchableOpacity>
        </View>
        {!!originalPhoto && (
          <TouchableOpacity style={styles.useOriginal} onPress={() => void useOriginalPhoto()} disabled={!!photoBusy}>
            <Ionicons name="arrow-undo-outline" size={16} color={Colors.primary} />
            <Text style={styles.wornButtonText}>{t('Use my original photo')}</Text>
          </TouchableOpacity>
        )}

        {/* Me wearing it */}
        <View style={styles.wornCard}>
          <View style={styles.wornHeader}>
            <Ionicons name="person-outline" size={16} color={Colors.textPrimary} />
            <Text style={styles.wornTitle}>{shownWorn?.includes(`/${MODEL_PHOTO}-`) ? t('On a model') : t('Me wearing it')}</Text>
            {!wornImage && !!feedPhoto && <Text style={styles.wornHint}>{t('from your Feed')}</Text>}
          </View>
          {shownWorn ? (
            <Image source={{ uri: shownWorn }} style={styles.wornImage} resizeMode="contain" />
          ) : null}
          <View style={styles.wornActions}>
            <TouchableOpacity style={styles.wornButton} onPress={() => pickPhoto((uri) => void savePhoto('worn', uri))} disabled={!!photoBusy}>
              {photoBusy === 'worn'
                ? <ActivityIndicator color={Colors.primary} size="small" />
                : <Ionicons name={shownWorn ? 'camera-outline' : 'add-circle-outline'} size={18} color={Colors.primary} />}
              <Text style={styles.wornButtonText}>{photoBusy === 'worn' ? t('Saving...') : shownWorn ? t('Change photo') : t('Add a photo of me wearing it')}</Text>
            </TouchableOpacity>
            {!!wornImage && (
              <TouchableOpacity style={styles.wornRemove} onPress={removeWornPhoto} accessibilityLabel={t('Remove photo')}>
                <Ionicons name="trash-outline" size={18} color={Colors.primaryDark} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {!!item.image && !!tryOnCategory(item.category) && (
          <TouchableOpacity style={styles.tryOnButton} onPress={() => setShowTryOn(true)}>
            <Ionicons name="sparkles-outline" size={19} color={Colors.white} />
            <Text style={styles.tryOnButtonText}>{t('Try it on')}</Text>
          </TouchableOpacity>
        )}

        {/* Name, Brand, Price, Caption */}
        <View style={styles.card}>
          <View style={styles.fieldBlock}>
            <Text style={styles.fieldLabel}>{t('Item Name')}</Text>
            <TextInput
              style={styles.fieldInput}
              value={name}
              onChangeText={setName}
              placeholder={t('Item name')}
              placeholderTextColor={Colors.mediumGray}
            />
          </View>
          <View style={[styles.fieldRow, isNarrow && styles.fieldRowNarrow]}>
            <View style={styles.fieldHalf}>
              <Text style={styles.fieldLabel}>{t('Brand')}</Text>
              <TextInput
                style={styles.fieldInput}
                value={brand}
                onChangeText={setBrand}
                placeholder={t('e.g. Zara')}
                placeholderTextColor={Colors.mediumGray}
              />
            </View>
            <View style={styles.fieldHalf}>
              <Text style={styles.fieldLabel}>{t('Price')}</Text>
              <PriceInput value={price} onChange={setPrice} currency={priceCurrency} onChangeCurrency={setPickedCurrency} style={{ backgroundColor: Colors.background }} />
            </View>
          </View>
          <View style={styles.fieldBlock}>
            <Text style={styles.fieldLabel}>{t('Caption')}</Text>
            <TextInput
              style={[styles.fieldInput, styles.captionInput]}
              value={caption}
              onChangeText={setCaption}
              placeholder={t('Add a caption...')}
              placeholderTextColor={Colors.mediumGray}
              multiline
              textAlignVertical="top"
            />
          </View>
        </View>

        {/* Category */}
        <Text style={styles.sectionLabel}>{t('Category')}</Text>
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
        <View
          style={styles.tagGrid}
          onLayout={(event) => { styleSectionY.current = event.nativeEvent.layout.y; }}
        >
          {allStyleTags.map((tag) => {
            const isActive = selectedStyleTags.includes(tag);
            return (
              <TouchableOpacity
                key={tag}
                style={[styles.tagPill, isActive && styles.tagPillActive]}
                onPress={() => toggleStyleTag(tag)}
                activeOpacity={0.7}
              >
                <Text style={[styles.tagPillText, isActive && styles.tagPillTextActive]}>{t(tag)}</Text>
              </TouchableOpacity>
            );
          })}
          {/* Add custom style tag */}
          {showStyleInput ? (
            <View style={styles.inlineInputRow}>
              <TextInput
                style={styles.inlineInput}
                value={newStyleTag}
                onChangeText={setNewStyleTag}
                placeholder={t('e.g. Parisian')}
                placeholderTextColor={Colors.mediumGray}
                autoFocus
                onFocus={() => bringFieldAboveKeyboard(styleSectionY.current)}
                onSubmitEditing={addCustomStyleTag}
                returnKeyType="done"
              />
              <TouchableOpacity style={styles.inlineAddBtn} onPress={addCustomStyleTag}>
                <Ionicons name="checkmark" size={16} color={Colors.white} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.inlineCancelBtn} onPress={() => { setShowStyleInput(false); setNewStyleTag(''); }}>
                <Ionicons name="close" size={16} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.addPill}
              onPress={() => setShowStyleInput(true)}
            >
              <Ionicons name="add" size={14} color={Colors.primary} />
              <Text style={styles.addPillText}>{t('Add')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Season */}
        <Text style={styles.sectionLabel}>{t('Season')}</Text>
        <Text style={styles.sectionSub}>{t('Choose the time of year this piece works best.')}</Text>
        <View style={styles.seasonRow} onLayout={(event) => { seasonSectionY.current = event.nativeEvent.layout.y; }}>
          {allSeasons.map((season) => (
            <TouchableOpacity
              key={season}
              onPress={() => setSelectedSeason(season)}
              style={[styles.seasonPill, selectedSeason === season && styles.seasonPillActive]}
            >
              <Text style={[styles.seasonPillText, selectedSeason === season && styles.seasonPillTextActive]}>{t(season)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Shared occasions */}
        <Text style={styles.sectionLabel}>{t('Occasions')}</Text>
        <Text style={styles.sectionSub}>{t('Optional — select every occasion this item works for.')}</Text>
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
          <TouchableOpacity style={styles.addPill} onPress={() => setShowOccasionInput(true)}>
            <Ionicons name="add" size={14} color={Colors.primary} />
            <Text style={styles.addPillText}>{t('Add')}</Text>
          </TouchableOpacity>
        </View>
        {showOccasionInput && (
          <View style={styles.inlineInputRow}>
            <TextInput
              style={styles.inlineInput}
              value={newOccasion}
              onChangeText={setNewOccasion}
              placeholder={t('e.g. Vacation, Wedding, Work')}
              placeholderTextColor={Colors.mediumGray}
              autoFocus
              onFocus={() => bringFieldAboveKeyboard(seasonSectionY.current)}
              onSubmitEditing={addSharedOccasion}
              returnKeyType="done"
            />
            <TouchableOpacity style={styles.inlineAddBtn} onPress={addSharedOccasion}>
              <Ionicons name="checkmark" size={16} color={Colors.white} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.inlineCancelBtn} onPress={() => { setShowOccasionInput(false); setNewOccasion(''); }}>
              <Ionicons name="close" size={16} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity style={styles.manageChoicesButton} onPress={() => setShowOccasionManager(true)}>
          <Ionicons name="create-outline" size={16} color={Colors.primary} />
          <Text style={styles.manageChoicesButtonText}>{t('Edit shared occasions')}</Text>
        </TouchableOpacity>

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
          {allCustomColors.map((choice) => {
            const isSelected = selectedColor === choice.label;
            const hex = choice.color_hex || fallbackColorHex(choice.label);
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
          <TouchableOpacity style={styles.colorItem} onPress={() => setShowColorPicker(true)} activeOpacity={0.8}>
            <View style={[styles.colorSwatch, styles.addColorSwatch]}>
              <Ionicons name="add" size={20} color={Colors.primary} />
            </View>
            <Text style={styles.colorLabel}>{t('Add color')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.colorItem} onPress={() => setShowPrintPicker(true)} activeOpacity={0.8}>
            <View style={[styles.colorSwatch, styles.addColorSwatch]}>
              <Ionicons name="crop-outline" size={18} color={Colors.primary} />
            </View>
            <Text style={styles.colorLabel}>{t('Add print')}</Text>
          </TouchableOpacity>
        </View>
        <ColorPicker
          visible={showColorPicker}
          imageUri={mainImage ?? item.image_url ?? item.image}
          takenNames={[...COLORS_LIST.map((color) => t(color.name)), ...savedChoices.map((choice) => choice.label)]}
          onClose={() => setShowColorPicker(false)}
          onSaved={(choice) => {
            setSavedChoices((previous) => [...previous.filter((saved) => saved.id !== choice.id), choice]);
            setSelectedColor(choice.label);
          }}
        />
        <PrintPicker
          visible={showPrintPicker}
          imageUri={mainImage ?? item.image_url ?? item.image}
          onClose={() => setShowPrintPicker(false)}
          onSaved={(choice) => {
            setSavedChoices((previous) => [...previous.filter((saved) => saved.id !== choice.id), choice]);
            setSelectedColor(choice.label);
          }}
        />
        <TouchableOpacity style={styles.manageChoicesButton} onPress={() => setShowChoiceManager(true)}>
          <Ionicons name="create-outline" size={16} color={Colors.primary} />
          <Text style={styles.manageChoicesButtonText}>{t('Edit saved colors and prints')}</Text>
        </TouchableOpacity>

        {/* Added Date */}
        <Text style={styles.addedDate}>{t('Added {date}', { date: item.addedDate })}</Text>

        {/* Sell Item button only */}
        <View style={styles.actionRow}>
          {item.forSale ? (
            <View style={styles.listedBadge}>
              <Ionicons name="pricetag" size={16} color={Colors.primary} />
              <Text style={styles.listedText}>{t('Listed for {amount}', { amount: formatMoney(Math.round(Number(item.salePrice) * 100), sellerCurrency) })}</Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.sellBtn}>
              <Ionicons name="pricetag-outline" size={18} color={Colors.primary} />
              <Text style={styles.sellBtnText}>{t('Sell Item')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Delete Button */}
        <TouchableOpacity style={styles.deleteButton} onPress={handleDelete} activeOpacity={0.85}>
          <Ionicons name="trash-outline" size={16} color={'#D93025'} />
          <Text style={styles.deleteButtonText}>{t('Delete Item')}</Text>
        </TouchableOpacity>

        {/* Save Button */}
        <TouchableOpacity style={styles.saveButton} onPress={handleSave} activeOpacity={0.85}>
          <Text style={styles.saveButtonText}>{t('Save Changes')}</Text>
        </TouchableOpacity>

        <View style={{ height: 80 }} />
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Saved Choice Manager */}
      <AppModal
        visible={showChoiceManager}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setShowChoiceManager(false);
          setEditingChoice(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.choiceManagerKeyboard}
          >
            <View style={styles.choiceManagerBox}>
              <View style={styles.choiceManagerHeader}>
                <Text style={styles.choiceManagerTitle}>{editingChoice ? t('Edit {label}', { label: editingChoice.label }) : t('Saved colors')}</Text>
                <TouchableOpacity onPress={() => { setShowChoiceManager(false); setEditingChoice(null); }}>
                  <Ionicons name="close" size={22} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>

              {editingChoice ? (
                <>
                  <Text style={styles.choiceManagerHint}>{t('Correct the spelling or give this saved choice a clearer name.')}</Text>
                  <TextInput
                    style={styles.choiceManagerInput}
                    value={choiceLabelDraft}
                    onChangeText={setChoiceLabelDraft}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={saveChoiceRename}
                  />
                  <View style={styles.choiceManagerButtons}>
                    <TouchableOpacity style={styles.choiceManagerCancelButton} onPress={() => { setEditingChoice(null); setChoiceLabelDraft(''); }}>
                      <Text style={styles.choiceManagerCancelText}>{t('Cancel')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.choiceManagerSaveButton} onPress={saveChoiceRename}>
                      <Text style={styles.choiceManagerSaveText}>{t('Save name')}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.choiceManagerHint}>{t('Tap the pencil to rename a color, or the trash icon to remove it from future selections.')}</Text>
                  <ScrollView style={styles.choiceManagerList} contentContainerStyle={styles.choiceManagerListContent}>
                    {savedChoices.length === 0 ? (
                      <Text style={styles.choiceManagerEmpty}>{t('No saved custom choices yet.')}</Text>
                    ) : savedChoices.map((choice) => (
                      <View key={choice.id} style={styles.choiceManagerRow}>
                        <View style={styles.choiceManagerChoiceInfo}>
                          <PrintSwatch
                            patternUrl={choice.pattern_url}
                            hex={choice.color_hex || fallbackColorHex(choice.label)}
                            size={26}
                            style={styles.choiceManagerSwatch}
                          />
                          <View>
                            <Text style={styles.choiceManagerLabel}>{choice.label}</Text>
                            <Text style={styles.choiceManagerType}>{choice.pattern_url ? t('Print') : t('Color')}</Text>
                          </View>
                        </View>
                        <View style={styles.choiceManagerActions}>
                          <TouchableOpacity
                            style={styles.choiceManagerIconButton}
                            onPress={() => { setEditingChoice(choice); setChoiceLabelDraft(choice.label); }}
                          >
                            <Ionicons name="pencil-outline" size={17} color={Colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.choiceManagerIconButton}
                            onPress={() => deleteSavedChoice(choice)}
                          >
                            <Ionicons name="trash-outline" size={17} color="#D93025" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                </>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </AppModal>

      {/* Shared Occasion Manager */}
      <AppModal
        visible={showOccasionManager}
        transparent
        animationType="fade"
        onRequestClose={() => { setShowOccasionManager(false); setEditingOccasion(null); }}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.choiceManagerKeyboard}
          >
            <View style={styles.choiceManagerBox}>
              <View style={styles.choiceManagerHeader}>
                <Text style={styles.choiceManagerTitle}>{editingOccasion ? t('Edit {name}', { name: editingOccasion.name }) : t('Shared occasions')}</Text>
                <TouchableOpacity onPress={() => { setShowOccasionManager(false); setEditingOccasion(null); }}>
                  <Ionicons name="close" size={22} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>

              {editingOccasion ? (
                <>
                  <Text style={styles.choiceManagerHint}>{t('Correct the spelling or give this occasion a clearer name. It will update everywhere you use occasions.')}</Text>
                  <TextInput
                    style={styles.choiceManagerInput}
                    value={occasionLabelDraft}
                    onChangeText={setOccasionLabelDraft}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={saveOccasionRename}
                  />
                  <View style={styles.choiceManagerButtons}>
                    <TouchableOpacity style={styles.choiceManagerCancelButton} onPress={() => { setEditingOccasion(null); setOccasionLabelDraft(''); }}>
                      <Text style={styles.choiceManagerCancelText}>{t('Cancel')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.choiceManagerSaveButton} onPress={saveOccasionRename}>
                      <Text style={styles.choiceManagerSaveText}>{t('Save name')}</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.choiceManagerHint}>{t('These are the same occasions used by items and outfits. Tap the pencil to rename one or the trash icon to remove it from future selections.')}</Text>
                  <ScrollView style={styles.choiceManagerList} contentContainerStyle={styles.choiceManagerListContent}>
                    {occasions.length === 0 ? (
                      <Text style={styles.choiceManagerEmpty}>{t('No shared occasions yet.')}</Text>
                    ) : occasions.map((occasion) => (
                      <View key={occasion.id} style={styles.choiceManagerRow}>
                        <View style={styles.choiceManagerChoiceInfo}>
                          <Ionicons name="calendar-outline" size={18} color={Colors.primary} />
                          <View>
                            <Text style={styles.choiceManagerLabel}>{occasion.name}</Text>
                            <Text style={styles.choiceManagerType}>{t('Shared occasion')}</Text>
                          </View>
                        </View>
                        <View style={styles.choiceManagerActions}>
                          <TouchableOpacity
                            style={styles.choiceManagerIconButton}
                            onPress={() => { setEditingOccasion(occasion); setOccasionLabelDraft(occasion.name); }}
                          >
                            <Ionicons name="pencil-outline" size={17} color={Colors.primary} />
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.choiceManagerIconButton} onPress={() => removeSharedOccasion(occasion)}>
                            <Ionicons name="trash-outline" size={17} color="#D93025" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                </>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </AppModal>

      {/* Delete Confirmation Modal */}
      {!!item.image && tryOnCategory(item.category) && (
        <TryOnSheet
          visible={showTryOn}
          onClose={() => setShowTryOn(false)}
          garmentImage={mainImage ?? item.image_url ?? item.image}
          category={tryOnCategory(item.category)!}
          piece={item.category}
          title={item.name}
          useLabel={t('Save as “Me wearing it”')}
          modelUseLabel={t('Save this photo')}
          onUseResult={async (uri, onModel) => {
            const url = await uploadImageToSupabase(uri, onModel ? MODEL_PHOTO : 'worn');
            if (!url) throw new Error(t('The photo could not be uploaded.'));
            const updated = await updateItem(item.id, { wornImage: url });
            if (!updated) throw new Error(t('The photo could not be saved.'));
            setWornImage(url);
          }}
        />
      )}

      <AppModal visible={showDeleteModal} transparent animationType="fade" onRequestClose={() => setShowDeleteModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Ionicons name="trash-outline" size={32} color="#D93025" style={{ marginBottom: Spacing.sm }} />
            <Text style={styles.modalTitle}>{t('Delete Item')}</Text>
            <Text style={styles.modalMessage}>{t('Are you sure you want to permanently delete this item? This cannot be undone.')}</Text>
            <View style={styles.modalButtons}>
              <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowDeleteModal(false)}>
                <Text style={styles.modalCancelText}>{t('Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalDeleteBtn} onPress={confirmDelete}>
                <Text style={styles.modalDeleteText}>{t('Delete')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </AppModal>

      {/* Category Required Modal */}
      <AppModal visible={showCategoryAlert} transparent animationType="fade" onRequestClose={() => setShowCategoryAlert(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Ionicons name="alert-circle-outline" size={32} color={Colors.primary} style={{ marginBottom: Spacing.sm }} />
            <Text style={styles.modalTitle}>{t('Category Required')}</Text>
            <Text style={styles.modalMessage}>{t('Please select at least one category before saving.')}</Text>
            <TouchableOpacity style={[styles.modalDeleteBtn, { backgroundColor: Colors.primary }]} onPress={() => setShowCategoryAlert(false)}>
              <Text style={styles.modalDeleteText}>{t('OK')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </AppModal>

      {/* Saved toast */}
      {saved && (
        <View style={styles.savedToast}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.white} />
          <Text style={styles.savedToastText}>{t('Changes saved!')}</Text>
        </View>
      )}
      <KeyboardDoneBar />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  keyboardContainer: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    flex: 1,
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
    marginHorizontal: Spacing.sm,
  },
  scrollContent: { paddingHorizontal: Spacing.base, paddingTop: Spacing.base },
  imageContainer: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl,
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    marginBottom: Spacing.base,
    overflow: 'hidden',
  },
  image: { width: '70%', height: 260 },
  changePhotoOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  changePhotoText: { color: Colors.white, fontWeight: '600', fontSize: Typography.fontSize.sm },
  useOriginal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: Spacing.sm },
  wornCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.base,
    marginBottom: Spacing.base,
  },
  wornHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.sm },
  wornTitle: { fontSize: Typography.fontSize.base, fontWeight: '800', color: Colors.textPrimary },
  wornHint: { fontSize: Typography.fontSize.xs, color: Colors.textSecondary, fontWeight: '600' },
  wornImage: { width: '100%', height: 360, borderRadius: BorderRadius.md, backgroundColor: '#FFFDF9', marginBottom: Spacing.sm },
  wornActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  wornButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.primary,
  },
  wornButtonText: { color: Colors.primary, fontWeight: '800', fontSize: Typography.fontSize.sm },
  wornRemove: { padding: Spacing.sm },
  tryOnButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.base,
    borderRadius: BorderRadius.pill,
    backgroundColor: Colors.primary,
  },
  tryOnButtonText: { color: Colors.white, fontWeight: '800', fontSize: Typography.fontSize.base },
  card: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.base,
    marginBottom: Spacing.base,
    gap: Spacing.sm,
  },
  fieldBlock: { marginBottom: Spacing.xs },
  fieldRow: { flexDirection: 'row', gap: Spacing.md },
  fieldRowNarrow: { flexDirection: 'column' },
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
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.sm,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  captionInput: { height: 72, textAlignVertical: 'top' },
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
  listCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    overflow: 'hidden',
    marginBottom: Spacing.base,
  },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md, paddingHorizontal: Spacing.base },
  listRowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  listRowText: { fontSize: Typography.fontSize.base, color: Colors.textPrimary, marginLeft: Spacing.md, fontWeight: '500' },
  tagGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.base },
  tagPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  tagPillActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tagPillText: { fontSize: Typography.fontSize.sm, color: Colors.textPrimary, fontWeight: '600' },
  tagPillTextActive: { color: Colors.white },
  addPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: Colors.white,
    gap: 3,
  },
  addPillText: { fontSize: Typography.fontSize.sm, color: Colors.primary, fontWeight: '600' },
  inlineInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: 2,
  },
  inlineInput: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
    minWidth: 120,
  },
  inlineAddBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineCancelBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.lightGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.base },
  seasonPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  seasonPillActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  seasonPillText: { fontSize: Typography.fontSize.xs, color: Colors.textPrimary, fontWeight: '600' },
  seasonPillTextActive: { color: Colors.white },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginBottom: Spacing.base },
  colorItem: { alignItems: 'center', gap: 4, width: 44 },
  colorSwatch: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  colorSwatchBorder: { borderWidth: 1.5, borderColor: Colors.cardBorder },
  colorSwatchSelected: { borderWidth: 3, borderColor: Colors.primary },
  customColorSwatch: { backgroundColor: Colors.lightGray },
  printCheck: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  addColorSwatch: {
    backgroundColor: Colors.white,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderStyle: 'dashed',
  },
  colorLabel: { fontSize: 10, color: Colors.textSecondary, textAlign: 'center' },
  colorLabelActive: { color: Colors.primary, fontWeight: '700' },
  addedDate: { fontSize: Typography.fontSize.xs, color: Colors.textLight, marginBottom: Spacing.base },
  actionRow: { marginBottom: Spacing.base },
  sellBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
  },
  sellBtnText: { color: Colors.primary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  listedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.pill,
    backgroundColor: Colors.primaryLight + '20',
    borderWidth: 1.5,
    borderColor: Colors.primaryLight,
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
  },
  listedText: { color: Colors.primary, fontWeight: '700', fontSize: Typography.fontSize.sm },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: '#D93025',
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  deleteButtonText: { color: '#D93025', fontWeight: '700', fontSize: Typography.fontSize.sm },
  saveButton: {
    backgroundColor: Colors.black,
    borderRadius: BorderRadius.pill,
    paddingVertical: Spacing.base,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  saveButtonText: { color: Colors.white, fontWeight: '700', fontSize: Typography.fontSize.base },
  savedToast: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2E7D32',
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
  savedToastText: { color: Colors.white, fontWeight: '600', fontSize: Typography.fontSize.sm },
  manageChoicesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.xs,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.base,
  },
  manageChoicesButtonText: {
    color: Colors.primary,
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
  },
  choiceManagerKeyboard: {
    width: '100%',
    maxWidth: 410,
  },
  choiceManagerBox: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl,
    padding: Spacing.base,
    maxHeight: '76%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 10,
  },
  choiceManagerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  choiceManagerTitle: {
    flex: 1,
    fontSize: Typography.fontSize.md,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginRight: Spacing.sm,
  },
  choiceManagerHint: {
    fontSize: Typography.fontSize.sm,
    lineHeight: 19,
    color: Colors.textSecondary,
    marginBottom: Spacing.base,
  },
  choiceManagerList: { maxHeight: 360 },
  choiceManagerListContent: { gap: Spacing.sm },
  choiceManagerEmpty: {
    textAlign: 'center',
    color: Colors.textSecondary,
    paddingVertical: Spacing.lg,
  },
  choiceManagerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
  },
  choiceManagerChoiceInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  choiceManagerSwatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  choiceManagerLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  choiceManagerType: {
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  choiceManagerActions: { flexDirection: 'row', gap: Spacing.xs },
  choiceManagerIconButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: Colors.background,
  },
  choiceManagerInput: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    color: Colors.textPrimary,
    fontSize: Typography.fontSize.base,
    marginBottom: Spacing.base,
  },
  choiceManagerButtons: { flexDirection: 'row', gap: Spacing.sm },
  choiceManagerCancelButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    borderRadius: BorderRadius.pill,
  },
  choiceManagerCancelText: { color: Colors.textPrimary, fontWeight: '700' },
  choiceManagerSaveButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
  },
  choiceManagerSaveText: { color: Colors.white, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  modalBox: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.xl,
    padding: Spacing.xl,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 10,
  },
  modalTitle: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
    textAlign: 'center',
  },
  modalMessage: {
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.xl,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: Spacing.md,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    color: Colors.textPrimary,
  },
  modalDeleteBtn: {
    flex: 1,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.pill,
    backgroundColor: '#D93025',
    alignItems: 'center',
  },
  modalDeleteText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '700',
    color: Colors.white,
  },
});
