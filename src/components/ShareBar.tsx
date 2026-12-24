import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Spacing, Typography } from '../theme';
import { registerShareBar, shareText, type PictureApp, type ShareBarContent } from '../lib/shareBar';
import { t } from '../i18n';

const enc = encodeURIComponent;

/**
 * TikTok-style "Share to" bar: slides up from the bottom with a small picture and big
 * buttons that send the post or outfit straight to Instagram Direct, WhatsApp, Messages,
 * Messenger, Copy link or More. Mounted once (in App.tsx); opened with openShareBar().
 */
export default function ShareBar() {
  const [content, setContent] = useState<ShareBarContent | null>(null);
  const [copied, setCopied] = useState(false);
  const insets = useSafeAreaInsets();
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    registerShareBar((next) => {
      setCopied(false);
      setContent(next);
    });
    return () => {
      registerShareBar(null);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    };
  }, []);

  const close = () => setContent(null);
  if (!content) return null;

  const text = shareText(content);

  /** The iPhone's own share sheet (every other app). */
  const more = () => {
    close();
    // Small delay so the bar is gone before the iPhone sheet slides up.
    setTimeout(() => {
      // Android's share sheet ignores `url`, so there the link goes inside the text.
      void Share.share(Platform.OS === 'ios' && content.link && !content.message.includes(content.link) ? { message: content.message, url: content.link } : { message: text });
    }, 350);
  };

  /** Opens an app with the text ready to send; if it isn't installed, uses the share sheet. */
  const openApp = (url: string) => {
    close();
    Linking.openURL(url).catch(() => setTimeout(more, 0));
  };

  /** Opens the ModTok-branded picture, ready for Instagram or TikTok. */
  const openPicture = (app: PictureApp) => {
    const open = content.onSharePicture;
    close();
    setTimeout(() => open?.(app), 300);
  };

  const copyLink = async () => {
    await Clipboard.setStringAsync(content.link || text);
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1800);
  };

  const apps: { key: string; label: string; icon: React.ReactNode; onPress: () => void; colors?: string[]; color?: string }[] = [
    {
      key: 'instagram',
      label: t('Instagram Direct'),
      colors: ['#FEDA75', '#FA7E1E', '#D62976', '#962FBF', '#4F5BD5'],
      icon: <Ionicons name="paper-plane" size={26} color={Colors.white} />,
      onPress: () => openApp(`instagram://sharesheet?text=${enc(text)}`),
    },
    ...(content.onSharePicture
      ? [{
          key: 'story',
          label: t('Instagram Story'),
          colors: ['#FEDA75', '#FA7E1E', '#D62976', '#962FBF', '#4F5BD5'],
          icon: <Ionicons name="logo-instagram" size={28} color={Colors.white} />,
          onPress: () => openPicture('instagram'),
        }, {
          key: 'tiktok',
          label: 'TikTok',
          color: '#000000',
          icon: <Ionicons name="logo-tiktok" size={28} color={Colors.white} />,
          onPress: () => openPicture('tiktok'),
        }]
      : []),
    {
      key: 'whatsapp',
      label: 'WhatsApp',
      color: '#25D366',
      icon: <Ionicons name="logo-whatsapp" size={30} color={Colors.white} />,
      onPress: () => openApp(`whatsapp://send?text=${enc(text)}`),
    },
    {
      key: 'messages',
      label: t('Messages'),
      color: '#34C759',
      icon: <Ionicons name="chatbubble" size={26} color={Colors.white} />,
      onPress: () => openApp(`sms:${Platform.OS === 'ios' ? '&' : '?'}body=${enc(text)}`),
    },
    {
      key: 'messenger',
      label: 'Messenger',
      colors: ['#00B2FF', '#006AFF', '#A033FF', '#FF5280'],
      icon: <MaterialCommunityIcons name="facebook-messenger" size={30} color={Colors.white} />,
      onPress: () =>
        content.link
          ? openApp(`fb-messenger://share?link=${enc(content.link)}`)
          : more(),
    },
    {
      key: 'copy',
      label: copied ? t('Copied!') : t('Copy link'),
      color: copied ? Colors.green : Colors.darkGray,
      icon: <Ionicons name={copied ? 'checkmark' : 'link'} size={28} color={Colors.white} />,
      onPress: () => void copyLink(),
    },
    {
      key: 'more',
      label: t('More'),
      color: Colors.lightGray,
      icon: <Ionicons name="ellipsis-horizontal" size={28} color={Colors.textPrimary} />,
      onPress: more,
    },
  ];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel={t('Close')} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, Spacing.base) }]}>
        <View style={styles.header}>
          <View style={styles.headerSide} />
          <Text style={styles.title} numberOfLines={1}>{content.title || t('Share to')}</Text>
          <TouchableOpacity style={styles.headerSide} onPress={close} accessibilityLabel={t('Close')} hitSlop={10}>
            <Ionicons name="close" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
        </View>

        <View style={styles.row}>
          <View style={styles.thumb}>
            {content.image ? (
              <Image source={{ uri: content.image.replace(/#look$/, '') }} style={styles.thumbImage} resizeMode="cover" />
            ) : (
              <Image source={require('../../assets/logo.png')} style={styles.thumbLogo} resizeMode="contain" />
            )}
            <View style={styles.thumbBadge}>
              <Text style={styles.thumbBadgeText}>ModTok</Text>
            </View>
          </View>
          <View style={styles.divider} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.apps}>
            {apps.map((app) => (
              <TouchableOpacity key={app.key} style={styles.app} onPress={app.onPress} accessibilityRole="button" accessibilityLabel={app.label}>
                {app.colors ? (
                  <LinearGradient colors={app.colors as [string, string, ...string[]]} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={styles.circle}>
                    {app.icon}
                  </LinearGradient>
                ) : (
                  <View style={[styles.circle, { backgroundColor: app.color }]}>{app.icon}</View>
                )}
                <Text style={styles.appLabel} numberOfLines={2}>{app.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {!!content.actions?.length && (
          <>
            <Text style={styles.sectionLabel}>{t('On ModTok')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
              {content.actions.map((action) => (
                <TouchableOpacity
                  key={action.label}
                  style={styles.app}
                  onPress={() => {
                    close();
                    setTimeout(action.onPress, 300);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                >
                  <View style={[styles.circle, styles.actionCircle]}>
                    <Ionicons name={action.icon} size={26} color={Colors.primary} />
                  </View>
                  <Text style={styles.appLabel} numberOfLines={2}>{action.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        )}
      </View>
    </Modal>
  );
}

const CIRCLE = 58;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  sheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: Spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    marginBottom: Spacing.md,
  },
  headerSide: {
    width: 32,
    alignItems: 'flex-end',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: Typography.fontSize.md,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.base,
  },
  thumb: {
    width: 64,
    height: 96,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: Colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  thumbLogo: {
    width: 52,
    height: 30,
  },
  thumbBadge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(232,115,106,0.92)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  thumbBadgeText: {
    color: Colors.white,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 80,
    backgroundColor: Colors.cardBorder,
    marginLeft: Spacing.md,
  },
  apps: {
    paddingHorizontal: Spacing.sm,
  },
  app: {
    width: 76,
    alignItems: 'center',
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCircle: {
    backgroundColor: Colors.cream,
  },
  appLabel: {
    marginTop: 6,
    fontSize: Typography.fontSize.xs + 1,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  sectionLabel: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.base,
    fontSize: Typography.fontSize.sm,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  actions: {
    paddingHorizontal: Spacing.sm,
  },
});
