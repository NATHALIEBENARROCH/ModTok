import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  useWindowDimensions,
  FlatList,
  PanResponder,
  Animated,
  TextInput,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from "react-native";
import AppModal from '../components/AppModal';
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { Colors, Spacing, BorderRadius, Typography } from "../theme";
import { ClothingItem, useCloset } from "../context/ClosetContext";
import { useOutfits } from "../context/OutfitContext";
import { useSocial } from '../context/SocialContext';
import { uploadImageToSupabase } from '../lib/uploadImage';
import TryOnSheet from '../components/TryOnSheet';
import StyleMeSheet from '../components/StyleMeSheet';
import { tryOnCategory } from '../lib/tryOn';
import { t } from '../i18n';
import { sizeText } from '../lib/sizes';
import { openShareBar } from '../lib/shareBar';
import { profileLink } from '../lib/proClients';


const ALL_CATEGORIES = [
  "Coats",
  "Jackets",
  "Cardigans",
  "Sweaters",
  "Tops",
  "Blouses",
  "T shirts",
  "Dresses",
  "Pants",
  "Skirts",
  "Shorts",
  "Shoes",
  "Boots",
  "Sneakers",
  "Bags",
  "Jewelry",
  "Hats",
  "Accessories",
];

interface OutfitSlot {
  category: string;
  items: ClothingItem[];
  currentIndex: number;
}

function buildSlot(cat: string, allItems: ClothingItem[]): OutfitSlot {
  return {
    category: cat,
    items: allItems.filter((i) => i.category === cat),
    currentIndex: 0,
  };
}

