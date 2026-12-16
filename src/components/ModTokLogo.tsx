import React from "react";
import { View, Image, Text, StyleSheet } from "react-native";
import { t } from '../i18n';

interface ModTokLogoProps {
  size?: "small" | "medium" | "large";
  showTagline?: boolean;
}

export default function ModTokLogo({
  size = "medium",
  showTagline = false,
}: ModTokLogoProps) {
  const logoWidth = size === "small" ? 140 : size === "medium" ? 200 : 280;
  const logoHeight = logoWidth * 0.55;
  const taglineSize = size === "small" ? 13 : size === "medium" ? 16 : 19;

  return (
    <View style={styles.container}>
      <Image
        source={require("../../assets/logo.png")}
        style={{ width: logoWidth, height: logoHeight }}
        resizeMode="contain"
      />
      {showTagline && (
        <Text style={[styles.tagline, { fontSize: taglineSize }]}>
          {t('Sort · Style · Save · Share · Sell')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  tagline: {
    color: "#555555",
    fontWeight: "500",
    marginTop: 6,
    letterSpacing: 0.5,
  },
});
