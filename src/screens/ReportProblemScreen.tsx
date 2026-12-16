import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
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
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Colors, Spacing, BorderRadius, Typography } from '../theme';
import { supabase } from '../lib/supabase';
import { uploadImageToSupabase } from '../lib/uploadImage';
import { t } from '../i18n';

const SUPPORT_EMAIL = 'info@modtokapp.com';
const MAX_LENGTH = 4000;

/** Settings > Report a problem: people describe what went wrong and can add a screenshot. */
export default function ReportProblemScreen({ navigation }: { navigation: any }) {
  const [message, setMessage] = useState('');
  const [screenshotUri, setScreenshotUri] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const chooseScreenshot = async () => {
    if (Platform.OS !== 'web') {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(t('Permission needed'), t('Photo access is needed to add a screenshot. You can still send your report without one.'));
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.8,
    });
    if (!result.canceled && result.assets.length > 0) setScreenshotUri(result.assets[0].uri);
  };

  const emailInstead = (text: string) => {
    const subject = encodeURIComponent(t('ModTok problem report'));
    const body = encodeURIComponent(text);
    void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`).catch(() => {
      Alert.alert(t('Email us'), t('Please write to {SUPPORT_EMAIL}', { SUPPORT_EMAIL: SUPPORT_EMAIL }));
    });
  };

  const send = async () => {
    const text = message.trim();
    if (!text) {
      Alert.alert(t('Tell us what happened'), t('Please write a few words about the problem.'));
      return;
    }
    setSending(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error(t('not signed in'));

      let screenshotUrl: string | null = null;
      if (screenshotUri) {
        screenshotUrl = await uploadImageToSupabase(screenshotUri, 'problem-report');
        if (!screenshotUrl) {
          setSending(false);
          Alert.alert(
            t('Screenshot not uploaded'),
            t('The screenshot could not be uploaded. Send your report without it?'),
            [
              { text: t('Cancel'), style: 'cancel' },
              { text: t('Send without it'), onPress: () => { setScreenshotUri(null); void sendReport(user.id, text, null); } },
            ],
          );
          return;
        }
      }
      await sendReport(user.id, text, screenshotUrl);
    } catch {
      setSending(false);
      failed(text);
    }
  };

  const sendReport = async (userId: string, text: string, screenshotUrl: string | null) => {
    setSending(true);
    try {
      const { error } = await supabase.from('problem_reports').insert({
        user_id: userId,
        message: text.slice(0, MAX_LENGTH),
        screenshot_url: screenshotUrl,
        app_version: Constants?.expoConfig?.version ?? null,
        device: [Device.modelName, `${Platform.OS} ${Platform.Version}`].filter(Boolean).join(' · '),
      });
      if (error) throw error;
      setMessage('');
      setScreenshotUri(null);
      Alert.alert(t('Thank you!'), t('Your report was sent to the ModTok team. We read every one.'), [
        { text: t('OK'), onPress: () => navigation.goBack() },
      ]);
    } catch {
      failed(text);
    } finally {
      setSending(false);
    }
  };

  const failed = (text: string) => {
    Alert.alert(t('Report not sent'), t('Something went wrong. You can email it to {SUPPORT_EMAIL} instead.', { SUPPORT_EMAIL: SUPPORT_EMAIL }), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Email instead'), onPress: () => emailInstead(text) },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('Report a problem')}</Text>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            {t('Something not working? Tell us what happened and what you were trying to do. A screenshot helps a lot.')}
          </Text>

          <TextInput
            style={styles.input}
            placeholder={t('What went wrong?')}
            placeholderTextColor={Colors.mediumGray}
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={MAX_LENGTH}
            textAlignVertical="top"
            editable={!sending}
          />

          {screenshotUri ? (
            <View style={styles.previewWrap}>
              <Image source={{ uri: screenshotUri }} style={styles.preview} resizeMode="cover" />
              <TouchableOpacity style={styles.removeBtn} onPress={() => setScreenshotUri(null)} disabled={sending}>
                <Ionicons name="close" size={18} color={Colors.white} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.addBtn} onPress={chooseScreenshot} disabled={sending} activeOpacity={0.8}>
              <Ionicons name="image-outline" size={20} color={Colors.primary} />
              <Text style={styles.addText}>{t('Add a screenshot (optional)')}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.sendBtn, (!message.trim() || sending) && styles.sendBtnDisabled]}
            onPress={send}
            disabled={!message.trim() || sending}
            activeOpacity={0.85}
          >
            {sending ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.sendText}>{t('Send report')}</Text>}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => emailInstead(message.trim())} style={styles.emailLink}>
            <Text style={styles.emailText}>{t('Or email us at {email}', { email: SUPPORT_EMAIL })}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
    backgroundColor: Colors.white,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: Typography.fontSize.md, fontWeight: '700', color: Colors.textPrimary },
  content: { padding: Spacing.base, paddingBottom: 60 },
  intro: { fontSize: Typography.fontSize.base, color: Colors.textSecondary, marginBottom: Spacing.base, lineHeight: 21 },
  input: {
    minHeight: 160,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.base,
    paddingVertical: Spacing.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
    borderRadius: BorderRadius.lg,
    backgroundColor: Colors.white,
  },
  addText: { fontSize: Typography.fontSize.base, color: Colors.primary, fontWeight: '600' },
  previewWrap: { marginTop: Spacing.base, alignSelf: 'flex-start' },
  preview: { width: 120, height: 220, borderRadius: BorderRadius.md, backgroundColor: Colors.lightGray },
  removeBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    marginTop: Spacing.lg,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.lg,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  sendBtnDisabled: { opacity: 0.5 },
  sendText: { color: Colors.white, fontSize: Typography.fontSize.base, fontWeight: '700' },
  emailLink: { marginTop: Spacing.base, alignItems: 'center' },
  emailText: { color: Colors.textSecondary, fontSize: Typography.fontSize.sm, textDecorationLine: 'underline' },
});
