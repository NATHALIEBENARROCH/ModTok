import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

/** A ModTok button in the share bar's second row (for example "Post to my Feed"). */
export interface ShareBarAction {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
}

/** Apps that get the ModTok-branded picture instead of a text and link. */
export type PictureApp = 'instagram' | 'tiktok';

/**
 * What the TikTok-style share bar sends. The text and the modtokapp.com link go to
 * Instagram Direct, WhatsApp, Messages, Messenger, Copy link and the iPhone's More sheet.
 */
export interface ShareBarContent {
  /** Shown at the top of the bar, e.g. "Share “Brunch look”". */
  title?: string;
  /** The message, e.g. "My look “Brunch” on ModTok". The link is added after it. */
  message: string;
  /** A modtokapp.com link (opens the app if installed, or the website). */
  link?: string | null;
  /** Small picture shown on the left of the bar. */
  image?: string | null;
  /** Opens the ModTok-branded picture to post on Instagram or TikTok. */
  onSharePicture?: (app: PictureApp) => void;
  /** ModTok actions shown in a second row (Feed, Story...). */
  actions?: ShareBarAction[];
}

type Listener = (content: ShareBarContent | null) => void;
let listener: Listener | null = null;

/** Called once by <ShareBar /> so openShareBar can reach it from anywhere. */
export function registerShareBar(next: Listener | null) {
  listener = next;
}

/** Slides up the share bar. Falls back to nothing if the bar isn't mounted (signed out). */
export function openShareBar(content: ShareBarContent) {
  listener?.(content);
}

/** The full text that is sent: message, then the link on its own line. */
export function shareText(content: Pick<ShareBarContent, 'message' | 'link'>) {
  if (!content.link || content.message.includes(content.link)) return content.message;
  return `${content.message}\n${content.link}`;
}
