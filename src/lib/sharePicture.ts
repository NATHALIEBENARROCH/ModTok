import { Share } from 'react-native';

/** Opens the phone's share sheet with a picture saved on the phone (file:// link). */
export async function sharePicture(fileUrl: string) {
  await Share.share({ url: fileUrl });
}
