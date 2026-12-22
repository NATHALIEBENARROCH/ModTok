import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import ScreenHeader from '../components/ScreenHeader';
import OutfitMosaic from '../components/OutfitMosaic';
import { useOutfit } from '../context/OutfitContext';
import { useCloset } from '../context/ClosetContext';
import { uploadImageToSupabase } from '../lib/uploadImage';
import {
  DailyLookEntry, MysteryKind, addDays, deleteDailyLook, getDailyLookSchedule, getDailyLookToday, saveDailyLook,
} from '../lib/dailyLook';
import { formatDate, t } from '../i18n';

const MAX_PIECES = 10;
const isUploaded = (url?: string | null): url is string => Boolean(url && /^https?:\/\//.test(url));
const dayLabel = (day: string) => formatDate(`${day}T12:00:00`, { weekday: 'long', month: 'short', day: 'numeric' });

/** Uploads photos still on this phone; uploaded ones are kept as they are. */
async function uploadAll(urls: string[]): Promise<string[]> {
  const uploaded: string[] = [];
  // One at a time: each file name comes from the current time.
  for (const url of urls) {
    const result = isUploaded(url) ? url : await uploadImageToSupabase(url, 'daily-look');
    if (!result) throw new Error(t('One of your photos could not be uploaded. Please try again.'));
    uploaded.push(result);
  }
  return uploaded;
}

function shuffled<T>(list: T[]): T[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** Where the ModTok team plans the "Guess who wore this?" outfits, one per day. */
export default function DailyLookEditorScreen({ navigation }: { navigation: any }) {
  const { outfits } = useOutfit();
  const { items } = useCloset();
  const [today, setToday] = useState<string | null>(null);
  const [schedule, setSchedule] = useState<DailyLookEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DailyLookEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const [kind, setKind] = useState<MysteryKind>('who');
  const [day, setDay] = useState('');
  const [pieces, setPieces] = useState<string[]>([]);
  const [answer, setAnswer] = useState('');
  const [others, setOthers] = useState(['', '', '']);
  const [clue, setClue] = useState('');
  const [revealText, setRevealText] = useState('');
  const [revealLink, setRevealLink] = useState('');
  const [revealPhoto, setRevealPhoto] = useState<string | null>(null);
  const [credit, setCredit] = useState('');
  const [rightsOk, setRightsOk] = useState(false);

  const load = useCallback(async () => {
    try {
      const current = await getDailyLookToday();
      setSchedule(await getDailyLookSchedule(current));
      setToday(current);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const started = Boolean(editing && today && editing.play_date <= today);
  const isTaken = (candidate: string) => schedule.some((entry) => entry.play_date === candidate && entry.id !== editing?.id);

  /** The next day without an outfit, going forward or back; null when there is none. */
  const freeDay = (from: string, step: 1 | -1): string | null => {
    let candidate = from;
    while (today && candidate >= today) {
      if (!schedule.some((entry) => entry.play_date === candidate && entry.id !== editing?.id)) return candidate;
      candidate = addDays(candidate, step);
    }
    return null;
  };
  const previousDay = day ? freeDay(addDays(day, -1), -1) : null;

  const openForm = (entry: DailyLookEntry | null) => {
    if (!today) return;
    let firstFree = today;
    while (schedule.some((other) => other.play_date === firstFree)) firstFree = addDays(firstFree, 1);
    setEditing(entry);
    setKind(entry?.kind ?? 'who');
    setCredit(entry?.credit ?? '');
    setDay(entry?.play_date ?? firstFree);
    setPieces(entry?.image_urls ?? []);
    setAnswer(entry ? entry.choices[entry.answer_index] : '');
    setOthers(entry ? entry.choices.filter((_, index) => index !== entry.answer_index) : ['', '', '']);
    setClue(entry?.clue ?? '');
    setRevealText(entry?.reveal_text ?? '');
    setRevealLink(entry?.reveal_link ?? '');
    setRevealPhoto(entry?.reveal_image_url ?? null);
    setRightsOk(false);
    setFormOpen(true);
  };

  const pick = async (limit: number): Promise<string[]> => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), t('Photo library access is required to post your photos.'));
        return [];
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: limit > 1,
      selectionLimit: limit,
      quality: 0.85,
    });
    return result.canceled ? [] : result.assets.map((asset) => asset.uri);
  };

  const outfitPieces = (outfit: (typeof outfits)[number]) => outfit.item_ids
    .map((id) => items.find((item) => item.id === id))
    .map((item) => item?.image_url ?? item?.image)
    .filter(isUploaded)
    .slice(0, MAX_PIECES);

  const save = async () => {
    const names = [answer, ...others].map((name) => name.trim());
    const link = revealLink.trim();
    if (pieces.length === 0) return Alert.alert(t('Add the pieces'), t('Choose a saved outfit or add photos of each piece.'));
    if (names.some((name) => !name)) return Alert.alert(t('Add the answers'), t('Write the right answer and three wrong ones.'));
    if (new Set(names.map((name) => name.toLowerCase())).size < 4) return Alert.alert(t('Add the answers'), t('The four answers must be different.'));
    if (link && !/^https:\/\/\S+$/i.test(link)) return Alert.alert(t('Check the link'), t('The link must start with https://'));
    if (!rightsOk) return Alert.alert(t('Check the photos'), t('Please confirm that you can use these photos.'));
    setSaving(true);
    try {
      const [imageUrls, revealUrls] = [await uploadAll(pieces), await uploadAll(revealPhoto ? [revealPhoto] : [])];
      // Mix the names so the right one isn't always first. Unchanged names keep their places,
      // so people's guesses and the French version still match.
      const sameNames = Boolean(editing) && names[0] === editing?.choices[editing.answer_index]
        && names.slice(1).every((name) => editing?.choices.includes(name));
      const choices = editing && (started || sameNames) ? editing.choices : shuffled(names);
      const newClue = clue.trim() || null;
      const newText = revealText.trim() || null;
      // Drop the French parts whose English was rewritten; they would say something else.
      const french = editing?.fr ? {
        ...(choices === editing.choices && editing.fr.choices ? { choices: editing.fr.choices } : {}),
        ...(newClue === editing.clue && editing.fr.clue ? { clue: editing.fr.clue } : {}),
        ...(newText === editing.reveal_text && editing.fr.text ? { text: editing.fr.text } : {}),
      } : null;
      await saveDailyLook({
        play_date: day,
        kind,
        image_urls: imageUrls,
        clue: newClue,
        choices,
        fr: french,
        answer_index: editing && choices === editing.choices ? editing.answer_index : choices.indexOf(names[0]),
        reveal_text: newText,
        credit: credit.trim() || null,
        reveal_link: link || null,
        reveal_image_url: revealUrls[0] ?? null,
      }, editing?.id);
      setFormOpen(false);
      await load();
    } catch (error: any) {
      Alert.alert(t('Could not save'), error?.code === '23505' ? t('There is already an outfit on that day.') : error?.message ?? t('Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const remove = (entry: DailyLookEntry) => {
    Alert.alert(t('Remove this outfit?'), t('It will be taken out of the game, with its guesses and ratings.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Remove'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDailyLook(entry.id);
            await load();
          } catch (error: any) {
            Alert.alert(t('Could not remove'), error?.message ?? t('Please try again.'));
          }
        },
      },
    ]);
  };

  if (!formOpen) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScreenHeader title={t('Plan the next outfits')} onBack={() => navigation.goBack()} />
        {loading ? <ActivityIndicator color={Colors.primary} style={{ marginTop: Spacing.xxxl }} /> : (
          <ScrollView contentContainerStyle={styles.content}>
            {failed ? (
              <Text style={styles.helper}>{t('Could not load the game. Please check your connection and try again.')}</Text>
            ) : (
              <TouchableOpacity style={styles.mainButton} onPress={() => openForm(null)} accessibilityRole="button">
                <Ionicons name="add" size={20} color={Colors.white} />
                <Text style={styles.mainButtonText}>{t('Add an outfit')}</Text>
              </TouchableOpacity>
            )}
            {!failed && schedule.length === 0 && (
              <Text style={styles.helper}>{t('Nothing planned yet. Add a few days at once and they will appear by themselves, one each day.')}</Text>
            )}
            {schedule.map((entry) => (
              <TouchableOpacity key={entry.id} style={styles.row} onPress={() => openForm(entry)} activeOpacity={0.85}>
                <View style={styles.rowThumb}><OutfitMosaic urls={entry.image_urls} compact /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowDay}>{entry.play_date === today ? t('Today, in the Feed now') : dayLabel(entry.play_date)}</Text>
                  <Text style={styles.rowName} numberOfLines={1}>{entry.choices[entry.answer_index]}</Text>
                </View>
                <TouchableOpacity style={styles.iconBtn} onPress={() => remove(entry)} accessibilityLabel={t('Remove')}>
                  <Ionicons name="trash-outline" size={20} color={Colors.textSecondary} />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScreenHeader title={editing ? t('Edit outfit') : t('Add an outfit')} onBack={() => { if (!saving) setFormOpen(false); }} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{t('DAY')}</Text>
          <View style={styles.dayRow}>
            <TouchableOpacity style={styles.iconBtn} disabled={started || !previousDay} onPress={() => previousDay && setDay(previousDay)} accessibilityLabel={t('Earlier day')}>
              <Ionicons name="chevron-back" size={22} color={started || !previousDay ? Colors.mediumGray : Colors.primary} />
            </TouchableOpacity>
            <Text style={styles.dayText}>{day === today ? t('Today') : dayLabel(day)}</Text>
            <TouchableOpacity style={styles.iconBtn} disabled={started} onPress={() => { const next = freeDay(addDays(day, 1), 1); if (next) setDay(next); }} accessibilityLabel={t('Later day')}>
              <Ionicons name="chevron-forward" size={22} color={started ? Colors.mediumGray : Colors.primary} />
            </TouchableOpacity>
          </View>
          {started && <Text style={styles.helper}>{t('This outfit is already in the Feed, so only the clue and the answer’s details can change.')}</Text>}

          <Text style={styles.label}>{t('THE QUESTION')}</Text>
          <View style={styles.kindRow}>
            {([['who', t('Who wore it?')], ['when', t('When was it worn?')]] as const).map(([value, label]) => (
              <TouchableOpacity key={value} style={[styles.kind, kind === value && styles.kindActive, started && styles.inputOff]} disabled={started} onPress={() => setKind(value)} accessibilityRole="radio" accessibilityState={{ selected: kind === value }}>
                <Text style={[styles.kindText, kind === value && styles.kindTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>{t('THE PIECES')}</Text>
          {pieces.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pieceRow}>
              {pieces.map((url, index) => (
                <View key={`${url}-${index}`}>
                  <Image source={{ uri: url }} style={styles.piece} resizeMode="contain" />
                  {!started && (
                    <TouchableOpacity style={styles.removePiece} onPress={() => setPieces((previous) => previous.filter((_, i) => i !== index))} hitSlop={8} accessibilityLabel={t('Remove photo')}>
                      <Ionicons name="close" size={14} color={Colors.white} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </ScrollView>
          )}
          {!started && (
            <>
              <TouchableOpacity
                style={styles.outlineButton}
                disabled={pieces.length >= MAX_PIECES}
                onPress={async () => { const added = await pick(MAX_PIECES - pieces.length); setPieces((previous) => [...previous, ...added].slice(0, MAX_PIECES)); }}
              >
                <Ionicons name="images-outline" size={18} color={Colors.primary} />
                <Text style={styles.outlineButtonText}>{t('Add photos of the pieces')}</Text>
              </TouchableOpacity>
              {outfits.some((outfit) => outfitPieces(outfit).length > 0) && (
                <>
                  <Text style={styles.helper}>{t('Or use the pieces of a saved outfit:')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pieceRow}>
                    {outfits.filter((outfit) => outfitPieces(outfit).length > 0).map((outfit) => (
                      <TouchableOpacity key={outfit.id} style={styles.outfit} onPress={() => setPieces(outfitPieces(outfit))}>
                        <View style={styles.outfitImage}><OutfitMosaic urls={outfitPieces(outfit)} compact /></View>
                        <Text style={styles.outfitName} numberOfLines={1}>{outfit.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              )}
            </>
          )}

          <Text style={styles.label}>{kind === 'when' ? t('WHEN IT WAS WORN') : t('WHO WORE IT')}</Text>
          <TextInput style={[styles.input, started && styles.inputOff]} editable={!started} value={answer} onChangeText={setAnswer} maxLength={60} placeholder={t('The right answer')} placeholderTextColor={Colors.mediumGray} />
          <Text style={styles.label}>{t('THREE WRONG ANSWERS')}</Text>
          {others.map((name, index) => (
            <TextInput
              key={index}
              style={[styles.input, started && styles.inputOff]}
              editable={!started}
              value={name}
              onChangeText={(text) => setOthers((previous) => previous.map((other, i) => (i === index ? text : other)))}
              maxLength={60}
              placeholder={t('Wrong answer {n}', { n: index + 1 })}
              placeholderTextColor={Colors.mediumGray}
            />
          ))}
          <Text style={styles.helper}>{t('ModTok mixes the four answers for you.')}</Text>

          <Text style={styles.label}>{t('CLUE')} <Text style={styles.optional}>{t('(OPTIONAL)')}</Text></Text>
          <TextInput style={styles.input} value={clue} onChangeText={setClue} maxLength={200} placeholder={t('For example: seen at a premiere in Paris')} placeholderTextColor={Colors.mediumGray} />

          <Text style={styles.heading}>{t('Shown the next day')}</Text>
          <Text style={styles.label}>{t('ABOUT THE LOOK')} <Text style={styles.optional}>{t('(OPTIONAL)')}</Text></Text>
          <TextInput style={[styles.input, styles.tall]} multiline value={revealText} onChangeText={setRevealText} maxLength={500} placeholder={t('Where and when they wore it')} placeholderTextColor={Colors.mediumGray} />
          <Text style={styles.label}>{t('LINK TO THE ORIGINAL PHOTO OR POST')} <Text style={styles.optional}>{t('(OPTIONAL)')}</Text></Text>
          <TextInput style={styles.input} value={revealLink} onChangeText={setRevealLink} maxLength={500} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://" placeholderTextColor={Colors.mediumGray} />
          <Text style={styles.label}>{t('PHOTO CREDIT')} <Text style={styles.optional}>{t('(OPTIONAL)')}</Text></Text>
          <TextInput style={styles.input} value={credit} onChangeText={setCredit} maxLength={300} placeholder={t('The photographer, painter or museum')} placeholderTextColor={Colors.mediumGray} />
          <Text style={styles.label}>{t('PHOTO OF THEM WEARING IT')} <Text style={styles.optional}>{t('(OPTIONAL)')}</Text></Text>
          {revealPhoto && (
            <View style={{ alignSelf: 'flex-start' }}>
              <Image source={{ uri: revealPhoto }} style={styles.revealPhoto} resizeMode="cover" />
              <TouchableOpacity style={styles.removePiece} onPress={() => setRevealPhoto(null)} hitSlop={8} accessibilityLabel={t('Remove photo')}>
                <Ionicons name="close" size={14} color={Colors.white} />
              </TouchableOpacity>
            </View>
          )}
          <TouchableOpacity style={styles.outlineButton} onPress={async () => { const [photo] = await pick(1); if (photo) setRevealPhoto(photo); }}>
            <Ionicons name="image-outline" size={18} color={Colors.primary} />
            <Text style={styles.outlineButtonText}>{revealPhoto ? t('Change photo') : t('Add a photo')}</Text>
          </TouchableOpacity>
          <Text style={styles.helper}>{t('Only a photo you bought a licence for or were given permission to use. Without one, use the link instead.')}</Text>

          <TouchableOpacity style={styles.checkRow} onPress={() => setRightsOk((value) => !value)} accessibilityRole="checkbox" accessibilityState={{ checked: rightsOk }}>
            <Ionicons name={rightsOk ? 'checkbox' : 'square-outline'} size={24} color={Colors.primary} />
            <Text style={styles.checkText}>{t('All these photos are mine, I have permission to use them in ModTok, or they are in the public domain. None are copied from the press, Google or Instagram.')}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.mainButton, saving && { opacity: 0.6 }]} onPress={() => { void save(); }} disabled={saving || isTaken(day)} accessibilityRole="button">
            {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.mainButtonText}>{t('Save')}</Text>}
          </TouchableOpacity>
          <View style={{ height: Spacing.xxxl }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.base, gap: Spacing.sm },
  heading: { marginTop: Spacing.xl, color: Colors.textPrimary, fontSize: Typography.fontSize.lg, fontWeight: '800' },
  label: { marginTop: Spacing.md, color: Colors.textSecondary, fontSize: Typography.fontSize.xs, fontWeight: '800', letterSpacing: 0.6 },
  optional: { fontWeight: '500', letterSpacing: 0 },
  helper: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.sm, borderRadius: BorderRadius.lg, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  rowThumb: { width: 60, height: 60, borderRadius: BorderRadius.md, overflow: 'hidden' },
  rowDay: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, fontWeight: '600' },
  rowName: { marginTop: 2, color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dayRow: { flexDirection: 'row', alignItems: 'center', borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  dayText: { flex: 1, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.base, fontWeight: '800' },
  pieceRow: { gap: Spacing.sm },
  piece: { width: 100, height: 120, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  revealPhoto: { width: 160, height: 210, borderRadius: BorderRadius.md, backgroundColor: Colors.white },
  removePiece: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(26,26,26,0.75)' },
  outfit: { width: 110, padding: 5, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  outfitImage: { width: 98, height: 110, overflow: 'hidden' },
  outfitName: { marginTop: 4, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.xs, fontWeight: '700' },
  kindRow: { flexDirection: 'row', gap: Spacing.sm },
  kind: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: BorderRadius.pill, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white },
  kindActive: { backgroundColor: Colors.black, borderColor: Colors.black },
  kindText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  kindTextActive: { color: Colors.white },
  input: { minHeight: 46, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: BorderRadius.md, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.white, color: Colors.textPrimary, fontSize: Typography.fontSize.base },
  inputOff: { opacity: 0.55 },
  tall: { minHeight: 84, textAlignVertical: 'top' },
  outlineButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, borderRadius: BorderRadius.pill, borderWidth: 1.5, borderColor: Colors.primaryLight, backgroundColor: Colors.white },
  outlineButtonText: { color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '800' },
  checkRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  checkText: { flex: 1, color: Colors.textPrimary, fontSize: Typography.fontSize.sm, fontWeight: '600', lineHeight: 19 },
  mainButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 50, borderRadius: BorderRadius.pill, backgroundColor: Colors.primary },
  mainButtonText: { color: Colors.white, fontSize: Typography.fontSize.md, fontWeight: '800' },
});
