// Paid styling: a client pays their stylist's closet setup fee, or starts / cancels
// their monthly plan. The stylist is paid to their Stripe payout account (the same one
// used for selling), and ModTok keeps STYLING_PLATFORM_BPS (default 1000 = 10%).
import { requireUser, stripe, supabaseAdmin } from '../_shared/clients.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';
import { periodEnd, subscriptionStatus } from '../_shared/styling.ts';

type Body =
  | { action: 'pay_setup'; link_id: string }
  | { action: 'start_monthly'; link_id: string }
  | { action: 'confirm'; payment_id?: string; subscription_id?: string }
  | { action: 'cancel_monthly'; subscription_id: string };

function platformBps(): number {
  const raw = Number(Deno.env.get('STYLING_PLATFORM_BPS') ?? '1000');
  if (!Number.isInteger(raw) || raw < 0 || raw > 5000) throw new Error('STYLING_PLATFORM_BPS must be 0 to 5000.');
  return raw;
}

async function activeLinkForClient(linkId: string, clientId: string) {
  const { data: link, error } = await supabaseAdmin
    .from('pro_clients')
    .select('id, pro_id, client_id, status')
    .eq('id', linkId)
    .maybeSingle();
  if (error) throw error;
  if (!link || link.client_id !== clientId || link.status !== 'active') {
    throw new Error('You are not connected to this stylist anymore.');
  }
  return link as { id: string; pro_id: string; client_id: string };
}

async function stylistPayoutAccount(proId: string): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from('seller_accounts')
    .select('stripe_account_id, charges_enabled, payouts_enabled')
    .eq('user_id', proId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.stripe_account_id || !data.charges_enabled || !data.payouts_enabled) {
    throw new Error('Your stylist has not finished setting up payments yet.');
  }
  return data.stripe_account_id;
}