export default function StyleScreen() {
  const { width } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const { items: closetItems } = useCloset();

  // A calm six-piece starting canvas. Any other category can be added only when the look needs it.
  const initialCategories = ["Coats", "Tops", "Pants", "Shoes", "Bags", "Jewelry"];

  const [slots, setSlots] = useState<OutfitSlot[]>(
    initialCategories.map((cat) => buildSlot(cat, closetItems)),
  );

  // Keep every slot in step with the closet. Without this, an item added, edited or deleted
  // elsewhere (for example a new pair of shoes) did not appear here until the screen reloaded.
  // The piece currently shown in each slot stays selected when it still exists.
  useEffect(() => {
    setSlots((prev) =>
      prev.map((slot) => {
        const nextItems = closetItems.filter((i) => i.category === slot.category);
        const currentId = slot.items[slot.currentIndex]?.id;
        const keptIndex = currentId ? nextItems.findIndex((i) => i.id === currentId) : -1;
        const currentIndex =
          keptIndex >= 0 ? keptIndex : Math.min(slot.currentIndex, Math.max(nextItems.length - 1, 0));
        return { ...slot, items: nextItems, currentIndex };
      }),
    );
  }, [closetItems]);
  const [savedOutfit, setSavedOutfit] = useState(false);
  const [savedCategoryName, setSavedCategoryName] = useState("");

  // Save popup state
  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [outfitName, setOutfitName] = useState("");
  const [selectedOccasion, setSelectedOccasion] = useState("");
  const [newOccInput, setNewOccInput] = useState("");
  const [occasionManagerVisible, setOccasionManagerVisible] = useState(false);
  const [editingOccasionId, setEditingOccasionId] = useState<string | null>(null);
  const [occasionNameDraft, setOccasionNameDraft] = useState("");
  const [lookPhotoUri, setLookPhotoUri] = useState<string | null>(null);
  const [savingOutfit, setSavingOutfit] = useState(false);
  const [showTryOn, setShowTryOn] = useState(false);
  const [showStyleMe, setShowStyleMe] = useState(false);

  // "Wear this" from Style me: show exactly those pieces, top to toe, one row per piece.
  const wearOutfit = (pieces: ClothingItem[]) => {
    if (pieces.length === 0) return;
    setSlots(pieces.map((piece) => {
      const slotItems = closetItems.filter((i) => i.category === piece.category);
      return { category: piece.category, items: slotItems, currentIndex: Math.max(0, slotItems.findIndex((i) => i.id === piece.id)) };
    }));
  };

  const { saveOutfit, updateOutfit, categories, occasions, addOccasion, renameOccasion, deleteOccasion, createShareStory } = useOutfits();

  // Share popup state
  const [shareModalVisible, setShareModalVisible] = useState(false);
  const [shareCaption, setShareCaption] = useState("");
  const [sharedOutfit, setSharedOutfit] = useState<false | 'feed' | 'story'>(false);
  const [postingShare, setPostingShare] = useState(false);
  const { createPost, myUserId } = useSocial();

  // Add new category slot
  const [addPickerVisible, setAddPickerVisible] = useState(false);

  // Modal state for tap-to-change
  const [pickerVisible, setPickerVisible] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  // Drag-to-reorder state
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const dragY = useRef(new Animated.Value(0)).current;
  const slotHeights = useRef<number[]>([]);
  const slotOffsets = useRef<number[]>([]);
  const dragStartY = useRef(0);
  const dragStartIndex = useRef(0);

  const deleteSlot = (slotIndex: number) => {
    setSlots((prev) => prev.filter((_, i) => i !== slotIndex));
  };

  const addSlot = (cat: string) => {
    setSlots((prev) => [...prev, buildSlot(cat, closetItems)]);
    setAddPickerVisible(false);
  };

  const navigate = (slotIndex: number, direction: "prev" | "next") => {
    setSlots((prev) =>
      prev.map((slot, i) => {
        if (i !== slotIndex) return slot;
        const total = slot.items.length;
        if (total === 0) return slot;
        const newIndex =
          direction === "next"
            ? (slot.currentIndex + 1) % total
            : (slot.currentIndex - 1 + total) % total;
        return { ...slot, currentIndex: newIndex };
      }),
    );
  };

  const handleSave = () => {
    setOutfitName("");
    setSelectedOccasion("");
    setNewOccInput("");
    setLookPhotoUri(null);
    setSaveModalVisible(true);
  };

  const chooseLookPhoto = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), t('Photo library access is needed to add a photo wearing this look.'));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.9,
    });
    if (!result.canceled && result.assets.length > 0) {
      setLookPhotoUri(result.assets[0].uri);
    }
  };

  const handleAddNewOccasion = () => {
    const cat = newOccInput.trim();
    if (!cat || categories.includes(cat)) return;
    addOccasion(cat);
    setSelectedOccasion(cat);
    setNewOccInput("");
  };

  const saveManagedOccasion = async () => {
    const nextName = occasionNameDraft.trim();
    if (!editingOccasionId || !nextName) return;
    try {
      await renameOccasion(editingOccasionId, nextName);
      if (selectedOccasion === occasions.find((occasion) => occasion.id === editingOccasionId)?.name) setSelectedOccasion(nextName);
      setEditingOccasionId(null);
      setOccasionNameDraft("");
    } catch {
      // Keep the dialog open so the user can correct a duplicate name.
    }
  };

  const removeManagedOccasion = async (id: string, name: string) => {
    try {
      await deleteOccasion(id);
      if (selectedOccasion === name) setSelectedOccasion("");
    } catch {
      // The list remains unchanged when deletion is not permitted.
    }
  };

  // Whole-outfit try-on from the Save sheet: every piece showing right now, top to toe.
  const currentPieces = slots
    .filter((s) => s.items.length > 0)
    .map((s) => s.items[s.currentIndex])
    .filter(Boolean);
  const rankPiece = (item: ClothingItem) => {
    const kind = tryOnCategory(item.category);
    return kind === 'tops' || kind === 'one-pieces' ? 0 : kind === 'bottoms' ? 1 : 2;
  };
  const tryOnPieces = [...currentPieces]
    .sort((a, b) => rankPiece(a) - rankPiece(b))
    .filter((item) => !!(item.image_url ?? item.image));
  const tryOnImages = tryOnPieces.map((item) => (item.image_url ?? item.image)!);
  const canTryOn = tryOnImages.length > 0 && currentPieces.some((item) => !!(item.image_url ?? item.image) && !!tryOnCategory(item.category));
  const singlePiece = currentPieces.length === 1 ? currentPieces[0] : null;

  // Share the outfit on screen (it doesn't need to be saved first): to the Feed, as a Story, or by text.
  const sharePieceUrls = () => [...currentPieces]
    .sort((a, b) => rankPiece(a) - rankPiece(b))
    .map((item) => item.image_url ?? item.image)
    .filter((url): url is string => !!url && /^https?:\/\//.test(url));

  const postShare = async (where: 'feed' | 'story') => {
    const urls = sharePieceUrls();
    if (urls.length === 0) {
      Alert.alert(t('No photos yet'), t('Add pieces with photos to this outfit first.'));
      return;
    }
    setPostingShare(true);
    try {
      const caption = shareCaption.trim();
      if (where === 'feed') {
        await createPost({ kind: 'outfit', caption, image_urls: urls.slice(0, 10) });
      } else {
        const created = await createShareStory({
          outfit_id: null,
          caption,
          image_urls: urls,
          tagged_item_id: null,
          tagged_item_name: null,
          tagged_item_price: null,
        });
        if (!created) throw new Error(t('The story could not be posted.'));
      }
      setShareModalVisible(false);
      setSharedOutfit(where);
      setTimeout(() => setSharedOutfit(false), 3000);
      // Go see it: the Feed (stories are in the row at the top).
      navigation.navigate('Main', { screen: 'Share', params: { justPosted: Date.now() } });
    } catch (error: any) {
      Alert.alert(t('Could not share'), error?.message ?? t('Please try again.'));
    } finally {
      setPostingShare(false);
    }
  };

  const confirmSave = async () => {
    if (!outfitName.trim() || savingOutfit) return;
    const selectedItems = slots
      .filter((s) => s.items.length > 0)
      .map((s) => s.items[s.currentIndex]);
    try {
      setSavingOutfit(true);
      const selectedOccasionRecord = occasions.find((occasion) => occasion.name === selectedOccasion);

      // Save the wardrobe selection first. An optional photo must never stop a user
      // from saving the outfit itself.
      const createdOutfit = await saveOutfit({
        name: outfitName.trim(),
        item_ids: selectedItems.map((item) => item.id),
        occasion_id: selectedOccasionRecord?.id ?? null,
        look_image_url: null,
      });

      let photoNotice = '';
      if (lookPhotoUri) {
        const lookImageUrl = await uploadImageToSupabase(lookPhotoUri, 'worn-look');
        if (!lookImageUrl) {
          photoNotice = t(' The outfit was saved, but the photo could not upload. You can add it later from Edit Outfit.');
        } else {
          try {
            await updateOutfit(createdOutfit.id, { look_image_url: lookImageUrl });
          } catch {
            photoNotice = t(' The outfit was saved, but the photo needs the one-time database update before it can save.');
          }
        }
      }

      setSaveModalVisible(false);
      setSavedCategoryName(selectedOccasion || t('Saved outfits'));
      setSavedOutfit(true);
      setTimeout(() => setSavedOutfit(false), 3000);
      // Confirm clearly and offer a way to the saved outfits. The short delay lets the
      // save sheet finish closing first; iOS drops an alert shown while a modal is dismissing.
      const savedName = outfitName.trim();
      const savedPlace = selectedOccasion || t('Saved outfits');
      setTimeout(() => {
        Alert.alert(
          t('Outfit saved'),
          t('"{savedName}" was saved to {savedPlace}.{photoNotice}', { savedName: savedName, savedPlace: savedPlace, photoNotice: photoNotice }),
          [
            { text: t('Keep styling'), style: 'cancel' },
            { text: t('View saved outfits'), onPress: () => navigation.navigate('Save') },
          ],
        );
      }, 450);
    } catch (error) {
      console.error('Could not save outfit:', error);
      Alert.alert(t('Could not save outfit'), t('Please check that you are signed in, then try again.'));
    } finally {
      setSavingOutfit(false);
    }
  };

  const openPicker = (slotIndex: number) => {
    setEditingIndex(slotIndex);
    setPickerVisible(true);
  };

  const selectCategory = (cat: string) => {
    if (editingIndex === null) return;
    setSlots((prev) =>
      prev.map((slot, i) => (i === editingIndex ? buildSlot(cat, closetItems) : slot)),
    );
    setPickerVisible(false);
    setEditingIndex(null);
  };

  // Swipe a piece left or right to flip to the next or previous one in that category.
  // Only clearly sideways moves are taken, so scrolling the page up and down still works.
  const buildSwipeResponder = (slotIndex: number, count: number) =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        count > 1 && Math.abs(gs.dx) > 12 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_, gs) => {
        if (gs.dx <= -40 || gs.vx <= -0.5) navigate(slotIndex, "next");
        else if (gs.dx >= 40 || gs.vx >= 0.5) navigate(slotIndex, "prev");
      },
    });

  const buildPanResponder = (index: number) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 5,
      onPanResponderGrant: (_, gs) => {
        dragStartY.current = gs.y0;
        dragStartIndex.current = index;
        setDraggingIndex(index);
        dragY.setValue(0);
      },
      onPanResponderMove: (_, gs) => {
        dragY.setValue(gs.dy);
        const currentY = dragStartY.current + gs.dy;
        let hoverIndex = index;
        for (let i = 0; i < slotOffsets.current.length; i++) {
          const top = slotOffsets.current[i];
          const bottom = top + (slotHeights.current[i] || 80);
          if (currentY >= top && currentY <= bottom) {
            hoverIndex = i;
            break;
          }
        }
        setDragOverIndex(hoverIndex);
      },
      onPanResponderRelease: () => {
        if (
          dragOverIndex !== null &&
          dragOverIndex !== dragStartIndex.current
        ) {
          setSlots((prev) => {
            const updated = [...prev];
            const [moved] = updated.splice(dragStartIndex.current, 1);
            updated.splice(dragOverIndex, 0, moved);
            return updated;
          });
        }
        dragY.setValue(0);
        setDraggingIndex(null);
        setDragOverIndex(null);
      },
    });

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ width: 36 }} />
        <Text style={styles.title}>{t('Style')}</Text>
        <TouchableOpacity onPress={handleSave} style={styles.saveBtn}>
          <Ionicons
            name={savedOutfit ? "bookmark" : "bookmark-outline"}
            size={22}
            color={savedOutfit ? Colors.primary : Colors.black}
          />
        </TouchableOpacity>
      </View>

      {savedOutfit && (
        <View style={styles.savedBanner}>
          <Ionicons name="checkmark-circle" size={16} color={Colors.white} />
          <Text style={styles.savedBannerText}>
            {t('Saved to "{name}" ✓', { name: savedCategoryName })}
          </Text>
        </View>
      )}

      {sharedOutfit && (
        <View style={[styles.savedBanner, { backgroundColor: "#4A90D9" }]}>
          <Ionicons name="share-social" size={16} color={Colors.white} />
          <Text style={styles.savedBannerText}>{sharedOutfit === 'story' ? t('Posted to your Story ✓') : t('Posted to your Feed ✓')}</Text>
        </View>
      )}

      <TouchableOpacity style={styles.styleMe} onPress={() => setShowStyleMe(true)} activeOpacity={0.85}>
        <Ionicons name="sparkles" size={16} color={Colors.white} />
        <Text style={styles.styleMeText}>{t('Style me')}</Text>
        <Text style={styles.styleMeSub}>{t('3 outfits from your closet')}</Text>
      </TouchableOpacity>

      <Text style={styles.hint}>
        <Ionicons name="swap-vertical-outline" size={12} /> {' '}{t('Swipe a piece left or right to pick · Drag handle to reorder')}
      </Text>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEnabled={draggingIndex === null}
      >
        {slots.map((slot, slotIndex) => {
          const currentItem = slot.items[slot.currentIndex];
          const isDragging = draggingIndex === slotIndex;
          const isDropTarget =
            dragOverIndex === slotIndex && draggingIndex !== slotIndex;
          const panResponder = buildPanResponder(slotIndex);

          return (
            <View
              key={`${slot.category}-${slotIndex}`}
              style={[styles.slotWrapper, isDropTarget && styles.dropTarget]}
              onLayout={(e) => {
                slotHeights.current[slotIndex] = e.nativeEvent.layout.height;
                slotOffsets.current[slotIndex] = e.nativeEvent.layout.y;
              }}
            >
              <Animated.View
                style={[
                  styles.slotContainer,
                  isDragging && styles.dragging,
                  isDragging && { transform: [{ translateY: dragY }] },
                ]}
              >
                <View style={styles.categoryRow}>
                  <View {...panResponder.panHandlers} style={styles.dragHandle}>
                    <Ionicons
                      name="reorder-three-outline"
                      size={22}
                      color={Colors.textSecondary}
                    />
                  </View>
                  <TouchableOpacity
                    style={styles.categoryLabelContainer}
                    onPress={() => openPicker(slotIndex)}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.categoryLabel}>{t(slot.category)}</Text>
                    <Ionicons
                      name="chevron-down"
                      size={12}
                      color={Colors.white}
                      style={{ marginLeft: 4 }}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => deleteSlot(slotIndex)}
                    style={styles.deleteSlotBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons
                      name="close-circle"
                      size={20}
                      color={Colors.textSecondary}
                    />
                  </TouchableOpacity>
                </View>

                {currentItem ? (
                  <>
                    <View style={styles.itemCard}>
                      <TouchableOpacity
                        onPress={() => navigate(slotIndex, "prev")}
                        style={styles.arrowBtn}
                        disabled={slot.items.length <= 1}
                      >
                        <Ionicons
                          name="chevron-back"
                          size={20}
                          color={
                            slot.items.length <= 1
                              ? Colors.lightGray
                              : Colors.textPrimary
                          }
                        />
                      </TouchableOpacity>
                      <View style={styles.itemImage} {...buildSwipeResponder(slotIndex, slot.items.length).panHandlers}>
                        {currentItem.image ? (
                          <Image
                            source={{ uri: currentItem.image }}
                            style={styles.itemImageFill}
                            resizeMode="contain"
                          />
                        ) : (
                          <Ionicons name="shirt-outline" size={56} color={Colors.mediumGray} style={{ alignSelf: "center", marginTop: 40 }} />
                        )}
                      </View>
                      <TouchableOpacity
                        onPress={() => navigate(slotIndex, "next")}
                        style={styles.arrowBtn}
                        disabled={slot.items.length <= 1}
                      >
                        <Ionicons
                          name="chevron-forward"
                          size={20}
                          color={
                            slot.items.length <= 1
                              ? Colors.lightGray
                              : Colors.textPrimary
                          }
                        />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.itemInfo}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {currentItem.name}
                      </Text>
                      <Text style={styles.itemBrand}>{[currentItem.brand, sizeText(currentItem.size)].filter(Boolean).join(' · ')}</Text>
                    </View>
                    {slot.items.length > 1 && (
                      <View style={styles.dots}>
                        {slot.items.map((_, dotIdx) => (
                          <View
                            key={dotIdx}
                            style={[
                              styles.dot,
                              dotIdx === slot.currentIndex && styles.activeDot,
                            ]}
                          />
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <View style={styles.emptyCard}>
                    <Ionicons
                      name="shirt-outline"
                      size={28}
                      color={Colors.textSecondary}
                    />
                    <Text style={styles.emptyText}>
                      {t('No items in {category}', { category: t(slot.category) })}
                    </Text>
                  </View>
                )}
              </Animated.View>
            </View>
          );
        })}

        <TouchableOpacity
          style={styles.addOccasionBtn}
          onPress={() => setAddPickerVisible(true)}
        >
          <Ionicons
            name="add-circle-outline"
            size={20}
            color={Colors.primary}
          />
          <Text style={styles.addOccasionText}>{t('Add Category')}</Text>
        </TouchableOpacity>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.shareBtn}
            onPress={() => {
              setShareCaption("");
              setShareModalVisible(true);
            }}
          >
            <Ionicons
              name="share-social-outline"
              size={18}
              color={Colors.primary}
            />
            <Text style={styles.shareBtnText}>{t('Share Outfit')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.saveOutfitBtn} onPress={handleSave}>
            <Ionicons name="bookmark-outline" size={18} color={Colors.white} />
            <Text style={styles.saveOutfitBtnText}>{t('Save Outfit')}</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Add Clothing Category Picker Modal */}
      <AppModal
        sheet
        visible={addPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddPickerVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setAddPickerVisible(false)}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t('Add Category')}</Text>
            <FlatList
              data={ALL_CATEGORIES.filter(
                (cat) => !slots.some((s) => s.category === cat),
              )}
              keyExtractor={(item) => item}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.categoryOption}
                  onPress={() => addSlot(item)}
                >
                  <Text style={styles.categoryOptionText}>{t(item)}</Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text
                  style={{
                    textAlign: "center",
                    color: Colors.textSecondary,
                    padding: Spacing.lg,
                  }}
                >
                  {t('All categories already added')}
                </Text>
              }
            />
          </View>
        </TouchableOpacity>
      </AppModal>

      {/* Save Outfit Modal */}
      <AppModal
        sheet
        visible={saveModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSaveModalVisible(false)}
      >
        <View style={styles.saveModalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.saveModalKeyboard}
          >
            <View style={styles.saveModalSheet}>
              <View style={styles.saveModalHeader}>
                <View style={styles.modalHandle} />
                <TouchableOpacity
                  style={styles.saveModalCloseButton}
                  onPress={() => setSaveModalVisible(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={22} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <Text style={styles.modalTitle}>{t('Save Outfit')}</Text>
              <Text style={styles.saveModalSubtitle}>{t('Give this look a name, then choose where to save it.')}</Text>

              <Text style={styles.inputLabel}>{t('Outfit name')}</Text>
              <TextInput
                style={styles.textInput}
                placeholder={t('e.g. Spring Brunch, Date Night...')}
                placeholderTextColor={Colors.textSecondary}
                value={outfitName}
                onChangeText={setOutfitName}
                autoFocus
                returnKeyType="done"
              />

              <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>{t('Occasion')}{' '}<Text style={styles.optionalLabel}>{t('(optional)')}</Text></Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: Spacing.sm }} keyboardShouldPersistTaps="handled">
                <View style={styles.saveModalChips}>
                  {categories.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setSelectedOccasion(cat)}
                      style={[styles.catChip, selectedOccasion === cat && styles.catChipSelected]}
                    >
                      <Text style={[styles.catChipText, selectedOccasion === cat && styles.catChipTextSelected]}>{cat}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <View style={styles.newCatRow}>
                <TextInput
                  style={styles.newOccInput}
                  placeholder={t('Create new occasion...')}
                  placeholderTextColor={Colors.textSecondary}
                  value={newOccInput}
                  onChangeText={setNewOccInput}
                  returnKeyType="done"
                  onSubmitEditing={handleAddNewOccasion}
                />
                <TouchableOpacity
                  style={[styles.addCatBtn, !newOccInput.trim() && { opacity: 0.4 }]}
                  onPress={handleAddNewOccasion}
                  disabled={!newOccInput.trim()}
                >
                  <Ionicons name="add" size={20} color={Colors.white} />
                </TouchableOpacity>
              </View>
              <TouchableOpacity style={styles.manageOccasionsLink} onPress={() => setOccasionManagerVisible(true)}>
                <Ionicons name="create-outline" size={16} color={Colors.primary} />
                <Text style={styles.manageOccasionsText}>{t('Edit shared occasions')}</Text>
              </TouchableOpacity>

              <Text style={[styles.inputLabel, { marginTop: Spacing.md }]}>{t('PHOTO WEARING THIS LOOK')}{' '}<Text style={styles.optionalLabel}>{t('(optional)')}</Text></Text>
              <TouchableOpacity style={styles.lookPhotoCard} onPress={chooseLookPhoto} activeOpacity={0.82}>
                {lookPhotoUri ? (
                  <Image source={{ uri: lookPhotoUri }} style={styles.lookPhotoPreview} resizeMode="cover" />
                ) : (
                  <View style={styles.lookPhotoIcon}>
                    <Ionicons name="person-add-outline" size={22} color={Colors.primary} />
                  </View>
                )}
                <View style={styles.lookPhotoCopy}>
                  <Text style={styles.lookPhotoTitle}>{lookPhotoUri ? t('Photo ready to upload') : t('Add a photo wearing this look')}</Text>
                  <Text style={styles.lookPhotoText}>{lookPhotoUri ? t('Tap to choose a different image') : t('Use it as the visual in Saved, Profile, or a Story.')}</Text>
                </View>
                {lookPhotoUri ? (
                  <TouchableOpacity style={styles.removeLookPhotoBtn} onPress={() => setLookPhotoUri(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name="close-circle" size={22} color={Colors.textSecondary} />
                  </TouchableOpacity>
                ) : (
                  <Ionicons name="chevron-forward" size={20} color={Colors.textSecondary} />
                )}
              </TouchableOpacity>

              {canTryOn && (
                <TouchableOpacity style={styles.tryOnLookBtn} onPress={() => setShowTryOn(true)} activeOpacity={0.85}>
                  <Ionicons name="sparkles-outline" size={18} color={Colors.primary} />
                  <Text style={styles.tryOnLookText}>{t('Try it on')}</Text>
                </TouchableOpacity>
              )}

              {/* Cancel sits beside Save so it stays visible above the keyboard. */}
              <View style={styles.saveActionsRow}>
                <TouchableOpacity
                  style={styles.cancelSaveBtn}
                  onPress={() => { Keyboard.dismiss(); setSaveModalVisible(false); }}
                  disabled={savingOutfit}
                  activeOpacity={0.8}
                >
                  <Text style={styles.cancelSaveBtnText}>{t('Cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.confirmSaveBtn, { flex: 2 }, (!outfitName.trim() || savingOutfit) && { opacity: 0.4 }]}
                  onPress={confirmSave}
                  disabled={!outfitName.trim() || savingOutfit}
                >
                  {savingOutfit ? <ActivityIndicator size="small" color={Colors.white} /> : <Ionicons name="bookmark" size={16} color={Colors.white} />}
                  <Text style={styles.confirmSaveBtnText}>{savingOutfit ? t('Saving...') : t('Save Outfit')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
          {canTryOn && (
            <TryOnSheet
              visible={showTryOn}
              onClose={() => setShowTryOn(false)}
              category={singlePiece ? tryOnCategory(singlePiece.category)! : 'outfit'}
              piece={singlePiece?.category}
              garmentImage={singlePiece ? (singlePiece.image_url ?? singlePiece.image) : undefined}
              outfitImages={singlePiece ? undefined : tryOnImages}
              outfitPieces={singlePiece ? undefined : tryOnPieces.map((item) => item.category)}
              title={outfitName.trim() || undefined}
              onUseResult={(uri) => setLookPhotoUri(uri)}
            />
          )}
        </View>
      </AppModal>

      {/* Shared Occasion Manager */}
      <AppModal
        sheet
        visible={occasionManagerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => { setOccasionManagerVisible(false); setEditingOccasionId(null); }}
      >
        <View style={styles.saveModalOverlay}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.saveModalKeyboard}>
            <View style={styles.saveModalSheet}>
              <View style={styles.saveModalHeader}>
                <View style={styles.modalHandle} />
                <TouchableOpacity style={styles.saveModalCloseButton} onPress={() => { setOccasionManagerVisible(false); setEditingOccasionId(null); }}>
                  <Ionicons name="close" size={22} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <Text style={styles.modalTitle}>{editingOccasionId ? t('Rename occasion') : t('Shared occasions')}</Text>
              {editingOccasionId ? (
                <>
                  <Text style={styles.saveModalSubtitle}>{t('This change appears in both items and outfits.')}</Text>
                  <TextInput
                    style={styles.textInput}
                    value={occasionNameDraft}
                    onChangeText={setOccasionNameDraft}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={saveManagedOccasion}
                  />
                  <TouchableOpacity style={styles.confirmSaveBtn} onPress={saveManagedOccasion}>
                    <Text style={styles.confirmSaveBtnText}>{t('Save name')}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <ScrollView style={styles.occasionManagerList} contentContainerStyle={styles.occasionManagerListContent}>
                  {occasions.length === 0 ? (
                    <Text style={styles.saveModalSubtitle}>{t('No shared occasions yet. Add one from the Save Outfit sheet or any item.')}</Text>
                  ) : occasions.map((occasion) => (
                    <View key={occasion.id} style={styles.occasionManagerRow}>
                      <View style={styles.occasionManagerName}>
                        <Ionicons name="calendar-outline" size={18} color={Colors.primary} />
                        <Text style={styles.categoryOptionText}>{occasion.name}</Text>
                      </View>
                      <View style={styles.occasionManagerActions}>
                        <TouchableOpacity onPress={() => { setEditingOccasionId(occasion.id); setOccasionNameDraft(occasion.name); }} style={styles.occasionManagerIcon}>
                          <Ionicons name="pencil-outline" size={18} color={Colors.primary} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => removeManagedOccasion(occasion.id, occasion.name)} style={styles.occasionManagerIcon}>
                          <Ionicons name="trash-outline" size={18} color="#D93025" />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </ScrollView>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </AppModal>

      {/* Share Outfit Modal */}
      <AppModal
        sheet
        visible={shareModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setShareModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShareModalVisible(false)}
        >
          <View
            style={[
              styles.modalSheet,
              { paddingHorizontal: Spacing.base, paddingBottom: 40 },
            ]}
          >
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t('Share Outfit')}</Text>
            <Text style={styles.inputLabel}>{t('Add a caption')}</Text>
            <TextInput
              style={[
                styles.textInput,
                { height: 80, textAlignVertical: "top" },
              ]}
              placeholder={t('e.g. My go-to weekend look ✨')}
              placeholderTextColor={Colors.textSecondary}
              value={shareCaption}
              onChangeText={setShareCaption}
              multiline
              autoFocus
            />
            <TouchableOpacity
              style={[styles.confirmSaveBtn, postingShare && { opacity: 0.5 }]}
              onPress={() => void postShare('feed')}
              disabled={postingShare}
            >
              <Ionicons name="people-outline" size={16} color={Colors.white} />
              <Text style={styles.confirmSaveBtnText}>{t('Post to my Feed')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.confirmSaveBtn, { marginTop: Spacing.sm, backgroundColor: Colors.textPrimary }, postingShare && { opacity: 0.5 }]}
              onPress={() => void postShare('story')}
              disabled={postingShare}
            >
              <Ionicons name="add-circle-outline" size={16} color={Colors.white} />
              <Text style={styles.confirmSaveBtnText}>{t('Post to my Story')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.confirmSaveBtn, { marginTop: Spacing.sm, backgroundColor: Colors.white, borderWidth: 1.5, borderColor: Colors.primary }]}
              onPress={() => {
                setShareModalVisible(false);
                openShareBar({
                  message: shareCaption.trim() || t('My ModTok look'),
                  link: myUserId ? profileLink(myUserId) : null,
                  image: sharePieceUrls()[0] ?? null,
                  onSharePicture: sharePieceUrls().length
                    ? (app) => navigation.navigate('InstagramShare', { app, urls: sharePieceUrls() })
                    : undefined,
                });
              }}
            >
              <Ionicons name="share-outline" size={16} color={Colors.primary} />
              <Text style={[styles.confirmSaveBtnText, { color: Colors.primary }]}>{t('Send to a friend')}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </AppModal>

      {/* Change Category Picker Modal */}
      <AppModal
        sheet
        visible={pickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setPickerVisible(false)}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t('Choose Category')}</Text>
            <FlatList
              data={ALL_CATEGORIES}
              keyExtractor={(item) => item}
              renderItem={({ item }) => {
                const isSelected =
                  editingIndex !== null &&
                  slots[editingIndex]?.category === item;
                return (
                  <TouchableOpacity
                    style={[
                      styles.categoryOption,
                      isSelected && styles.categoryOptionSelected,
                    ]}
                    onPress={() => selectCategory(item)}
                  >
                    <Text
                      style={[
                        styles.categoryOptionText,
                        isSelected && styles.categoryOptionTextSelected,
                      ]}
                    >
                      {item}
                    </Text>
                    {isSelected && (
                      <Ionicons
                        name="checkmark"
                        size={18}
                        color={Colors.primary}
                      />
                    )}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </TouchableOpacity>
      </AppModal>

      <StyleMeSheet visible={showStyleMe} onClose={() => setShowStyleMe(false)} onWear={wearOutfit} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  styleMe: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 6,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  styleMeText: { color: Colors.white, fontWeight: "800", fontSize: Typography.fontSize.base },
  styleMeSub: { color: Colors.white, opacity: 0.85, fontSize: Typography.fontSize.xs },
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  title: {
    flex: 1,
    fontSize: Typography.fontSize.xl,
    fontWeight: "700",
    color: Colors.textPrimary,
    letterSpacing: -0.5,
    textAlign: "center",
  },
  saveBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  savedBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.green,
    marginHorizontal: Spacing.base,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  savedBannerText: {
    color: Colors.white,
    fontWeight: "600",
    marginLeft: Spacing.xs,
    fontSize: Typography.fontSize.sm,
  },
  hint: {
    textAlign: "center",
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: Spacing.base },
  slotWrapper: { marginBottom: Spacing.md, borderRadius: BorderRadius.lg },
  dropTarget: {
    borderWidth: 2,
    borderColor: Colors.primary,
    borderStyle: "dashed",
    borderRadius: BorderRadius.lg,
  },
  slotContainer: { borderRadius: BorderRadius.lg },
  dragging: {
    opacity: 0.85,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
    zIndex: 999,
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  deleteSlotBtn: { padding: 2, opacity: 0.6 },
  dragHandle: { padding: 4, opacity: 0.5 },
  categoryLabelContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.black,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: Spacing.base,
    paddingVertical: 5,
  },
  categoryLabel: {
    color: Colors.white,
    fontWeight: "700",
    fontSize: Typography.fontSize.sm,
    letterSpacing: 0.3,
  },
  itemCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  arrowBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  itemImage: { flex: 1, height: 140, borderRadius: BorderRadius.sm },
  itemImageFill: { width: "100%", height: "100%", borderRadius: BorderRadius.sm },
  itemInfo: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: Spacing.xs,
    paddingHorizontal: Spacing.xs,
  },
  itemName: {
    fontSize: Typography.fontSize.sm,
    fontWeight: "600",
    color: Colors.textPrimary,
    flex: 1,
  },
  itemBrand: {
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    marginLeft: Spacing.sm,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    marginTop: Spacing.xs,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Colors.lightGray,
    marginHorizontal: 2,
  },
  activeDot: { backgroundColor: Colors.primary, width: 14 },
  emptyCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  emptyText: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary },
  addOccasionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderStyle: "dashed",
    borderRadius: BorderRadius.lg,
  },
  addOccasionText: {
    color: Colors.primary,
    fontWeight: "600",
    fontSize: Typography.fontSize.sm,
  },
  actionRow: { flexDirection: "row", gap: Spacing.md, marginTop: Spacing.sm },
  shareBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
  },
  shareBtnText: {
    color: Colors.primary,
    fontWeight: "600",
    fontSize: Typography.fontSize.sm,
  },
  saveOutfitBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: BorderRadius.pill,
    backgroundColor: Colors.primary,
    paddingVertical: Spacing.md,
    gap: Spacing.xs,
  },
  saveOutfitBtnText: {
    color: Colors.white,
    fontWeight: "600",
    fontSize: Typography.fontSize.sm,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  saveModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  saveModalKeyboard: {
    width: "100%",
  },
  saveModalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xl,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 12,
  },
  saveModalHeader: {
    minHeight: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  saveModalCloseButton: {
    position: "absolute",
    right: 0,
    top: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  saveModalSubtitle: {
    color: Colors.textSecondary,
    textAlign: "center",
    fontSize: Typography.fontSize.sm,
    lineHeight: 19,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.base,
  },
  saveModalChips: {
    flexDirection: "row",
    gap: Spacing.sm,
    paddingVertical: 4,
  },
  optionalLabel: {
    fontWeight: "400",
    color: Colors.textSecondary,
  },
  manageOccasionsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    alignSelf: "flex-start",
    marginBottom: Spacing.base,
  },
  manageOccasionsText: {
    color: Colors.primary,
    fontSize: Typography.fontSize.sm,
    fontWeight: "600",
  },
  tryOnLookBtn: {
    marginTop: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: Colors.white,
  },
  tryOnLookText: { color: Colors.primary, fontWeight: '800', fontSize: Typography.fontSize.base },
  lookPhotoCard: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  lookPhotoIcon: {
    width: 52,
    height: 58,
    borderRadius: BorderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primaryLight,
  },
  lookPhotoPreview: { width: 52, height: 58, borderRadius: BorderRadius.sm, backgroundColor: Colors.background },
  lookPhotoCopy: { flex: 1 },
  lookPhotoTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  lookPhotoText: { marginTop: 3, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 16 },
  removeLookPhotoBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  occasionManagerList: {
    maxHeight: 280,
  },
  occasionManagerListContent: {
    paddingBottom: Spacing.sm,
  },
  occasionManagerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
    paddingVertical: Spacing.md,
  },
  occasionManagerName: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    flex: 1,
  },
  occasionManagerActions: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  occasionManagerIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: Spacing.sm,
    paddingBottom: 40,
    maxHeight: "80%",
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.lightGray,
    alignSelf: "center",
    marginBottom: Spacing.md,
  },
  modalTitle: {
    fontSize: Typography.fontSize.base,
    fontWeight: "700",
    color: Colors.textPrimary,
    textAlign: "center",
    marginBottom: Spacing.md,
  },
  categoryOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  categoryOptionSelected: { backgroundColor: Colors.background },
  categoryOptionText: {
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  categoryOptionTextSelected: { fontWeight: "700", color: Colors.primary },
  inputLabel: {
    fontSize: Typography.fontSize.sm,
    fontWeight: "600",
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  textInput: {
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  catChip: {
    paddingHorizontal: Spacing.base,
    paddingVertical: 7,
    borderRadius: BorderRadius.pill,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  catChipSelected: { backgroundColor: Colors.black, borderColor: Colors.black },
  catChipText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: "600",
    color: Colors.textPrimary,
  },
  catChipTextSelected: { color: Colors.white },
  newCatRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginBottom: Spacing.base,
  },
  newOccInput: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  addCatBtn: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.pill,
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmSaveBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    paddingVertical: Spacing.md,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: Spacing.xs,
  },
  confirmSaveBtnText: {
    color: Colors.white,
    fontWeight: "700",
    fontSize: Typography.fontSize.sm,
  },
  saveActionsRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  cancelSaveBtn: {
    flex: 1,
    borderRadius: BorderRadius.pill,
    paddingVertical: Spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: Colors.textSecondary,
    backgroundColor: Colors.white,
  },
  cancelSaveBtnText: {
    color: Colors.textPrimary,
    fontWeight: "700",
    fontSize: Typography.fontSize.sm,
  },
});
