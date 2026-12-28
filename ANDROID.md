# ModTok on Android

Written Dec 23, 2026. Same app and same code as the iPhone app, with these Android differences:

| What | On Android |
| --- | --- |
| App id | `com.modtok.app` (can never change once it is on Google Play) |
| Paying | Card, on Stripe's payment sheet. No Apple Pay button. Google Pay isn't turned on: it needs Google's approval first |
| Keyboard | `KeyboardRoot.android.tsx` shrinks the app above the keyboard; `AppModal.android.tsx` does it for pop-ups. Use `AppModal`, not `Modal`, for any pop-up with a text field |
| Alerts with 3+ buttons | Android drops the 4th button, so `AlertHost.android.tsx` shows them as a list |
| Sharing a picture | `sharePicture.android.ts` (expo-sharing) |
| Notifications | Need Firebase (below). Until then the app works but alerts don't arrive |
| modtokapp.com links | Open the app: `assetlinks.json` is on the website. Keep www out of `app.json`: it redirects, and one failing address stops every link on Android 11 and older |

`expo-sharing` and `react-native-keyboard-controller` are left out of the iPhone app on purpose
(`package.json` > `expo.autolinking`, and `react-native.config.js`).

## Build and send to Google Play

```
cd ~/Developer/modtok && git pull && npm install
EAS_NO_VCS=1 npx eas-cli build -p android --profile production
EAS_NO_VCS=1 npx eas-cli submit -p android --latest
```

For an app file (APK) to install directly on an Android phone, use `--profile preview` in the build line.

## Still to do

1. Google Play Console organization account for Modtok Technologies Inc.
2. Firebase project: add `google-services.json` to the repository, set `expo.android.googleServicesFile`
   in `app.json`, and upload the FCM V1 key to Expo. Then make a new build.
3. Done Dec 28: the codes from Play Console > Deep links are in
   `https://modtokapp.com/.well-known/assetlinks.json`.
4. Test on a real Android phone: keyboard on every form, camera, card payment, sharing, and a Live show.
