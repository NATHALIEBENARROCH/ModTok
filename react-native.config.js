// Used only by the Android app (see src/components/KeyboardRoot.android.tsx), so the iPhone app
// is built without it.
module.exports = {
  dependencies: {
    'react-native-keyboard-controller': { platforms: { ios: null } },
  },
};
