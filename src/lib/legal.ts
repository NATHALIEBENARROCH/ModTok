import * as Linking from 'expo-linking';

// ModTok's legal pages live on the website, so they can be updated without a new app build.
export const TERMS_URL = 'https://modtokapp.com/terms.html';
export const PRIVACY_URL = 'https://modtokapp.com/privacy.html';
export const SUPPORT_URL = 'https://modtokapp.com/support.html';
export const WEBSITE_URL = 'https://modtokapp.com';

// The date of the Terms a person agrees to at sign-up. Change it when the Terms change.
export const TERMS_VERSION = '2026-12-17';

/** Saved on the account (Supabase user metadata) when someone ticks "I agree". */
export function termsAcceptance() {
  return { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() };
}

export function openLink(url: string) {
  void Linking.openURL(url).catch(() => {});
}
