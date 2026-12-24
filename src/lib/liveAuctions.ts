import React from 'react';
// ModTok Live: live video auctions. See supabase/v1_11_ai_stylist_and_live.sql and the
// live-auction server function. Bids, countdowns and chat update live through Supabase Realtime.
import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { initPaymentSheet, initStripe, presentPaymentSheet } from './stripeNative';
import type { ShippingAddress } from '../types/marketplace';
import { t } from '../i18n';

export type LiveShow = {
  id: string;
  host_id: string;
  title: string;
  status: 'live' | 'ended';
  started_at: string;
  ended_at: string | null;
  charged_at: string | null;
  host?: { id: string; display_name: string | null; username: string | null; avatar_url: string | null } | null;
};

export type LiveLot = {
  id: string;
  show_id: string;
  listing_id: string;
  seller_id: string;
  position: number;
  title: string;
  image_url: string | null;
  category: string | null;
  size: string | null;
  currency: string;
  status: 'queued' | 'open' | 'sold' | 'unsold' | 'canceled';
  starting_bid_cents: number;
  current_bid_cents: number | null;
  leader_id: string | null;
  leader_name: string | null;
  bid_count: number;
  opened_at: string | null;
  ends_at: string | null;
  closed_at: string | null;
  order_id: string | null;
  note: string | null;
};

export type LiveChatLine = {
  id: number;
  show_id: string;
  user_id: string | null;
  name: string;
  body: string;
  kind: 'chat' | 'bid' | 'win' | 'open' | 'nobid' | 'gone' | 'start' | 'end';
  created_at: string;
};

export type Bidder = {
  ready: boolean;
  card_label: string | null;
  shipping_address: ShippingAddress | null;
};

export type LiveWin = {
  id: string;
  status: string;
  total_amount_cents: number;
  currency: string;
  listing_snapshot: any;
  stripe_payment_intent_id: string | null;
  live_show_id: string;
  created_at: string;
};

/** Must match live_min_next_bid in the database. */
export function minNextBid(lot: Pick<LiveLot, 'current_bid_cents' | 'starting_bid_cents'>): number {
  const current = lot.current_bid_cents;
  if (current == null) return lot.starting_bid_cents;
  if (current < 2000) return current + 100;
  if (current < 10000) return current + 200;
  if (current < 50000) return current + 500;
  return current + 1000;
}

function rpcError(error: any, fallback: string): Error {
  return new Error(error?.message ? t(error.message) : fallback);
}

async function callLive(body: Record<string, unknown>, fallback: string) {
  const { data, error } = await supabase.functions.invoke('live-auction', { body });
  if (error) throw await functionError(error, fallback);
  return data as any;
}

// ─── Is ModTok Live turned on? ──────────────────────────────────────────────────
// Live stays hidden until the server is set up (SQL run, live-auction deployed, LiveKit keys
// saved), so a build can ship before LiveKit is ready.
let liveReady = false;
let lastCheck = 0;
export async function isLiveReady(): Promise<boolean> {
  if (liveReady) return true;
  if (Date.now() - lastCheck < 60_000) return false;
  lastCheck = Date.now();
  try {
    const { data, error } = await supabase.functions.invoke('live-auction', { body: { action: 'status' } });
    liveReady = !error && data?.ready === true;
  } catch {
    liveReady = false;
  }
  return liveReady;
}

export function useLiveReady(): boolean {
  const [ready, setReady] = React.useState(liveReady);
  React.useEffect(() => {
    let alive = true;
    isLiveReady().then((value) => { if (alive) setReady(value); });
    return () => { alive = false; };
  }, []);
  return ready;
}

// ─── Shows ────────────────────────────────────────────────────────────────────
const SHOW_FIELDS = 'id, host_id, title, status, started_at, ended_at, charged_at, host:profiles!live_shows_host_id_fkey(id, display_name, username, avatar_url)';

