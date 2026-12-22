import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Colors, Spacing, Typography, BorderRadius } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import DailyLookCard from '../components/DailyLookCard';
import { DailyLook, getDailyLookStreak, getDailyLooks, isDailyLookEditor } from '../lib/dailyLook';
import { t } from '../i18n';

/** Today's "Guess who wore this?" outfit and all the past answers. */
export default function GuessWhoScreen({ navigation }: { navigation: any }) {
  const [looks, setLooks] = useState<DailyLook[]>([]);
  const [streak, setStreak] = useState(0);
  const [editor, setEditor] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getDailyLooks(30), getDailyLookStreak(), isDailyLookEditor()])
      .then(([latest, currentStreak, canEdit]) => {
        if (!active) return;
        setLooks(latest);
        setStreak(currentStreak);
        setEditor(canEdit);
        setFailed(false);
      })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []));

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScreenHeader title={t('Guess who wore this?')} onBack={() => navigation.goBack()} />
      {editor && (
        <TouchableOpacity style={styles.editorButton} onPress={() => navigation.navigate('DailyLookEditor')} accessibilityRole="button">
          <Ionicons name="calendar-outline" size={18} color={Colors.primary} />
          <Text style={styles.editorButtonText}>{t('Plan the next outfits')}</Text>
        </TouchableOpacity>
      )}
      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xxxl }} />
      ) : (
        <FlatList
          data={looks}
          keyExtractor={(look) => look.id}
          renderItem={({ item, index }) => (
            <DailyLookCard
              look={item}
              // The streak belongs to the latest answer, not to older ones.
              streak={index === 0 || (index === 1 && !looks[0].revealed) ? streak : 0}
              onChange={(updated) => setLooks((previous) => previous.map((look) => (look.id === updated.id ? updated : look)))}
            />
          )}
          ListEmptyComponent={(
            <Text style={styles.empty}>
              {failed ? t('Could not load the game. Please check your connection and try again.') : t('The first outfit is coming soon.')}
            </Text>
          )}
          ListFooterComponent={looks.length > 0 ? (
            <Text style={styles.disclaimer}>{t('Just for fun. The people named in this game are not affiliated with ModTok and don’t endorse it.')}</Text>
          ) : null}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  editorButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, marginHorizontal: Spacing.base, marginBottom: Spacing.md, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: Colors.white },
  editorButtonText: { color: Colors.primary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  empty: { padding: Spacing.xxl, textAlign: 'center', color: Colors.textSecondary, fontSize: Typography.fontSize.base },
  disclaimer: { paddingHorizontal: Spacing.xl, paddingTop: Spacing.base, paddingBottom: Spacing.xxxl, textAlign: 'center', color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 16 },
});
