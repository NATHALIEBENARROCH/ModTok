import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { AccountType, useSocial } from './SocialContext';
import { t } from '../i18n';

// ModTok has portals in one app:
//  - "me": your own closet, outfits, feed and shop (everyone has this).
//  - "pro": the Stylist studio (clients), the Influencer studio (shop-my-looks page)
//    or the Brand studio (collection, sizes and stock, shop).
// Pros can switch between the two at any time; members only see "me".
export type Portal = 'me' | 'pro';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, { title: string; subtitle: string; icon: string }> = {
  member: {
    title: t('For myself'),
    subtitle: t('Organize my closet, style my outfits, buy and sell.'),
    icon: 'person-outline',
  },
  stylist: {
    title: t('I\'m a stylist'),
    subtitle: t('Set up and style my clients’ closets, and get paid for it.'),
    icon: 'cut-outline',
  },
  influencer: {
    title: t('I\'m an influencer'),
    subtitle: t('Share my looks and let followers shop them.'),
    icon: 'star-outline',
  },
  brand: {
    title: t('I\'m a brand'),
    subtitle: t('Upload my collection, sell new pieces in every size, and let shoppers try them on.'),
    icon: 'storefront-outline',
  },
};

export function studioName(type: AccountType) {
  if (type === 'stylist') return t('Stylist studio');
  if (type === 'influencer') return t('Influencer studio');
  if (type === 'brand') return t('Brand studio');
  return t('My closet');
}

interface PortalContextType {
  accountType: AccountType;
  isPro: boolean;
  portal: Portal;
  setPortal: (portal: Portal) => void;
  setAccountType: (type: AccountType) => Promise<void>;
}

const PortalContext = createContext<PortalContextType>({
  accountType: 'member',
  isPro: false,
  portal: 'me',
  setPortal: () => {},
  setAccountType: async () => {},
});

const portalKey = (userId: string) => `modtok.portal.${userId}`;

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const { myProfile, myUserId, updateMyProfile } = useSocial();
  const accountType: AccountType = myProfile?.account_type ?? 'member';
  const isPro = accountType !== 'member';
  const [portal, setPortalState] = useState<Portal>('me');

  // Remember which portal a pro was last in.
  useEffect(() => {
    if (!myUserId) return;
    AsyncStorage.getItem(portalKey(myUserId)).then((saved) => {
      if (saved === 'pro' || saved === 'me') setPortalState(saved);
    });
  }, [myUserId]);

  const setPortal = useCallback((next: Portal) => {
    setPortalState(next);
    if (myUserId) void AsyncStorage.setItem(portalKey(myUserId), next);
  }, [myUserId]);

  // The choice made on the sign-up screen travels with the new account. Copy it to the
  // profile once (in case the database setup ran before it), then clear it so it never
  // overrides a later change in Settings.
  useEffect(() => {
    if (!myProfile) return;
    supabase.auth.getUser().then(async ({ data }) => {
      const chosen = data.user?.user_metadata?.account_type;
      if (chosen !== 'stylist' && chosen !== 'influencer' && chosen !== 'brand') return;
      try {
        if (myProfile.account_type === 'member') {
          await updateMyProfile({ account_type: chosen });
          setPortal('pro');
        }
        await supabase.auth.updateUser({ data: { account_type: null } });
      } catch {
        // The 1.2 database setup isn't run yet; try again next launch.
      }
    });
  }, [myProfile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setAccountType = useCallback(async (type: AccountType) => {
    await updateMyProfile({ account_type: type });
    setPortal(type === 'member' ? 'me' : 'pro');
  }, [setPortal, updateMyProfile]);

  const value = useMemo(() => ({
    accountType,
    isPro,
    portal: isPro ? portal : 'me' as Portal,
    setPortal,
    setAccountType,
  }), [accountType, isPro, portal, setAccountType, setPortal]);

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal() {
  return useContext(PortalContext);
}
