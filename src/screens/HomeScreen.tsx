import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  StyleSheet,
  ImageStyle,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import ModTokLogo from '../components/ModTokLogo';
import PortalSwitcher from '../components/PortalSwitcher';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { useCloset } from '../context/ClosetContext';
import { useCategories } from '../context/CategoryContext';
import EditCategoriesSheet from '../components/EditCategoriesSheet';
import { t, tn } from '../i18n';

// Swipe left and right through the pieces of a category right on its Sort card.
// A tap still opens the category (the card's own onPress), a sideways swipe flips pieces.
function PiecesCarousel({ images }: { images: string[] }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  if (images.length <= 1) {
    return <Image source={{ uri: images[0] }} style={styles.categoryImage} resizeMode="contain" />;
  }
  return (
    <View style={styles.carousel} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {images.map((uri, index) => (
            <View key={`${uri}-${index}`} style={[styles.carouselPage, { width }]}>
              <Image source={{ uri }} style={styles.categoryImage} resizeMode="contain" />
            </View>
          ))}
        </ScrollView>
      )}
      <View style={styles.carouselCounter} pointerEvents="none">
        <Text style={styles.carouselCounterText}>{Math.min(page + 1, images.length)} / {images.length}</Text>
      </View>
    </View>
  );
}

const CATEGORY_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  all: 'apps-outline',
  dresses: 'woman-outline',
  jackets: 'shirt-outline',
  coats: 'shirt-outline',
  suits: 'briefcase-outline',
  sweaters: 'layers-outline',
  cardigans: 'layers-outline',
  tops: 'shirt-outline',
  shirts: 'shirt-outline',
  blouses: 'shirt-outline',
  't shirts': 'shirt-outline',
  pants: 'color-palette-outline',
  shorts: 'color-palette-outline',
  skirts: 'sparkles-outline',
  shoes: 'footsteps-outline',
  boots: 'walk-outline',
  sneakers: 'footsteps-outline',
  bags: 'bag-handle-outline',
  jewelry: 'diamond-outline',
  accessories: 'watch-outline',
  activewear: 'bicycle-outline',
};

// These built-in categories only get a card once they hold a piece, so the Sort tab stays short.
const SHOW_WHEN_FILLED = ['coats', 'cardigans', 'blouses', 't shirts', 'shorts', 'activewear'];

