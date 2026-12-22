import { supabase } from './supabase';
import { t } from '../i18n';

// What a stylist does inside a client's closet (allowed by supabase/v1_3_pro_portals.sql).

export interface ClientPiece {
  id: string;
  name: string;
  category: string;
  image_url: string | null;
  added_by: string | null;
}

export async function getClientPieces(clientId: string): Promise<ClientPiece[]> {
  const { data, error } = await supabase
    .from('closet_items')
    .select('id, name, category, image_url, added_by')
    .eq('user_id', clientId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ClientPiece[];
}

export async function addPieceForClient(clientId: string, piece: { category: string; image_url: string; name?: string; size?: string }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error(t('Please sign in again.'));
  const { error } = await supabase.from('closet_items').insert({
    user_id: clientId,
    added_by: user.id,
    name: piece.name?.trim() || piece.category,
    category: piece.category,
    size: piece.size || null,
    image_url: piece.image_url,
  });
  if (error) {
    if (error.code === '42501') throw new Error(t('Your client turned off closet edits for you.'));
    throw error;
  }
}

export async function sendOutfitToClient(clientId: string, outfit: { name: string; item_ids: string[] }) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error(t('Please sign in again.'));
  const { error } = await supabase.from('outfits').insert({
    user_id: clientId,
    created_by: user.id,
    name: outfit.name.trim() || t('Look from your stylist'),
    item_ids: outfit.item_ids,
  });
  if (error) throw error;
}
