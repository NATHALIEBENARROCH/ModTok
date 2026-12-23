import React from 'react';
import { KeyboardAvoidingView, KeyboardProvider } from 'react-native-keyboard-controller';

/**
 * Android 15 and later no longer shrink the app when the keyboard opens, so it would cover the
 * field being typed in. This shrinks every screen by the keyboard's height, in one place.
 */
export default function KeyboardRoot({ children }: { children: React.ReactNode }) {
  return (
    <KeyboardProvider>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {children}
      </KeyboardAvoidingView>
    </KeyboardProvider>
  );
}