async function stylistPrices(proId: string) {
  const { data, error } = await supabaseAdmin
    .from('stylist_services')
    .select('setup_fee_cents, monthly_cents, monthly_includes')
    .eq('pro_id', proId)
    .maybeSingle();
  if (error) throw error;
  return data ?? { setup_fee_cents: null, monthly_cents: null, monthly_includes: null };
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

async function productFor(proId: string): Promise<string> {
  const { data } = await supabaseAdmin.from('stylist_stripe_products').select('stripe_product_id').eq('pro_id', proId).maybeSingle();
  if (data?.stripe_product_id) return data.stripe_product_id;
  const { data: profile } = await supabaseAdmin.from('profiles').select('display_name, username').eq('id', proId).maybeSingle();
  const name = profile?.display_name || profile?.username || 'your stylist';
  const product = await stripe.products.create(
    { name: `Monthly styling with ${name}`, metadata: { modtok_pro_id: proId } },
    { idempotencyKey: `modtok-styling-product-${proId}` },
  );
  const { error } = await supabaseAdmin.from('stylist_stripe_products').upsert({ pro_id: proId, stripe_product_id: product.id });
  if (error) throw error;
  return product.id;
}

async function paySetup(user: { id: string; email?: string | null }, linkId: string) {
  const link = await activeLinkForClient(linkId, user.id);
  const prices = await stylistPrices(link.pro_id);
  if (!prices.setup_fee_cents) throw new Error('Your stylist has not set a closet setup fee.');
  const destination = await stylistPayoutAccount(link.pro_id);
  const amount = prices.setup_fee_cents;
  const fee = Math.round((amount * platformBps()) / 10000);

  const { data: payment, error } = await supabaseAdmin
    .from('styling_payments')
    .insert({ link_id: link.id, pro_id: link.pro_id, client_id: user.id, amount_cents: amount, platform_fee_cents: fee })
    .select()
    .single();
  if (error) throw error;

  const intent = await stripe.paymentIntents.create(
    {
      amount,
      currency: 'usd',
      customer: await customerFor(user),
      automatic_payment_methods: { enabled: true },
      application_fee_amount: fee,
      transfer_data: { destination },
      on_behalf_of: destination,
      description: 'ModTok closet setup',
      metadata: { modtok_styling_payment_id: payment.id, modtok_pro_id: link.pro_id, modtok_client_id: user.id },
    },
    { idempotencyKey: `modtok-styling-setup-${payment.id}` },
  );
  await supabaseAdmin.from('styling_payments').update({ stripe_payment_intent_id: intent.id }).eq('id', payment.id);
  return { payment_id: payment.id, client_secret: intent.client_secret, amount_cents: amount };
}

async function startMonthly(user: { id: string; email?: string | null }, linkId: string) {
  const link = await activeLinkForClient(linkId, user.id);
  const { data: existing } = await supabaseAdmin
    .from('styling_subscriptions')
    .select('id')
    .eq('link_id', link.id)
    .in('status', ['active', 'past_due', 'canceling'])
    .limit(1);
  if (existing && existing.length > 0) throw new Error('Your monthly plan with this stylist is already on.');

  const prices = await stylistPrices(link.pro_id);
  if (!prices.monthly_cents) throw new Error('Your stylist has not set a monthly plan.');
  const destination = await stylistPayoutAccount(link.pro_id);

  const { data: row, error } = await supabaseAdmin
    .from('styling_subscriptions')
    .insert({ link_id: link.id, pro_id: link.pro_id, client_id: user.id, amount_cents: prices.monthly_cents })
    .select()
    .single();
  if (error) throw error;

  const sub = await stripe.subscriptions.create(
    {
      customer: await customerFor(user),
      items: [{
        price_data: {
          currency: 'usd',
          product: await productFor(link.pro_id),
          unit_amount: prices.monthly_cents,
          recurring: { interval: 'month' },
        },
      }],
      application_fee_percent: platformBps() / 100,
      transfer_data: { destination },
      on_behalf_of: destination,
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      metadata: { modtok_styling_subscription_id: row.id, modtok_pro_id: link.pro_id, modtok_client_id: user.id },
      expand: ['latest_invoice.confirmation_secret'],
    },
    { idempotencyKey: `modtok-styling-monthly-${row.id}` },
  );
  await supabaseAdmin
    .from('styling_subscriptions')
    .update({ stripe_subscription_id: sub.id, current_period_end: periodEnd(sub) })
    .eq('id', row.id);

  const invoice = sub.latest_invoice as any;
  const clientSecret = invoice?.confirmation_secret?.client_secret;
  if (!clientSecret) throw new Error('Stripe did not return a payment secret.');
  return { subscription_id: row.id, client_secret: clientSecret, amount_cents: prices.monthly_cents };
}

// Called by the app right after the payment sheet closes, so the status updates without
// waiting for the webhook. The webhook keeps renewals and cancellations up to date.
async function confirm(userId: string, body: { payment_id?: string; subscription_id?: string }) {
  if (body.payment_id) {
    const { data: payment } = await supabaseAdmin.from('styling_payments').select('*').eq('id', body.payment_id).maybeSingle();
    if (!payment || (payment.client_id !== userId && payment.pro_id !== userId)) throw new Error('Payment not found.');
    if (!payment.stripe_payment_intent_id) return { status: payment.status };
    const intent = await stripe.paymentIntents.retrieve(payment.stripe_payment_intent_id);
    const status = intent.status === 'succeeded' ? 'paid' : intent.status === 'canceled' ? 'canceled' : payment.status;
    await supabaseAdmin.from('styling_payments')
      .update({ status, paid_at: status === 'paid' ? payment.paid_at ?? new Date().toISOString() : null })
      .eq('id', payment.id);
    return { status };
  }
  if (body.subscription_id) {
    const { data: row } = await supabaseAdmin.from('styling_subscriptions').select('*').eq('id', body.subscription_id).maybeSingle();
    if (!row || (row.client_id !== userId && row.pro_id !== userId)) throw new Error('Plan not found.');
    if (!row.stripe_subscription_id) return { status: row.status };
    const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
    const status = subscriptionStatus(sub);
    await supabaseAdmin.from('styling_subscriptions')
      .update({ status, current_period_end: periodEnd(sub) })
      .eq('id', row.id);
    return { status };
  }
  throw new Error('Nothing to confirm.');
}

async function cancelMonthly(userId: string, subscriptionId: string) {
  const { data: row } = await supabaseAdmin.from('styling_subscriptions').select('*').eq('id', subscriptionId).maybeSingle();
  if (!row || (row.client_id !== userId && row.pro_id !== userId)) throw new Error('Plan not found.');
  if (!row.stripe_subscription_id) {
    await supabaseAdmin.from('styling_subscriptions').update({ status: 'canceled', canceled_at: new Date().toISOString() }).eq('id', row.id);
    return { status: 'canceled' };
  }
  let sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
  // A plan that was never paid ends now; a paid one runs to the end of the month already paid.
  sub = sub.status === 'incomplete'
    ? await stripe.subscriptions.cancel(sub.id)
    : await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
  const status = subscriptionStatus(sub);
  await supabaseAdmin.from('styling_subscriptions')
    .update({ status, canceled_at: new Date().toISOString(), current_period_end: periodEnd(sub) })
    .eq('id', row.id);
  return { status, current_period_end: periodEnd(sub) };
}

Deno.serve(async (request) => {
  const cors = handleCors(request);
  if (cors) return cors;
  if (request.method !== 'POST') return errorResponse('Method not allowed', 405);
  try {
    const user = await requireUser(request);
    const body = (await request.json()) as Body;
    const publishable_key = Deno.env.get('STRIPE_PUBLISHABLE_KEY');
    switch (body.action) {
      case 'pay_setup':
        return jsonResponse({ ...(await paySetup(user, body.link_id)), publishable_key });
      case 'start_monthly':
        return jsonResponse({ ...(await startMonthly(user, body.link_id)), publishable_key });
      case 'confirm':
        return jsonResponse(await confirm(user.id, body));
      case 'cancel_monthly':
        return jsonResponse(await cancelMonthly(user.id, body.subscription_id));
      default:
        return errorResponse('Unknown action.');
    }
  } catch (error) {
    console.error('styling-payments error', error);
    const message = error instanceof Error ? error.message : (error as any)?.message ?? 'Payment could not be started.';
    return errorResponse(message, message.includes('signed in') || message.includes('session') ? 401 : 400);
  }
});
