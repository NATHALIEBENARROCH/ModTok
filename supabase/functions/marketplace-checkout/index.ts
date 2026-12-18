import { brandSaleBps, buyerProtectionFee, requireUser, stripe, supabaseAdmin } from '../_shared/clients.ts';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';

type ShippingAddress = {
  name?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  phone?: string;
};

type CheckoutRequest = {
  // One listing (an item or an outfit), as sent by app 1.0 ...
  listing_id?: string;
  // ... or several listings from the same seller (a buyer-built bundle), from app 1.1.
  listing_ids?: string[];
  shipping_address?: ShippingAddress;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function listingIds(body: CheckoutRequest): string[] {
  const raw = Array.isArray(body.listing_ids) && body.listing_ids.length > 0
    ? body.listing_ids
    : body.listing_id ? [body.listing_id] : [];
  const ids = Array.from(new Set(raw.filter((id) => typeof id === 'string' && UUID.test(id))));
  if (ids.length === 0) throw new Error('Choose at least one item.');
  if (ids.length > 20) throw new Error('A bundle can have up to 20 items.');
  return ids;
}

function validateAddress(value?: ShippingAddress): Required<Omit<ShippingAddress, 'line2' | 'phone'>> & Pick<ShippingAddress, 'line2' | 'phone'> {
  const address = value ?? {};
  const country = (address.country ?? 'US').toUpperCase();
  if (country !== 'US' && country !== 'CA' && country !== 'FR') {
    throw new Error('ModTok ships within Canada and the United States, and within France.');
  }
  // French addresses have no state or province.
  const required = country === 'FR'
    ? ['name', 'line1', 'city', 'postal_code'] as const
    : ['name', 'line1', 'city', 'state', 'postal_code'] as const;
  for (const field of required) {
    if (!address[field]?.trim()) throw new Error(`Shipping ${field.replace('_', ' ')} is required.`);
  }
  const postal = address.postal_code!.trim().toUpperCase();
  if (country === 'FR' && !/^\d{5}$/.test(postal.replace(/\s/g, ''))) {
    throw new Error('Enter a 5-digit French postal code.');
  }
  return {
    name: address.name!.trim(),
    line1: address.line1!.trim(),
    line2: address.line2?.trim() || undefined,
    city: address.city!.trim(),
    state: country === 'FR' ? '' : address.state!.trim().toUpperCase(),
    postal_code: country === 'CA'
      ? postal.replace(/^([A-Z]\d[A-Z])\s*-?(\d[A-Z]\d)$/, '$1 $2')
      : country === 'FR' ? postal.replace(/\s/g, '') : postal,
    country,
    phone: address.phone?.trim() || undefined,
  };
}

async function releaseReservation(orderId: string) {
  const { error } = await supabaseAdmin.rpc('release_order_reservation', {
    p_order_id: orderId,
    p_event: 'checkout_failed',
  });
  if (error) console.error('Could not release checkout', orderId, error);
}

Deno.serve(async (request) => {
  const cors = handleCors(request);
  if (cors) return cors;
  if (request.method !== 'POST') return errorResponse('Method not allowed', 405);

  let reservedOrder: any = null;
  try {
    const user = await requireUser(request);
    const body = (await request.json()) as CheckoutRequest;
    const ids = listingIds(body);
    const shipping = validateAddress(body.shipping_address);

    const fee = buyerProtectionFee();
    const { data: order, error: reserveError } = await supabaseAdmin.rpc('reserve_marketplace_cart_with_buyer_fee', {
      p_listing_ids: ids,
      p_buyer_id: user.id,
      p_shipping_address: shipping,
      p_buyer_fee_fixed_cents: fee.fixedCents,
      p_buyer_fee_bps: fee.bps,
    });
    if (reserveError) throw reserveError;
    reservedOrder = order;

    const { data: sellerAccount, error: sellerError } = await supabaseAdmin
      .from('seller_accounts')
      .select('stripe_account_id, country, charges_enabled, payouts_enabled')
      .eq('user_id', order.seller_id)
      .single();
    if (sellerError) throw sellerError;
    if (!sellerAccount.charges_enabled || !sellerAccount.payouts_enabled) {
      throw new Error('This seller is not ready to accept payments.');
    }

    // Euros in France, US dollars in Canada and the US (the order decides).
    const currency = String(order.currency ?? 'usd').toLowerCase();
    let paymentIntent;
    if (order.stripe_payment_intent_id) {
      paymentIntent = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id);
    } else {
      // Brand accounts: after their free first 3 months, ModTok keeps a share of the item
      // price (other sellers keep 100%).
      const { data: sellerProfile } = await supabaseAdmin
        .from('profiles')
        .select('account_type, brand_since')
        .eq('id', order.seller_id)
        .maybeSingle();
      const brandBps = sellerProfile?.account_type === 'brand' ? brandSaleBps(sellerProfile.brand_since) : 0;
      const brandFee = Math.round((order.item_amount_cents ?? 0) * brandBps / 10000);
      if (brandFee > 0) {
        const { error: brandFeeError } = await supabaseAdmin
          .from('orders')
          .update({ brand_fee_cents: brandFee, seller_net_cents: order.seller_net_cents - brandFee })
          .eq('id', order.id);
        if (brandFeeError) throw brandFeeError;
        order.brand_fee_cents = brandFee;
        order.seller_net_cents -= brandFee;
      }
      paymentIntent = await stripe.paymentIntents.create(
        {
          amount: order.total_amount_cents,
          currency,
          automatic_payment_methods: { enabled: true },
          // ModTok keeps the buyer's Buyer Protection fee plus the shipping money, which pays
          // for the prepaid label. The seller receives the full item price (brands: minus
          // ModTok's brand share).
          application_fee_amount: order.platform_fee_cents + (order.platform_shipping_cents ?? 0) + (order.brand_fee_cents ?? 0),
          transfer_data: { destination: sellerAccount.stripe_account_id },
          on_behalf_of: sellerAccount.stripe_account_id,
          description: `ModTok order ${order.id}`,
          metadata: {
            modtok_order_id: order.id,
            modtok_listing_id: order.listing_id ?? 'bundle',
            modtok_order_kind: order.order_kind ?? 'single',
            modtok_buyer_id: order.buyer_id,
            modtok_seller_id: order.seller_id,
          },
          shipping: {
            name: shipping.name,
            phone: shipping.phone,
            address: {
              line1: shipping.line1,
              line2: shipping.line2,
              city: shipping.city,
              state: shipping.state || undefined,
              postal_code: shipping.postal_code,
              country: shipping.country,
            },
          },
        },
        { idempotencyKey: `modtok-order-${order.id}` },
      );

      const { error: paymentUpdateError } = await supabaseAdmin
        .from('orders')
        .update({ stripe_payment_intent_id: paymentIntent.id })
        .eq('id', order.id);
      if (paymentUpdateError) throw paymentUpdateError;
    }

    if (!paymentIntent.client_secret) throw new Error('Stripe did not return a payment secret.');

    return jsonResponse({
      order_id: order.id,
      payment_intent_client_secret: paymentIntent.client_secret,
      publishable_key: Deno.env.get('STRIPE_PUBLISHABLE_KEY'),
      amount_cents: order.total_amount_cents,
      item_amount_cents: order.item_amount_cents,
      discount_amount_cents: order.discount_amount_cents ?? 0,
      shipping_amount_cents: order.shipping_amount_cents,
      buyer_protection_cents: order.buyer_protection_cents ?? 0,
      package_size: order.package_size,
      currency,
      // Apple Pay needs the country of the business taking the payment: the seller's
      // (on_behalf_of makes the seller's account the merchant).
      merchant_country: String(sellerAccount.country ?? 'US').toUpperCase(),
    });
  } catch (error) {
    console.error('marketplace-checkout error', error);
    if (reservedOrder?.id && !reservedOrder?.stripe_payment_intent_id) {
      await releaseReservation(reservedOrder.id);
    }
    const message = error instanceof Error ? error.message : (error as any)?.message ?? 'Checkout could not be started.';
    const status = message.includes('signed in') || message.includes('session') ? 401 : 400;
    return errorResponse(message, status);
  }
});
