import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { supabase } from './supabase';

// Show alerts while the app is open too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

let currentToken: string | null = null;

function projectId() {
  return (
    Constants?.expoConfig?.extra?.eas?.projectId ??
    (Constants as any)?.easConfig?.projectId ??
    undefined
  );
}

async function saveToken() {
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  currentToken = data;
  const { error } = await supabase.rpc('register_push_token', {
    push_token: data,
    device_platform: Platform.OS === 'android' ? 'android' : 'ios',
  });
  // Before the 1.2 database setup is run this fails quietly; alerts just won't arrive yet.
  if (error) console.warn('Could not save push token:', error.message);
}

/** Has the person already said Allow? Then quietly (re)save this phone's address. */
export async function registerPushIfAllowed() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') await saveToken();
  } catch (error: any) {
    console.warn('Push setup skipped:', error?.message);
  }
}

/** Ask once (iOS shows its Allow / Don't Allow box only the first time). */
export async function askForPushIfNeeded() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') {
      await saveToken();
      return;
    }
    if (!current.canAskAgain) return;
    const asked = await Notifications.requestPermissionsAsync();
    if (asked.status === 'granted') await saveToken();
  } catch (error: any) {
    console.warn('Push setup skipped:', error?.message);
  }
}

/** Stop alerts on this phone (call before signing out). */
export async function unregisterPush() {
  try {
    if (!currentToken) return;
    await supabase.rpc('unregister_push_token', { push_token: currentToken });
    currentToken = null;
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // Signing out should never fail because of this.
  }
}

export async function clearBadge() {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // ignore
  }
}
