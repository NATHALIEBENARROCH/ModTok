import { Alert, Share } from 'react-native';
import { profileLink } from './proClients';
import { t } from '../i18n';
import { markLook } from '../components/OutfitMosaic';

/** "Share" for a saved outfit: post it to your Feed, or send it with the phone's share sheet. */
export function shareOutfitMenu(
  navigation: any,
  outfit: { id: string; name: string; look_image_url?: string | null },
  picture: string | null | undefined,
  myUserId: string | null | undefined,
  /** Photos of the pieces, for the Instagram picture. */
  pieces: string[] = [],
) {
  Alert.alert(t('Share “{name}”', { name: outfit.name }), undefined, [
    {
      text: t('Post to my Feed'),
      onPress: () => navigation.navigate('NewPost', { kind: 'outfit', outfitId: outfit.id }),
    },
    {
      text: t('Post to my Story'),
      onPress: () => navigation.navigate('Main', { screen: 'Share', params: { openStoryCreator: true, storyOutfitId: outfit.id } }),
    },
    {
      text: t('Share to Instagram'),
      onPress: () => {
        const look = (outfit as { look_image_url?: string | null }).look_image_url;
        const urls = look ? [markLook(look), ...pieces] : pieces.length ? pieces : picture ? [picture] : [];
        navigation.navigate('InstagramShare', { urls, title: outfit.name });
      },
    },
    {
      text: t('Send to a friend'),
      onPress: () => {
        const link = myUserId ? `\n${profileLink(myUserId)}` : '';
        void Share.share({
          message: t('My look “{name}” on ModTok', { name: outfit.name }) + link,
          ...(picture ? { url: picture } : {}),
        });
      },
    },
    { text: t('Cancel'), style: 'cancel' },
  ]);
}
