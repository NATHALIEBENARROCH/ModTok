import React, { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, type AlertButton } from 'react-native';
import { BorderRadius, Colors, Spacing, Typography } from '../theme';

type Choice = { title: string; message?: string; buttons: AlertButton[] };

/**
 * Android's own alerts show at most three buttons and silently drop the rest, which removed
 * "Cancel" and some report reasons. Alerts with three or more buttons open as this list instead;
 * shorter ones stay the phone's own. Mounted once, in App.tsx.
 */
export default function AlertHost() {
  const [queue, setQueue] = useState<Choice[]>([]);
  const current = queue[0];

  useEffect(() => {
    const phoneAlert = Alert.alert;
    Alert.alert = (title, message, buttons, options) => {
      if (!buttons || buttons.length < 3) {
        phoneAlert(title, message, buttons, options);
        return;
      }
      setQueue((waiting) => [...waiting, { title, message, buttons }]);
    };
    return () => {
      Alert.alert = phoneAlert;
    };
  }, []);

  if (!current) return null;

  const choose = (button?: AlertButton) => {
    setQueue((waiting) => waiting.slice(1));
    // Let this list close before the next alert or screen opens.
    if (button?.onPress) setTimeout(() => button.onPress?.(), 50);
  };
  const cancel = current.buttons.find((button) => button.style === 'cancel');
  const choices = current.buttons.filter((button) => button !== cancel);
  const dismiss = () => {
    if (cancel) choose(cancel);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        <View style={styles.card}>
          <Text style={styles.title}>{current.title}</Text>
          {!!current.message && <Text style={styles.message}>{current.message}</Text>}
          <ScrollView style={styles.list} bounces={false}>
            {[...choices, ...(cancel ? [cancel] : [])].map((button, index) => (
              <TouchableOpacity key={index} style={styles.button} onPress={() => choose(button)} accessibilityRole="button">
                <Text
                  style={[
                    styles.buttonText,
                    button.style === 'destructive' && styles.destructive,
                    button.style === 'cancel' && styles.cancel,
                  ]}
                >
                  {button.text}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, backgroundColor: 'rgba(0,0,0,0.45)' },
  card: { width: '100%', maxWidth: 360, maxHeight: '80%', paddingTop: Spacing.lg, borderRadius: BorderRadius.lg, backgroundColor: Colors.white, overflow: 'hidden' },
  title: { paddingHorizontal: Spacing.lg, textAlign: 'center', color: Colors.textPrimary, fontSize: Typography.fontSize.md, fontWeight: '700' },
  message: { marginTop: Spacing.sm, paddingHorizontal: Spacing.lg, textAlign: 'center', color: Colors.textSecondary, fontSize: Typography.fontSize.sm },
  list: { flexGrow: 0, marginTop: Spacing.base },
  button: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.base, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.cardBorder },
  buttonText: { textAlign: 'center', color: Colors.primaryDark, fontSize: Typography.fontSize.base, fontWeight: '600' },
  destructive: { color: '#D93025' },
  cancel: { color: Colors.textSecondary },
});
