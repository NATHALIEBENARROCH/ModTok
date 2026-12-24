import { profileLink } from './proClients';
import { t } from '../i18n';
import { markLook } from '../components/OutfitMosaic';
import { openShareBar } from './shareBar';

/**
 * "Share" for a saved outfit: the TikTok-style share bar (Instagram Direct, WhatsApp,
 * Messages, Messenger, Copy link, More), plus Post to my Feed / Story on ModTok.
 */
export function shareOutfitMenu(
  navigation: any,
  outfit: { id: string; name: string; look_image_url?: string | null },
  picture: string | null | undefined,
  myUserId: string | null | undefined,
  /** Photos of the pieces, for the Instagram picture. */
  pieces: string[] = [],
) {
  const look = outfit.look_image_url;
  const storyUrls = look ? [markLook(look), ...pieces] : pieces.length ? pieces : picture ? [picture] : [];
  openShareBar({
    title: t('Share “{name}”', { name: outfit.name }),
    message: t('My look “{name}” on ModTok', { name: outfit.name }),
    link: myUserId ? profileLink(myUserId) : null,
    image: picture ?? pieces[0] ?? null,
    onSharePicture: storyUrls.length
      ? (app) => navigation.navigate('InstagramShare', { app, urls: storyUrls, title: outfit.name })
      : undefined,
    actions: [
      {
        label: t('Post to my Feed'),
        icon: 'people-outline',
        onPress: () => navigation.navigate('NewPost', { kind: 'outfit', outfitId: outfit.id }),
      },
      {
        label: t('Post to my Story'),
        icon: 'add-circle-outline',
        onPress: () => navigation.navigate('Main', { screen: 'Share', params: { openStoryCreator: true, storyOutfitId: outfit.id } }),
      },
    ],
  });
}
