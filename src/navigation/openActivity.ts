import { FeedPost } from '../context/SocialContext';

type Opener = { getPost: (postId: string) => Promise<FeedPost | null> };

/** Opens the right screen for an alert (from the Activity list or a tapped phone notification). */
export async function openActivity(navigation: any, social: Opener, data: Record<string, any>): Promise<boolean> {
  const type = data?.type;
  const screen = data?.screen;
  if (screen === 'LiveShow' && data?.showId) {
    navigation.navigate('LiveShow', { showId: String(data.showId) });
    return true;
  }
  if (screen === 'LiveShows' || type === 'live') {
    navigation.navigate('LiveShows');
    return true;
  }
  if (screen === 'Purchases' || type === 'closet') {
    navigation.navigate('Purchases');
    return true;
  }
  if (screen === 'Orders' || ['sale', 'shipped', 'delivered'].includes(type)) {
    navigation.navigate('Orders');
    return true;
  }
  if ((screen === 'PostDetail' || screen === 'Comments' || type === 'like' || type === 'comment') && data?.postId) {
    const post = await social.getPost(String(data.postId));
    if (!post) return false;
    navigation.navigate(type === 'comment' || screen === 'Comments' ? 'Comments' : 'PostDetail', { post });
    return true;
  }
  if (data?.userId) {
    navigation.navigate('UserProfile', { userId: String(data.userId) });
    return true;
  }
  navigation.navigate('Activity');
  return true;
}
