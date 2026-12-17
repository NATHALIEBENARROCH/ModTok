// The web preview of ModTok has no live video; bidding and chat still work there.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '../i18n';

export function prepareLiveVideo() {
  return;
}

export default function LiveVideo(_props: { url: string; token: string; isHost: boolean; onError?: (error: Error) => void }) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>{t('Live video plays in the ModTok app.')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#111' },
  text: { color: '#fff', opacity: 0.8 },
});
