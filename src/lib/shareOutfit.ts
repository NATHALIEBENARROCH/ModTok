import { Alert, Share } from 'react-native';
import { profileLink } from './proClients';

/** "Share" for a saved outfit: post it to your Feed, or send it with the phone's share sheet. */
export function shareOutfitMenu(
  navigation: any,
  outfit: { id: string; name: string },
  picture: string | null | undefined,
  myUserId: string | null | undefined,
) {
  Alert.alert(`Share “${outfit.name}”`, undefined, [
    {
      text: 'Post to my Feed',
      onPress: () => navigation.navigate('NewPost', { kind: 'outfit', outfitId: outfit.id }),
    },
    {
      text: 'Post to my Story',
      onPress: () => navigation.navigate('Main', { screen: 'Share', params: { openStoryCreator: true, storyOutfitId: outfit.id } }),
    },
    {
      text: 'Send to a friend',
      onPress: () => {
        const link = myUserId ? `\n${profileLink(myUserId)}` : '';
        void Share.share({
          message: `My look “${outfit.name}” on ModTok${link}`,
          ...(picture ? { url: picture } : {}),
        });
      },
    },
    { text: 'Cancel', style: 'cancel' },
  ]);
}
