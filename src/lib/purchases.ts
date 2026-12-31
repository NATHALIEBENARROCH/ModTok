// Purchases to closet: the person's private ModTok email address. Order emails sent to it become
// closet pieces. See supabase/functions/closet-email.
import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { t } from '../i18n';

export type PurchaseEmail = {
  id: number;
  status: 'reading' | 'added' | 'duplicate' | 'no_clothes' | 'limit' | 'failed';
  shop: string | null;
  items_added: number;
  created_at: string;
};

export type PurchaseInbox = {
  /** False until the email service is switched on; the feature stays hidden. */
  enabled: boolean;
  address: string;
  active: boolean;
  /** Set while Gmail waits for this address to be confirmed. */
  gmail: { code: string | null; link: string | null } | null;
  emails: PurchaseEmail[];
};

type Action = 'status' | 'pause' | 'resume' | 'new_address' | 'gmail_done';

export async function purchaseInbox(action: Action = 'status'): Promise<PurchaseInbox> {
  const { data, error } = await supabase.functions.invoke('closet-email', { body: { action } });
  if (error) throw await functionError(error, t('Something went wrong. Please try again.'));
  return data as PurchaseInbox;
}

let knownAvailable = false;

/** Whether to show the feature at all. Quietly false while it isn't switched on, or for guests. */
export function usePurchasesAvailable(isGuest: boolean): boolean {
  const [available, setAvailable] = useState(knownAvailable);
  useFocusEffect(useCallback(() => {
    if (isGuest || knownAvailable) return;
    let active = true;
    purchaseInbox()
      .then((inbox) => {
        knownAvailable = !!inbox?.enabled;
        if (active) setAvailable(knownAvailable);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isGuest]));
  return available && !isGuest;
}
