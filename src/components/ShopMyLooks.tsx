import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { supabase } from '../lib/supabase';
import { t } from '../i18n';
import { useCurrency } from '../lib/currency';

type ShopPiece = { id: string; title: string; price_cents: number; currency?: string; image_urls: string[] | null; size_group?: string | null };

export async function getShopPieces(sellerId: string): Promise<ShopPiece[]> {
  const { data } = await supabase
    .from('marketplace_listings')
    .select('*')
    .eq('seller_id', sellerId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(60);
  // A brand's piece in several sizes shows once.
  const seen = new Set<string>();
  return ((data ?? []) as ShopPiece[]).filter((piece) => {
    if (!piece.size_group) return true;
    if (seen.has(piece.size_group)) return false;
    seen.add(piece.size_group);
    return true;
  }).slice(0, 30);
}

/** A row of the pieces a stylist or influencer is selling, shown on their profile. */
export default function ShopMyLooks({ sellerId, title = t('Shop my closet'), emptyText }: { sellerId: string; title?: string; emptyText?: string }) {
  const navigation = useNavigation<any>();
  const { show } = useCurrency();
  const [pieces, setPieces] = useState<ShopPiece[] | null>(null);

  useEffect(() => {
    getShopPieces(sellerId).then(setPieces).catch(() => setPieces([]));
  }, [sellerId]);

  if (!pieces || (pieces.length === 0 && !emptyText)) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      {pieces.length === 0 ? <Text style={styles.empty}>{emptyText}</Text> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {pieces.map((piece) => (
            <TouchableOpacity key={piece.id} style={styles.card} onPress={() => navigation.navigate('ProductDetail', { listingId: piece.id })}>
              <View style={styles.imageWrap}>
                {!!piece.image_urls?.[0] && <Image source={{ uri: piece.image_urls[0] }} style={styles.image} resizeMode="cover" />}
              </View>
              <Text style={styles.name} numberOfLines={1}>{piece.title}</Text>
              <Text style={styles.price}>{show(piece.price_cents, piece.currency)}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: Spacing.sm },
  title: { fontSize: Typography.fontSize.base, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.sm, paddingHorizontal: Spacing.base },
  empty: { fontSize: Typography.fontSize.sm, color: Colors.textSecondary, paddingHorizontal: Spacing.base },
  row: { gap: Spacing.sm, paddingHorizontal: Spacing.base },
  card: { width: 112 },
  imageWrap: { width: 112, height: 140, borderRadius: BorderRadius.md, backgroundColor: Colors.white, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  name: { fontSize: Typography.fontSize.xs, color: Colors.textPrimary, marginTop: 4 },
  price: { fontSize: Typography.fontSize.sm, fontWeight: '700', color: Colors.textPrimary },
});
