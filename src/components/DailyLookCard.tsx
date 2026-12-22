import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { Colors, Spacing, Typography, BorderRadius } from '../theme';
import OutfitMosaic, { markLook } from './OutfitMosaic';
import { DailyLook, GAME_NAME, answerTitle, guessDailyLook, questionFor, rateDailyLook, shareDailyLook } from '../lib/dailyLook';
import { t, tn } from '../i18n';

const MAX_APP_WIDTH = 430;

type Props = {
  look: DailyLook;
  /** How many revealed outfits in a row you guessed right. */
  streak: number;
  /** Called after you guess or rate. */
  onChange: (look: DailyLook) => void;
};

/**
 * Mod Mystery, "Guess who wore this?": the pieces of an outfit and four names. One guess, and the answer
 * comes the next day, with the photo of the person wearing it when we have the right to show it.
 */
export default function DailyLookCard({ look, streak, onChange }: Props) {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width, MAX_APP_WIDTH);
  const [selected, setSelected] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => setSelected(null), [look.id]);

  const guessed = look.my_guess != null;
  const open = !look.revealed && !guessed;
  const won = look.revealed && look.my_guess === look.answer_index;
  const answer = look.answer_index != null ? look.choices[look.answer_index] : '';
  // The person wearing it on the left, the pieces on the right.
  const pictures = look.revealed && look.reveal_image_url
    ? [markLook(look.reveal_image_url), ...look.image_urls]
    : look.image_urls;

  const lockIn = async () => {
    if (selected == null || saving) return;
    setSaving(true);
    try {
      const saved = await guessDailyLook(look.id, selected);
      onChange({ ...look, my_guess: saved, guess_count: look.guess_count + 1 });
    } catch (error: any) {
      Alert.alert(t('Could not save your guess'), error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const rate = async (stars: number) => {
    const total = (look.rating_average ?? 0) * look.rating_count - (look.my_stars ?? 0) + stars;
    const count = look.rating_count + (look.my_stars == null ? 1 : 0);
    onChange({ ...look, my_stars: stars, rating_count: count, rating_average: total / count });
    try {
      await rateDailyLook(look.id, stars);
    } catch (error: any) {
      onChange(look);
      Alert.alert(t('Could not save your rating'), error?.message ?? t('Please try again.'));
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>
            {t('{game} #{n}', { game: GAME_NAME, n: look.look_number }).toUpperCase()}{look.revealed ? ` · ${t('THE ANSWER')}` : ''}
          </Text>
          <Text style={styles.title}>{look.revealed ? answerTitle(look.kind, answer) : questionFor(look.kind)}</Text>
        </View>
        {streak > 1 && (
          <View style={styles.streak} accessibilityLabel={t('{n} right in a row', { n: streak })}>
            <Text style={styles.streakText}>🔥 {streak}</Text>
          </View>
        )}
      </View>

      <OutfitMosaic urls={pictures} style={{ width: cardWidth, height: cardWidth * (look.revealed ? 1.05 : 0.78) }} />

      <View style={styles.body}>
        {!look.revealed && !!look.clue && (
          <Text style={styles.clue}><Text style={styles.clueLabel}>{t('Clue:')} </Text>{look.clue}</Text>
        )}

        {!look.revealed && (
          <View style={styles.choices}>
            {look.choices.map((name, index) => {
              const active = guessed ? look.my_guess === index : selected === index;
              return (
                <TouchableOpacity
                  key={index}
                  style={[styles.choice, active && styles.choiceActive, guessed && !active && styles.choiceFaded]}
                  onPress={() => setSelected(index)}
                  disabled={guessed || saving}
                  activeOpacity={0.8}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active, disabled: guessed }}
                >
                  <Text style={[styles.choiceText, active && styles.choiceTextActive]} numberOfLines={2}>{name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {open && (
          <TouchableOpacity
            style={[styles.mainButton, selected == null && styles.mainButtonOff]}
            onPress={lockIn}
            disabled={selected == null || saving}
            accessibilityRole="button"
          >
            {saving ? <ActivityIndicator color={Colors.white} /> : (
              <Text style={styles.mainButtonText}>{selected == null ? t('Pick an answer') : t('Lock in my guess')}</Text>
            )}
          </TouchableOpacity>
        )}

        {!look.revealed && (
          <Text style={styles.note}>
            {guessed
              ? t('Your guess is in. Come back tomorrow for the answer!')
              : t('You get one guess. The answer comes tomorrow.')}
            {look.guess_count > 0 ? ` ${tn(look.guess_count, '{n} guess so far.', '{n} guesses so far.')}` : ''}
          </Text>
        )}

        {look.revealed && (
          <>
            {guessed && (
              <Text style={[styles.result, won && styles.resultWon]}>
                {won ? t('✅ You guessed it!') : t('Your guess: {name}', { name: look.choices[look.my_guess as number] })}
              </Text>
            )}
            {!!look.guess_count && (
              <Text style={styles.note}>
                {t('{percent}% guessed right', { percent: Math.round(((look.correct_count ?? 0) / look.guess_count) * 100) })}
              </Text>
            )}
            {!!look.reveal_text && <Text style={styles.revealText}>{look.reveal_text}</Text>}
            {!!look.credit && <Text style={styles.credit}>{look.credit}</Text>}
            {!!look.reveal_link && (
              <TouchableOpacity style={styles.linkButton} onPress={() => { Linking.openURL(look.reveal_link as string).catch(() => {}); }} accessibilityRole="link">
                <Ionicons name="open-outline" size={17} color={Colors.primary} />
                <Text style={styles.linkButtonText}>{t('See the look')}</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        <View style={styles.footer}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rateLabel}>
              {look.my_stars && look.rating_average != null
                ? `${t('Average {average}', { average: look.rating_average.toFixed(1) })} · ${tn(look.rating_count, '{n} rating', '{n} ratings')}`
                : t('Rate this outfit')}
            </Text>
            <View style={styles.stars}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity key={star} onPress={() => { void rate(star); }} hitSlop={4} style={styles.star} accessibilityLabel={tn(star, '{n} star', '{n} stars')}>
                  <Ionicons name={star <= (look.my_stars ?? 0) ? 'star' : 'star-outline'} size={26} color={Colors.primary} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
          <TouchableOpacity style={styles.shareButton} onPress={() => shareDailyLook(look, streak, navigation)} accessibilityRole="button">
            <Ionicons name="paper-plane-outline" size={18} color={Colors.white} />
            <Text style={styles.shareButtonText}>{t('Share')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.white, borderBottomWidth: 8, borderBottomColor: Colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.base, paddingVertical: Spacing.md },
  kicker: { color: Colors.primary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.8 },
  title: { marginTop: 2, color: Colors.textPrimary, fontSize: Typography.fontSize.xl, fontWeight: '800', letterSpacing: -0.5 },
  streak: { paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.pill, backgroundColor: Colors.cream },
  streakText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  body: { padding: Spacing.base, gap: Spacing.md },
  clue: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, lineHeight: 21 },
  clueLabel: { fontWeight: '800' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: Spacing.sm },
  choice: { width: '48.8%', minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: BorderRadius.md, borderWidth: 1.5, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  choiceActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  choiceFaded: { opacity: 0.45 },
  choiceText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '700', textAlign: 'center' },
  choiceTextActive: { color: Colors.white },
  mainButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  mainButtonOff: { backgroundColor: Colors.mediumGray },
  mainButtonText: { color: Colors.white, fontSize: Typography.fontSize.md, fontWeight: '800' },
  note: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  result: { color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '800' },
  resultWon: { color: '#2E7D55' },
  revealText: { color: Colors.textPrimary, fontSize: Typography.fontSize.base, lineHeight: 21 },
  credit: { color: Colors.textSecondary, fontSize: Typography.fontSize.xs, lineHeight: 16 },
  linkButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.primary },
  linkButtonText: { color: Colors.primary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  rateLabel: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '700' },
  stars: { flexDirection: 'row', marginTop: 2, marginLeft: -3 },
  star: { padding: 3 },
  shareButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: Spacing.lg, borderRadius: BorderRadius.pill, backgroundColor: Colors.black },
  shareButtonText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '800' },
});
