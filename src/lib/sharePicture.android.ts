import * as Sharing from 'expo-sharing';

/** Android's Share can only send text, so pictures go through expo-sharing. */
export async function sharePicture(fileUrl: string) {
  await Sharing.shareAsync(fileUrl, { mimeType: 'image/jpeg' });
}
