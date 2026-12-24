const { AndroidConfig, withAndroidColors, withAndroidColorsNight } = require('expo/config-plugins');

// Android's crop screen (after taking a photo) draws black buttons on a dark bar in light mode,
// which are almost invisible. These replace expo-image-picker's own colors. No effect on iPhone.
const CROP_COLORS = {
  expoCropToolbarColor: '#1A1A1A',
  expoCropToolbarIconColor: '#FFFFFF',
  expoCropToolbarActionTextColor: '#FFFFFF',
  expoCropBackButtonIconColor: '#FFFFFF',
  expoCropBackgroundColor: '#000000',
};

const setCropColors = (config) => {
  for (const [name, value] of Object.entries(CROP_COLORS)) {
    config.modResults = AndroidConfig.Colors.assignColorValue(config.modResults, { name, value });
  }
  return config;
};

module.exports = (config) => withAndroidColorsNight(withAndroidColors(config, setCropColors), setCropColors);