export async function listLiveShows(): Promise<LiveShow[]> {
  const { data, error } = await supabase
    .from('live_shows')
    .select(SHOW_FIELDS)
    .eq('status', 'live')
    .order('started_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as any;
}

export async function getShow(showId: string): Promise<LiveShow | null> {
  const { data, error } = await supabase.from('live_shows').select(SHOW_FIELDS).eq('id', showId).maybeSingle();
  if (error) throw error;
  return data as any;
}

/** My own shows that ended but whose winners were not charged yet (the phone closed, for example). */
export async function myShowsToFinish(userId: string): Promise<LiveShow[]> {
  const { data, error } = await supabase
    .from('live_shows')
    .select(SHOW_FIELDS)
    .eq('host_id', userId)
    .or('status.eq.live,charged_at.is.null')
    .order('started_at', { ascending: false })
    .limit(5);
  if (error) throw error;
  return (data ?? []) as any;
}

export async function getLots(showId: string): Promise<LiveLot[]> {
  const { data, error } = await supabase.from('live_lots').select('*').eq('show_id', showId).order('position');
  if (error) throw error;
  return (data ?? []) as LiveLot[];
}

export async function getChat(showId: string): Promise<LiveChatLine[]> {
  const { data, error } = await supabase
    .from('live_chat')
    .select('*')
    .eq('show_id', showId)
    .order('id', { ascending: false })
    .limit(60);
  if (error) throw error;
  return ((data ?? []) as LiveChatLine[]).reverse();
}

/** Live updates for one show. Returns a function that stops them. */
export function watchShow(showId: string, handlers: {
  onLot: (lot: LiveLot) => void;
  onChat: (line: LiveChatLine) => void;
  onChatRemoved: (id: number) => void;
  onShow: (show: Partial<LiveShow>) => void;
}): () => void {
  const channel = supabase
    .channel(`live-${showId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_lots', filter: `show_id=eq.${showId}` },
      (payload: any) => payload.new?.id && handlers.onLot(payload.new as LiveLot))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'live_chat', filter: `show_id=eq.${showId}` },
      (payload: any) => payload.new?.id && handlers.onChat(payload.new as LiveChatLine))
    // Deleted rows only carry their id, so this can't be filtered by show; unknown ids are ignored.
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'live_chat' },
      (payload: any) => payload.old?.id && handlers.onChatRemoved(Number(payload.old.id)))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'live_shows', filter: `id=eq.${showId}` },
      (payload: any) => payload.new?.id && handlers.onShow(payload.new as LiveShow))
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

export async function startShow(title: string, lots: { listing_id: string; starting_bid_cents: number }[]): Promise<LiveShow> {
  const { data, error } = await supabase.rpc('start_live_show', { p_title: title, p_lots: lots });
  if (error) throw rpcError(error, t('Could not go live.'));
  return data as LiveShow;
}

export async function addLot(showId: string, listingId: string, startingBidCents: number) {
  const { error } = await supabase.rpc('add_live_lot', { p_show_id: showId, p_listing_id: listingId, p_starting_bid_cents: startingBidCents });
  if (error) throw rpcError(error, t('Could not add the item.'));
}

export async function openLot(lotId: string, seconds: number) {
  const { data, error } = await supabase.rpc('open_live_lot', { p_lot_id: lotId, p_seconds: seconds });
  if (error) throw rpcError(error, t('Could not start the auction.'));
  return data as LiveLot;
}

export async function closeLot(lotId: string) {
  const { error } = await supabase.rpc('close_live_lot', { p_lot_id: lotId });
  if (error) console.warn('close lot', error.message);
}

export async function placeBid(lotId: string, amountCents: number) {
  const { data, error } = await supabase.rpc('place_live_bid', { p_lot_id: lotId, p_amount_cents: amountCents });
  if (error) throw rpcError(error, t('Your bid did not go through.'));
  return data as LiveLot;
}

export async function sendChat(showId: string, body: string) {
  const { error } = await supabase.rpc('send_live_chat', { p_show_id: showId, p_body: body });
  if (error) throw rpcError(error, t('Message not sent.'));
}

/** Host: remove any message. Everyone: remove their own. */
export async function removeChat(chatId: number) {
  const { error } = await supabase.rpc('remove_live_chat', { p_chat_id: chatId });
  if (error) throw rpcError(error, t('Could not remove the message.'));
}

/** Sends a chat message (or a person) to the ModTok team, through Report a problem. */
export async function reportChat(show: { id: string; title: string }, line: LiveChatLine, reason: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) throw new Error(t('Please sign in again.'));
  const message = [
    `ModTok Live report: ${reason}`,
    `Show: "${show.title}" (${show.id})`,
    `Person: ${line.name || 'unknown'} (${line.user_id ?? 'unknown'})`,
    `Message: "${line.body}"`,
    `Sent: ${line.created_at}`,
  ].join('\n');
  const { error } = await supabase.from('problem_reports').insert({
    user_id: session.user.id,
    message: message.slice(0, 4000),
    app_version: 'live-chat',
  });
  if (error) throw new Error(t('The report could not be sent. Please try again.'));
}

/** Blocks a person: you stop seeing their chat, and they can't chat or bid in your shows. */
export async function blockPerson(personId: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) throw new Error(t('Please sign in again.'));
  const { error } = await supabase.from('user_blocks').upsert({ blocker_id: session.user.id, blocked_id: personId });
  if (error) throw new Error(t('Could not block this person.'));
}

/** Ends the show and charges every winner once (one shipping fee per winner). */
export async function endShowAndCharge(showId: string): Promise<{ charged: number; needs_action: number; failed: number }> {
  const { error } = await supabase.rpc('end_live_show', { p_show_id: showId });
  if (error) throw rpcError(error, t('Could not end the show.'));
  return callLive({ action: 'charge_show', show_id: showId }, t('Could not charge the winners. Try again from ModTok Live.'));
}

export async function videoPass(showId: string): Promise<{ url: string; token: string; is_host: boolean }> {
  return callLive({ action: 'token', show_id: showId }, t('Live video is not available right now.'));
}

// ─── Bidder setup: card + shipping address ───────────────────────────────────────
export async function getBidder(): Promise<Bidder> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return { ready: false, card_label: null, shipping_address: null };
  const { data } = await supabase
    .from('live_bidders')
    .select('payment_method_id, card_label, shipping_address')
    .eq('user_id', session.user.id)
    .maybeSingle();
  return {
    ready: !!(data?.payment_method_id && data?.shipping_address),
    card_label: data?.card_label ?? null,
    shipping_address: (data?.shipping_address as ShippingAddress) ?? null,
  };
}

/** Saves the address, then opens Stripe's card sheet to save a card. Returns false if closed. */
export async function saveBidder(address: ShippingAddress): Promise<boolean> {
  const data = await callLive({ action: 'bidder_setup', shipping_address: address }, t('Could not save your details.'));
  await initStripe({ publishableKey: data.publishable_key, merchantIdentifier: 'merchant.com.modtok.app', urlScheme: 'modtok' });
  const { error: initError } = await initPaymentSheet({
    merchantDisplayName: 'ModTok',
    setupIntentClientSecret: data.client_secret,
    returnURL: 'modtok://stripe-redirect',
    allowsDelayedPaymentMethods: false,
    style: 'automatic',
  });
  if (initError) throw new Error(initError.message);
  const { error } = await presentPaymentSheet();
  if (error) {
    if (error.code === 'Canceled') return false;
    throw new Error(error.message);
  }
  const confirmed = await callLive({ action: 'bidder_confirm' }, t('Could not save your card.'));
  return !!confirmed?.ready;
}

// ─── Wins ───────────────────────────────────────────────────────────────────────────
export async function myUnpaidWins(userId: string): Promise<LiveWin[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('id, status, total_amount_cents, currency, listing_snapshot, stripe_payment_intent_id, live_show_id, created_at')
    .eq('buyer_id', userId)
    .eq('status', 'pending_payment')
    .not('live_show_id', 'is', null)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as LiveWin[];
}

/** Pays an unpaid win with Stripe's payment sheet. Returns false if closed without paying. */
export async function payWin(orderId: string): Promise<boolean> {
  const data = await callLive({ action: 'pay_win', order_id: orderId }, t('Payment could not start.'));
  if (data?.already_paid) return true;
  await initStripe({ publishableKey: data.publishable_key, merchantIdentifier: 'merchant.com.modtok.app', urlScheme: 'modtok' });
  const { error: initError } = await initPaymentSheet({
    merchantDisplayName: 'ModTok',
    paymentIntentClientSecret: data.client_secret,
    returnURL: 'modtok://stripe-redirect',
    allowsDelayedPaymentMethods: false,
    applePay: { merchantCountryCode: data.merchant_country ?? 'US' },
    style: 'automatic',
  });
  if (initError) throw new Error(initError.message);
  const { error } = await presentPaymentSheet();
  if (error) {
    if (error.code === 'Canceled') return false;
    throw new Error(error.message);
  }
  return true;
}
