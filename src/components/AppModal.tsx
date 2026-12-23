import React from 'react';
import { Modal, type ModalProps } from 'react-native';

export interface AppModalProps extends ModalProps {
  /** Android only: full-screen page whose own content doesn't leave room for the status bar. */
  padTop?: boolean;
  /** Android only: white sheet at the bottom of the screen, kept above the phone's navigation bar. */
  sheet?: boolean;
}

/**
 * React Native's Modal. On iPhone and web it is exactly that; AppModal.android.tsx also keeps
 * the keyboard and the phone's system bars from covering what is inside.
 */
export default function AppModal({ padTop: _padTop, sheet: _sheet, ...props }: AppModalProps) {
  return <Modal {...props} />;
}
