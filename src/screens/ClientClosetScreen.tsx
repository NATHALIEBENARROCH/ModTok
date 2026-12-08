import React, { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, FlatList, Image, ActivityIndicator, TouchableOpacity, Alert, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import { supabase } from '../lib/supabase';
import { endClientLink } from '../lib/proClients';

type Piece = { id: string; name: string; category: string; image_url: string | null; added_by: string | null };

// Stylist view of one client's closet. Adding clothes and building outfits for the client come next.
export default function ClientClosetScreen({ navigation, route }: { navigation: any; route: any }) {
  const { linkId, clientId, name } = route.params as { linkId: string; clientId: string; name: string };
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [loading, setLoading] = useState(true);
  const { width } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 430) - Spacing.base * 2 - Spacing.sm * 2) / 3);

  useFocusEffect(useCallback(() => {
    let active = true;
    supabase
      .from('closet_items')
      .select('id, name, category, image_url, added_by')
      .eq('user_id', clientId)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (!active) return;
        setPieces((data ?? []) as Piece[]);
        setLoading(false);
      });
    return () => { active = false; };
  }, [clientId]));

  const removeClient = () => {
    Alert.alert(`Stop working with ${name}?`, 'You will no longer see their closet. They keep everything in it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove client',
        style: 'destructive',
        onPress: async () => {
          await endClientLink(linkId);
          navigation.goBack();
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={name} onBack={() => navigation.goBack()} />
      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xl }} />
      ) : (
        <FlatList
          data={pieces}
          keyExtractor={(p) => p.id}
          numColumns={3}
          columnWrapperStyle={{ gap: Spacing.sm }}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.comingCard}>
              <Ionicons name="construct-outline" size={20} color={Colors.primary} />
              <Text style={styles.comingText}>Next: add clothes for {name} and send them outfits, right from here.</Text>
            </View>
          }
          ListEmptyComponent={
            <Text style={styles.empty}>{name}'s closet is empty for now.</Text>
          }
          renderItem={({ item }) => (
            <View style={[styles.tile, { width: tile, height: tile }]}>
              {item.image_url ? (
                <Image source={{ uri: item.image_url }} style={styles.image} resizeMode="contain" />
              ) : (
                <Ionicons name="shirt-outline" size={28} color={Colors.mediumGray} />
              )}
            </View>
          )}
          ListFooterComponent={
            <TouchableOpacity style={styles.removeBtn} onPress={removeClient}>
              <Text style={styles.removeText}>Remove client</Text>
            </TouchableOpacity>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { paddingHorizontal: Spacing.base, paddingBottom: 60, gap: Spacing.sm },
  tile: { backgroundColor: Colors.white, borderRadius: BorderRadius.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  image: { width: '90%', height: '90%' },
  comingCard: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', backgroundColor: Colors.white, borderRadius: BorderRadius.md, padding: Spacing.md, marginBottom: Spacing.sm },
  comingText: { flex: 1, fontSize: Typography.fontSize.sm, color: Colors.textSecondary },
  empty: { textAlign: 'center', color: Colors.textSecondary, marginTop: Spacing.xl },
  removeBtn: { alignSelf: 'center', marginTop: Spacing.xl, padding: Spacing.md },
  removeText: { color: Colors.primaryDark, fontWeight: '600' },
});
