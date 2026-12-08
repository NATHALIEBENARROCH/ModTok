import * as Linking from 'expo-linking';
import { supabase } from './supabase';

// Stylist <-> client links (see supabase/v1_3_pro_portals.sql).

export interface ClientLink {
  link_id: string;
  client_id: string | null;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  status: 'invited' | 'active';
  invite_code: string;
  invite_name: string | null;
  can_edit_closet: boolean;
  item_count: number;
  created_at: string;
  accepted_at: string | null;
}

export interface StylistLink {
  link_id: string;
  pro_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  can_edit_closet: boolean;
  accepted_at: string | null;
}

export interface InvitePreview {
  pro_id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  status: 'invited' | 'active' | 'ended';
}

/** Link to a pro's page in ModTok (their profile with looks and shop). */
export function profileLink(userId: string) {
  return Linking.createURL(`u/${userId}`);
}

/** Finds a profile id in a link like modtok://u/<id>. */
export function profileIdFromUrl(url: string | null | undefined): string | null {
  const match = url?.match(/\/u\/([0-9a-f-]{36})/i);
  return match ? match[1] : null;
}

export function inviteLink(code: string) {
  return Linking.createURL(`invite/${code}`);
}

/** Finds an invite code in a link like modtok://invite/AB12CD34. */
export function inviteCodeFromUrl(url: string | null | undefined): string | null {
  const match = url?.match(/invite\/([A-Za-z0-9]{6,12})/);
  return match ? match[1].toUpperCase() : null;
}

export async function createClientInvite(forName?: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_client_invite', { for_name: forName ?? null });
  if (error) throw error;
  return data as string;
}

export async function getClientInvite(code: string): Promise<InvitePreview | null> {
  const { data, error } = await supabase.rpc('get_client_invite', { code });
  if (error) throw error;
  return ((data ?? []) as InvitePreview[])[0] ?? null;
}

export async function acceptClientInvite(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('accept_client_invite', { code });
  if (error) throw error;
  return data as string;
}

export async function endClientLink(linkId: string) {
  const { error } = await supabase.rpc('end_client_link', { link_id: linkId });
  if (error) throw error;
}

export async function setClientLinkEditing(linkId: string, allowed: boolean) {
  const { error } = await supabase.rpc('set_client_link_editing', { link_id: linkId, allowed });
  if (error) throw error;
}

export async function getMyClients(): Promise<ClientLink[]> {
  const { data, error } = await supabase.rpc('get_my_clients');
  if (error) throw error;
  return ((data ?? []) as any[]).map((row) => ({ ...row, item_count: Number(row.item_count ?? 0) }));
}

export async function getMyStylists(): Promise<StylistLink[]> {
  const { data, error } = await supabase.rpc('get_my_stylists');
  if (error) throw error;
  return (data ?? []) as StylistLink[];
}
