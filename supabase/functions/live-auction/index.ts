import { AccessToken } from 'npm:livekit-server-sdk@2.20.2';
import { requireUser, stripe, supabaseAdmin } from '../_shared/clients.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';

// ModTok Live: live video auctions.
//
//   token          a LiveKit pass to join a show's video (the host can broadcast, everyone else watches)
//   bidder_setup   starts saving a card (Stripe SetupIntent) and saves the shipping address for wins
//   bidder_confirm finishes saving the card after Stripe's card sheet
//   charge_show    after the host ends a show: charges each winner's saved card ONCE for everything
//                  they won from that show (one shipping fee), paid to the seller like a normal sale
//   pay_win        a winner pays an unpaid win themselves (card declined, or the host's phone closed)
//
// Bids, countdowns and chat are handled in the database (supabase/v1_11_ai_stylist_and_live.sql).
// Paid orders then follow the normal path: the Stripe webhook marks them paid and buys the label.
//
// Server secrets (supabase secrets set ...):
//   LIVEKIT_URL         wss://<project>.livekit.cloud   (LiveKit Cloud > Settings > Project)
//   LIVEKIT_API_KEY     LiveKit Cloud > Settings > API keys
//   LIVEKIT_API_SECRET
//   STRIPE_SECRET_KEY / STRIPE_PUBLISHABLE_KEY (already set for the marketplace)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new Error(`${label} is missing.`);
  return value;
}

type Address = {
  name: string; line1: string; line2?: string; city: string; state: string;
  postal_code: string; country: string; phone?: string;
};

function validateAddress(value: any): Address {
  const address = value ?? {};
  const country = String(address.country ?? 'US').toUpperCase();
  if (country !== 'US' && country !== 'CA' && country !== 'FR') {
    throw new Error('ModTok ships within Canada and the United States, and within France.');
  }
  const required = country === 'FR'
    ? ['name', 'line1', 'city', 'postal_code']
    : ['name', 'line1', 'city', 'state', 'postal_code'];
  for (const field of required) {
    if (typeof address[field] !== 'string' || !address[field].trim()) {
      throw new Error(`Shipping ${field.replace('_', ' ')} is required.`);
    }
  }
  const postal = String(address.postal_code).trim().toUpperCase();
  return {
    name: address.name.trim().slice(0, 100),
    line1: address.line1.trim().slice(0, 120),
    line2: typeof address.line2 === 'string' && address.line2.trim() ? address.line2.trim().slice(0, 120) : undefined,
    city: address.city.trim().slice(0, 80),
    state: country === 'FR' ? '' : String(address.state).trim().toUpperCase().slice(0, 40),
    postal_code: country === 'CA'
      ? postal.replace(/^([A-Z]\d[A-Z])\s*-?(\d[A-Z]\d)$/, '$1 $2')
      : country === 'FR' ? postal.replace(/\s/g, '') : postal,
    country,
    phone: typeof address.phone === 'string' && address.phone.trim() ? address.phone.trim().slice(0, 30) : undefined,
  };
}

async function customerFor(user: { id: string; email?: string | null }): Promise<string> {
  const { data } = await supabaseAdmin.from('stripe_customers').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
  if (data?.stripe_customer_id) return data.stripe_customer_id;
  const customer = await stripe.customers.create(
    { email: user.email ?? undefined, metadata: { modtok_user_id: user.id } },
    { idempotencyKey: `modtok-customer-${user.id}` },
  );
  const { error } = await supabaseAdmin.from('stripe_customers').upsert({ user_id: user.id, stripe_customer_id: customer.id });
  if (error) throw error;
  return customer.id;
}

async function displayName(userId: string): Promise<string> {
  const { data } = await supabaseAdmin.from('profiles').select('display_name, username').eq('id', userId).maybeSingle();
  return (data?.display_name || data?.username || 'ModTok').toString().slice(0, 60);
}

