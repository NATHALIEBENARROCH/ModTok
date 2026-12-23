import React from 'react';
import { Modal, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme';
import type { AppModalProps } from './AppModal';

/**
 * Android draws apps behind the status bar, the navigation bar and the keyboard, and a Modal is
 * its own window, so <KeyboardRoot> can't help it. This leaves the room each one needs.
 */
export default function AppModal({ padTop, sheet, children, ...props }: AppModalProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal {...props}>
      <KeyboardAvoidingView
        behavior="padding"
        style={[{ flex: 1 }, padTop && { paddingTop: insets.top, backgroundColor: Colors.background }]}
      >
        {children}
        {sheet && <View style={{ height: insets.bottom, backgroundColor: Colors.white }} />}
      </KeyboardAvoidingView>
    </Modal>
  );
}
