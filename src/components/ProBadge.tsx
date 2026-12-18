import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, BorderRadius } from '../theme';
import { AccountType } from '../context/SocialContext';
import { t } from '../i18n';

/** Small "Stylist" / "Influencer" / "Brand" badge next to a pro's name. Nothing for members. */
export default function ProBadge({ type, size = 'small', align = 'center' }: { type?: AccountType | null; size?: 'small' | 'large'; align?: 'center' | 'flex-start' }) {
  if (type !== 'stylist' && type !== 'influencer' && type !== 'brand') return null;
  const large = size === 'large';
  return (
    <View style={[styles.badge, large && styles.badgeLarge, { alignSelf: align }]}>
      <Ionicons name="checkmark-circle" size={large ? 14 : 11} color={Colors.white} />
      <Text style={[styles.text, large && styles.textLarge]}>
        {type === 'stylist' ? t('Stylist') : type === 'brand' ? t('Brand') : t('Influencer')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'center',
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  badgeLarge: { paddingHorizontal: 10, paddingVertical: 4 },
  text: { color: Colors.white, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
  textLarge: { fontSize: 12 },
});
