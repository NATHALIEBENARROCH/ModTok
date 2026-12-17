import React from 'react';
import { Image, StyleProp, View, ViewStyle } from 'react-native';

/** A round swatch: the print's own photo when there is one, otherwise the plain color. */
export default function PrintSwatch({
  patternUrl,
  hex,
  size = 36,
  style,
  children,
}: {
  patternUrl?: string | null;
  hex: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: hex },
        style,
      ]}
    >
      {!!patternUrl && (
        <Image
          source={{ uri: patternUrl }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          resizeMode="cover"
        />
      )}
      {children}
    </View>
  );
}
