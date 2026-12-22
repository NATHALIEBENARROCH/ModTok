import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Colors, Spacing, Typography, BorderRadius } from '../theme';
import DailyLookCard from './DailyLookCard';
import OutfitMosaic from './OutfitMosaic';
import { DailyLook, GAME_NAME, answerTitle, getDailyLookStreak, getDailyLooks, isDailyLookEditor } from '../lib/dailyLook';
import { t } from '../i18n';

const SEEN_KEY = 'modtok.dailyLook.seenReveal';

/**
 * The game at the top of the Feed. A new reveal and an outfit you haven't guessed yet are
 * shown in full; once you've seen or played them, they become a small strip the next time you
 * open the app. Shows nothing until the game is turned on in Supabase and has an outfit.
 */
export default function DailyLookFeed({ refreshing }: { refreshing: boolean }) {
  const navigation = useNavigation<any>();
  const [looks, setLooks] = useState<DailyLook[]>([]);
  const [streak, setStreak] = useState(0);
  const [editor, setEditor] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // Cards shown in full stay that way while the app is open, so nothing jumps after a guess.
  const fullIds = useRef(new Set<string>());

  const load = useCallback(async () => {
    try {
      const [latest, currentStreak, canEdit, seen] = await Promise.all([
        getDailyLooks(2),
        getDailyLookStreak(),
        isDailyLookEditor(),
        AsyncStorage.getItem(SEEN_KEY).catch(() => null),
      ]);
      latest.forEach((look, index) => {
        if (look.revealed) {
          // Only the latest reveal is news.
          const newest = latest.findIndex((other) => other.revealed) === index;
          if (newest && seen !== look.id) {
            fullIds.current.add(look.id);
            void AsyncStorage.setItem(SEEN_KEY, look.id).catch(() => {});
          }
        } else if (look.my_guess == null) {
          fullIds.current.add(look.id);
        }
      });
      setLooks(latest);
      setStreak(currentStreak);
      setEditor(canEdit);
      setLoaded(true);
    } catch {
      // Not turned on yet, or no connection: the rest of the Feed works without the game.
    }
  }, []);

  // Loads with the Feed: each time the tab opens and on pull to refresh.
  useEffect(() => {
    if (!refreshing) void load();
  }, [refreshing, load]);

  const change = (updated: DailyLook) => setLooks((previous) => previous.map((look) => (look.id === updated.id ? updated : look)));

  if (!loaded) return null;
  const today = looks.find((look) => !look.revealed);
  const reveal = looks.find((look) => look.revealed);
  const openGame = () => navigation.navigate('GuessWho');

  const show = (look: DailyLook) => fullIds.current.has(look.id) ? (
    <DailyLookCard key={look.id} look={look} streak={streak} onChange={change} />
  ) : (
    <TouchableOpacity key={look.id} style={styles.strip} onPress={openGame} activeOpacity={0.85} accessibilityRole="button">
      <View style={styles.thumb}><OutfitMosaic urls={look.image_urls} compact /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.stripTitle} numberOfLines={1}>
          {look.revealed ? answerTitle(look.kind, look.choices[look.answer_index ?? 0]) : GAME_NAME}
        </Text>
        <Text style={styles.stripText} numberOfLines={2}>
          {look.revealed
            ? t('{game} #{n}. See the answer again.', { game: GAME_NAME, n: look.look_number })
            : t('Your guess is in. The answer comes tomorrow.')}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.primary} />
    </TouchableOpacity>
  );

  return (
    <View>
      {/* A new answer first, then today's outfit. */}
      {reveal && fullIds.current.has(reveal.id) && show(reveal)}
      {today && show(today)}
      {!today && reveal && !fullIds.current.has(reveal.id) && show(reveal)}
      {editor && !today && (
        <TouchableOpacity style={styles.strip} onPress={() => navigation.navigate('DailyLookEditor')} activeOpacity={0.85} accessibilityRole="button">
          <View style={[styles.thumb, styles.addThumb]}><Ionicons name="add" size={26} color={Colors.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.stripTitle}>{t('Add today’s outfit')}</Text>
            <Text style={styles.stripText}>{t('{game}. Only the ModTok team sees this.', { game: GAME_NAME })}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.primary} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, margin: Spacing.md, padding: Spacing.sm, paddingRight: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  thumb: { width: 56, height: 56, borderRadius: BorderRadius.md, overflow: 'hidden' },
  addThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.cream },
  stripTitle: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  stripText: { marginTop: 2, color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
});