// ─── Video pass ─────────────────────────────────────────────────────────────────
async function videoToken(user: { id: string }, showId: string) {
  const url = Deno.env.get('LIVEKIT_URL');
  const key = Deno.env.get('LIVEKIT_API_KEY');
  const secret = Deno.env.get('LIVEKIT_API_SECRET');
  if (!url || !key || !secret) throw new Error('Live video is not set up yet.');

  const { data: show, error } = await supabaseAdmin
    .from('live_shows').select('id, host_id, status, room_name').eq('id', showId).maybeSingle();
  if (error) throw error;
  if (!show || show.status !== 'live') throw new Error('This show has ended.');
  const isHost = show.host_id === user.id;

  const token = new AccessToken(key, secret, {
    identity: `${isHost ? 'host' : 'viewer'}-${user.id}-${crypto.randomUUID().slice(0, 8)}`,
    name: await displayName(user.id),
    ttl: '6h',
  });
  token.addGrant({
    room: show.room_name,
    roomJoin: true,
    canSubscribe: true,
    canPublish: isHost,
    canPublishData: false,
  });
  return { url, token: await token.toJwt(), is_host: isHost };
}

// ─── Card + address for bidding ────────────────────────────────────────────────────
async function bidderSetup(user: { id: string; email?: string | null; is_anonymous?: boolean }, body: any) {
  if (user.is_anonymous) throw new Error('Create a free account to bid.');
  const address = validateAddress(body?.shipping_address);
  const customer = await customerFor(user);
  const intent = await stripe.setupIntents.create({
    customer,
    usage: 'off_session',
    payment_method_types: ['card'],
    metadata: { modtok_user_id: user.id, modtok_purpose: 'live_bidding' },
  });
  const { error } = await supabaseAdmin.from('live_bidders').upsert({
    user_id: user.id,
    stripe_customer_id: customer,
    setup_intent_id: intent.id,
    shipping_address: address,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  return {
    setup_intent_id: intent.id,
    client_secret: intent.client_secret,
    customer_id: customer,
    publishable_key: Deno.env.get('STRIPE_PUBLISHABLE_KEY'),
  };
}

async function bidderConfirm(user: { id: string }, body: any) {
  const { data: bidder, error } = await supabaseAdmin.from('live_bidders').select('*').eq('user_id', user.id).maybeSingle();
  if (error) throw error;
  if (!bidder?.setup_intent_id) throw new Error('Add your card again.');
  const intent = await stripe.setupIntents.retrieve(bidder.setup_intent_id, { expand: ['payment_method'] });
  if (intent.status !== 'succeeded' || !intent.payment_method) {
    return { ready: !!bidder.payment_method_id, card_label: bidder.card_label ?? null };
  }
  const method = intent.payment_method as any;
  const card = method?.card;
  const label = card ? `${String(card.brand ?? 'card').toUpperCase()} •••• ${card.last4}` : 'Card';
  const { error: saveError } = await supabaseAdmin.from('live_bidders').update({
    payment_method_id: typeof intent.payment_method === 'string' ? intent.payment_method : method.id,
    card_label: label,
    updated_at: new Date().toISOString(),
  }).eq('user_id', user.id);
  if (saveError) throw saveError;
  void body;
  return { ready: true, card_label: label };
}

// ─── Charging winners ──────────────────────────────────────────────────────────────
async function sellerDestination(sellerId: string) {
  const { data, error } = await supabaseAdmin
    .from('seller_accounts')
    .select('stripe_account_id, charges_enabled, payouts_enabled')
    .eq('user_id', sellerId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.stripe_account_id || !data.charges_enabled || !data.payouts_enabled) {
    throw new Error('This seller is not ready to accept payments.');
  }
  return data.stripe_account_id as string;
}

function intentFields(order: any, destination: string) {
  const address = order.shipping_address ?? {};
  return {
    amount: order.total_amount_cents,
    currency: String(order.currency ?? 'usd').toLowerCase(),
    // Same split as a normal sale: ModTok keeps Buyer Protection + the shipping money (it pays
    // for the label); the seller receives the full winning bids.
    application_fee_amount: order.platform_fee_cents + (order.platform_shipping_cents ?? 0),
    transfer_data: { destination },
    on_behalf_of: destination,
    description: `ModTok Live order ${order.id}`,
    metadata: {
      modtok_order_id: order.id,
      modtok_listing_id: order.listing_id ?? 'bundle',
      modtok_order_kind: order.order_kind ?? 'single',
      modtok_buyer_id: order.buyer_id,
      modtok_seller_id: order.seller_id,
      modtok_live_show_id: order.live_show_id,
    },
    shipping: {
      name: address.name,
      phone: address.phone,
      address: {
        line1: address.line1,
        line2: address.line2,
        city: address.city,
        state: address.state || undefined,
        postal_code: address.postal_code,
        country: address.country,
      },
    },
  };
}

async function notify(userId: string, title: string, body: string) {
  const { error } = await supabaseAdmin.rpc('add_notification', {
    recipient: userId, actor: null, kind: 'live', alert_title: title, alert_body: body,
    target_post: null, target_order: null, extra: { screen: 'LiveShows' },
  });
  if (error) console.error('live notification', error);
}

async function chargeOrder(order: any): Promise<'charged' | 'needs_action' | 'failed'> {
  const { data: bidder } = await supabaseAdmin
    .from('live_bidders').select('stripe_customer_id, payment_method_id').eq('user_id', order.buyer_id).maybeSingle();
  const destination = await sellerDestination(order.seller_id);
  const amount = (order.total_amount_cents / 100).toFixed(2);
  if (!bidder?.stripe_customer_id || !bidder?.payment_method_id) {
    await notify(order.buyer_id, 'Pay for your live wins', `Your wins come to ${amount}. Open ModTok Live to pay.`);
    return 'needs_action';
  }
  try {
    const intent = await stripe.paymentIntents.create(
      {
        ...intentFields(order, destination),
        customer: bidder.stripe_customer_id,
        payment_method: bidder.payment_method_id,
        payment_method_types: ['card'],
        off_session: true,
        confirm: true,
      },
      { idempotencyKey: `modtok-live-order-${order.id}` },
    );
    await supabaseAdmin.from('orders').update({ stripe_payment_intent_id: intent.id }).eq('id', order.id);
    if (intent.status === 'succeeded' || intent.status === 'processing') {
      await notify(order.buyer_id, 'Your live wins are paid', `We charged ${amount} for everything you won. The seller will ship it all in one package.`);
      return 'charged';
    }
    await notify(order.buyer_id, 'Confirm your live wins', `Your bank needs you to confirm ${amount}. Open ModTok Live to pay.`);
    return 'needs_action';
  } catch (error: any) {
    // Card declined or the bank wants the buyer to confirm: keep the order for them to pay in the app.
    const intentId = error?.raw?.payment_intent?.id ?? error?.payment_intent?.id;
    if (intentId) await supabaseAdmin.from('orders').update({ stripe_payment_intent_id: intentId }).eq('id', order.id);
    console.error('live charge failed', order.id, error?.code, error?.message);
    await notify(order.buyer_id, 'Payment needed for your live wins', `Your card was not charged (${amount}). Open ModTok Live to pay with another card.`);
    return 'failed';
  }
}

async function chargeShow(user: { id: string }, showId: string) {
  const { data: show, error } = await supabaseAdmin.from('live_shows').select('*').eq('id', showId).maybeSingle();
  if (error) throw error;
  if (!show || show.host_id !== user.id) throw new Error('Only the host can do this.');
  if (show.status !== 'ended') throw new Error('End the show first.');

  // Finish any countdown the database could not close (for example the host's phone was offline).
  const { data: openLots } = await supabaseAdmin.from('live_lots').select('id').eq('show_id', showId).eq('status', 'open');
  for (const lot of openLots ?? []) await supabaseAdmin.rpc('close_live_lot', { p_lot_id: lot.id });

  const { data: orders, error: ordersError } = await supabaseAdmin
    .from('orders')
    .select('*')
    .eq('live_show_id', showId)
    .eq('status', 'pending_payment')
    .is('stripe_payment_intent_id', null);
  if (ordersError) throw ordersError;

  const result = { charged: 0, needs_action: 0, failed: 0 };
  for (const order of orders ?? []) {
    result[await chargeOrder(order)] += 1;
  }
  await supabaseAdmin.from('live_shows').update({ charged_at: new Date().toISOString() }).eq('id', showId);
  return result;
}

async function payWin(user: { id: string; email?: string | null }, orderId: string) {
  const { data: order, error } = await supabaseAdmin.from('orders').select('*').eq('id', orderId).maybeSingle();
  if (error) throw error;
  if (!order || order.buyer_id !== user.id || !order.live_show_id) throw new Error('Order not found.');
  if (order.status !== 'pending_payment') throw new Error('This order is already paid or closed.');

  const destination = await sellerDestination(order.seller_id);
  let intent;
  if (order.stripe_payment_intent_id) {
    intent = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id);
    if (intent.status === 'succeeded' || intent.status === 'processing') {
      return { already_paid: true };
    }
    if (intent.status === 'canceled') intent = null;
  }
  if (!intent) {
    intent = await stripe.paymentIntents.create(
      {
        ...intentFields(order, destination),
        customer: await customerFor(user),
        automatic_payment_methods: { enabled: true },
      },
      { idempotencyKey: `modtok-live-pay-${order.id}-${Date.now()}` },
    );
    await supabaseAdmin.from('orders').update({ stripe_payment_intent_id: intent.id }).eq('id', order.id);
  }
  const { data: account } = await supabaseAdmin.from('seller_accounts').select('country').eq('user_id', order.seller_id).maybeSingle();
  return {
    client_secret: intent.client_secret,
    publishable_key: Deno.env.get('STRIPE_PUBLISHABLE_KEY'),
    amount_cents: order.total_amount_cents,
    currency: String(order.currency ?? 'usd').toLowerCase(),
    merchant_country: String(account?.country ?? 'US').toUpperCase(),
  };
}

// ─── Test mode ──────────────────────────────────────────────────────────────────
// Charging a finished show and paying a win always work, so nothing is left half done.
async function liveAllowed(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc('live_allowed', { p_user: userId });
  if (error) {
    // Test-mode SQL not run yet: keep Live closed rather than open to everyone.
    console.error('live-auction: live_allowed failed', error.message);
    return false;
  }
  return data === true;
}

async function requireLiveAllowed(userId: string) {
  if (!(await liveAllowed(userId))) throw new Error('ModTok Live is not open yet.');
}

Deno.serve(async (request) => {
  const cors = handleCors(request);
  if (cors) return cors;
  if (request.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const user = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    switch (body?.action) {
      case 'status':
        // The app only shows ModTok Live once the LiveKit keys are saved, and (test mode, see
        // supabase/v1_12_live_test_mode.sql) only to testers until it's opened to everyone.
        return jsonResponse({
          ready: Boolean(Deno.env.get('LIVEKIT_URL') && Deno.env.get('LIVEKIT_API_KEY') && Deno.env.get('LIVEKIT_API_SECRET')) &&
            await liveAllowed(user.id),
        });
      case 'token':
        await requireLiveAllowed(user.id);
        return jsonResponse(await videoToken(user, requireId(body.show_id, 'Show')));
      case 'bidder_setup':
        await requireLiveAllowed(user.id);
        return jsonResponse(await bidderSetup(user, body));
      case 'bidder_confirm':
        await requireLiveAllowed(user.id);
        return jsonResponse(await bidderConfirm(user, body));
      case 'charge_show':
        return jsonResponse(await chargeShow(user, requireId(body.show_id, 'Show')));
      case 'pay_win':
        return jsonResponse(await payWin(user, requireId(body.order_id, 'Order')));
      default:
        return errorResponse('Unknown action.');
    }
  } catch (error) {
    console.error('live-auction error', error);
    const message = typeof (error as any)?.message === 'string' ? (error as any).message : 'Something went wrong. Please try again.';
    const status = message.includes('signed in') || message.includes('session') ? 401 : 400;
    return errorResponse(message, status);
  }
});
