import React from 'react';

/** Only Android needs this (see KeyboardRoot.android.tsx). iPhone screens handle their own keyboard. */
export default function KeyboardRoot({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
