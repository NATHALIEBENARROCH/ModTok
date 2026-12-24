import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Room to leave for Android's navigation bar (the back/home/recents buttons) under a bar that is
 * fixed to the bottom of the screen: SafeAreaView doesn't move absolutely positioned views.
 * 0 on iPhone, where these bars already have their own spacing.
 */
export function useNavigationBarInset(): number {
  const { bottom } = useSafeAreaInsets();
  return Platform.OS === 'android' ? bottom : 0;
}