const iconFor = (category: string) => CATEGORY_ICONS[category.toLowerCase()] ?? 'pricetag-outline';

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const { items } = useCloset();
  const { visibleCategories, categoriesWithItems, isHidden, setHidden } = useCategories();

  const removeFromList = (category: string) => {
    Alert.alert(
      t('Remove {category}?', { category: category }),
      t('It disappears from your Sort tab. Your pieces stay in your closet, and you can bring it back with Edit categories.'),
      [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Remove'), style: 'destructive', onPress: () => setHidden(category, true) },
      ],
    );
  };
  const [editing, setEditing] = useState(false);

  const hasItems = (category: string) => categoriesWithItems.some((c) => c.toLowerCase() === category.toLowerCase());
  const sortCategories = [
    'All',
    ...visibleCategories.filter((c) => !SHOW_WHEN_FILLED.includes(c.toLowerCase()) || hasItems(c)),
    // Pieces saved under a category that is no longer in the list still get a card.
    ...categoriesWithItems.filter((c) => !isHidden(c) && !visibleCategories.some((v) => v.toLowerCase() === c.toLowerCase())),
  ];

  function getCategoryItems(category: string) {
    if (category === 'All') return items;
    return items.filter((item) => (item.category ?? '').toLowerCase() === category.toLowerCase());
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.notificationButton} onPress={() => setEditing(true)} activeOpacity={0.8} accessibilityLabel={t('Edit categories')}>
          <Ionicons name="create-outline" size={20} color={Colors.black} />
        </TouchableOpacity>
        <ModTokLogo size="small" />
        <TouchableOpacity style={styles.notificationButton} activeOpacity={0.8}>
          <Ionicons name="notifications-outline" size={22} color={Colors.black} />
        </TouchableOpacity>
      </View>
      <PortalSwitcher />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleBlock}>
          <Text style={styles.title}>{t('Sort your wardrobe')}</Text>
          <Text style={styles.subtitle}>{t('Choose a category to browse, edit, or delete pieces.')}</Text>
          <TouchableOpacity style={styles.editButton} onPress={() => setEditing(true)} activeOpacity={0.8} accessibilityRole="button">
            <Ionicons name="options-outline" size={16} color={Colors.textPrimary} />
            <Text style={styles.editButtonText}>{t('Edit categories')}</Text>
          </TouchableOpacity>
        </View>

        {sortCategories.map((category) => {
          const categoryItems = getCategoryItems(category);
          const featuredItem = categoryItems[0];
          const itemCount = categoryItems.length;

          return (
            <TouchableOpacity
              key={category}
              style={styles.categoryCard}
              onPress={() => navigation.navigate('ClosetBrowse', { category })}
              activeOpacity={0.86}
            >
              <View style={styles.cardArtwork}>
                {featuredItem?.image ? (
                  <PiecesCarousel images={categoryItems.filter((i) => !!i.image).slice(0, 30).map((i) => i.image as string)} />
                ) : (
                  <View style={styles.emptyArtwork}>
                    <Ionicons name={iconFor(category)} size={54} color={Colors.primary} />
                  </View>
                )}
                {category !== 'All' && (
                  <TouchableOpacity
                    style={styles.removeBadge}
                    onPress={() => removeFromList(category)}
                    hitSlop={10}
                    accessibilityLabel={t('Remove {category}', { category: category })}
                  >
                    <Ionicons name="close" size={18} color={Colors.textPrimary} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.cardFooter}>
                <View>
                  <Text style={styles.categoryLabel}>{category === 'All' ? t('Browse everything') : t('Browse your {category}', { category: t(category).toLowerCase() })}</Text>
                  <Text style={styles.itemCount}>
                    {itemCount === 0 ? t('No pieces yet') : tn(itemCount, '{n} piece', '{n} pieces')}
                  </Text>
                </View>
                <View style={styles.arrowCircle}>
                  <Ionicons name="chevron-forward" size={20} color={Colors.textPrimary} />
                </View>
              </View>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity style={styles.addCard} onPress={() => setEditing(true)} activeOpacity={0.86}>
          <Ionicons name="add-circle-outline" size={26} color={Colors.primary} />
          <Text style={styles.addCardText}>{t('Add or remove categories')}</Text>
        </TouchableOpacity>

        <View style={{ height: 108 }} />
      </ScrollView>
      <EditCategoriesSheet visible={editing} onClose={() => setEditing(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  },
  headerSpacer: {
    width: 36,
    height: 36,
  },
  notificationButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.base,
  },
  titleBlock: {
    alignItems: 'center',
    marginTop: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: Typography.fontSize.xl,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    maxWidth: 290,
    textAlign: 'center',
    marginTop: Spacing.xs,
    color: Colors.textSecondary,
    fontSize: Typography.fontSize.sm,
    lineHeight: 19,
  },
  removeBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
    backgroundColor: Colors.white,
    marginBottom: Spacing.md,
  },
  addCardText: {
    fontSize: Typography.fontSize.md,
    fontWeight: '800',
    color: Colors.primary,
  },
  editButton: {
    marginTop: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.pill,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    backgroundColor: Colors.white,
  },
  editButtonText: {
    fontSize: Typography.fontSize.sm,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  categoryCard: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    borderColor: Colors.textPrimary,
    overflow: 'hidden',
    marginBottom: Spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardArtwork: {
    height: 174,
    backgroundColor: '#FFFDF9',
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  carousel: {
    width: '100%',
    height: '100%',
  },
  carouselPage: {
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  carouselCounter: {
    position: 'absolute',
    bottom: 8,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  carouselCounterText: {
    color: Colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  categoryImage: {
    width: '92%',
    height: '92%',
  } as ImageStyle,
  emptyArtwork: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#F9E5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    minHeight: 76,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryLabel: {
    fontSize: Typography.fontSize.lg,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  itemCount: {
    marginTop: 3,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  arrowCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F6E2DE',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
