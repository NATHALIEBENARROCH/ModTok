// Prepaid shipping labels through Shippo (https://goshippo.com).
//
// The buyer pays the shipping price for the package size (and route: within the US,
// within Canada, between the two, or within France) at checkout. When the payment succeeds,
// ModTok buys the cheapest label from the seller's ship-from address to the buyer: USPS from
// the US, Canada Post from Canada, Colissimo (La Poste) in France (or the cheapest label
// overall if that carrier has none).
// Packages between Canada and the US get a customs declaration ("used clothing").
// The seller just prints it (or shows it at the post office) and drops the parcel off.
//
// Secrets:
//   SHIPPO_API_KEY         shippo_test_... while testing, shippo_live_... for real labels
//   SHIPPO_WEBHOOK_TOKEN   random string added to the tracking webhook URL (see shipping-webhook)
import { supabaseAdmin } from './clients.ts';

const SHIPPO_API = 'https://api.goshippo.com';

export type PackageSize = 'small' | 'medium' | 'large';

export type PostalAddress = {
  name?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  phone?: string;
  email?: string;
};

/** The carrier ModTok prefers in each country (Shippo's provider name, upper case). */
const HOME_CARRIER: Record<string, string> = { US: 'USPS', CA: 'CANADA POST', FR: 'COLISSIMO' };
const HOME_CARRIER_NAME: Record<string, string> = { US: 'USPS', CA: 'Canada Post', FR: 'Colissimo' };

export function shippingConfigured(): boolean {
  return Boolean(Deno.env.get('SHIPPO_API_KEY'));
}

async function shippo(method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
  const key = Deno.env.get('SHIPPO_API_KEY');
  if (!key) throw new Error('Shipping labels are not set up yet (SHIPPO_API_KEY is missing).');
  const response = await fetch(`${SHIPPO_API}${path}`, {
    method,
    headers: {
      Authorization: `ShippoToken ${key}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof json === 'object' ? JSON.stringify(json).slice(0, 300) : String(json);
    throw new Error(`Shippo request failed (${response.status}): ${detail}`);
  }
  return json;
}

function toShippoAddress(address: PostalAddress, fallbackPhone?: string) {
  return {
    name: address.name ?? '',
    street1: address.line1 ?? '',
    street2: address.line2 ?? '',
    city: address.city ?? '',
    state: address.state ?? '',
    zip: address.postal_code ?? '',
    country: (address.country ?? 'US').toUpperCase(),
    phone: address.phone ?? fallbackPhone ?? '',
    ...(address.email ? { email: address.email } : {}),
  };
}

function messagesText(messages: any): string {
  if (!Array.isArray(messages) || messages.length === 0) return '';
  return messages.map((m: any) => m?.text ?? m?.message ?? '').filter(Boolean).join(' ');
}

function pickRate(rates: any[], fromCountry: string): any | null {
  const usable = (rates ?? [])
    .filter((rate) => rate?.object_id && Number.isFinite(Number(rate.amount)))
    // Pick-up point services (Colissimo, Mondial Relay) need a pick-up point chosen at checkout.
    .filter((rate) => !/pick_?up|relay|point/i.test(String(rate?.servicelevel?.token ?? '')));
  if (usable.length === 0) return null;
  const byPrice = (a: any, b: any) => Number(a.amount) - Number(b.amount);
  const preferred = HOME_CARRIER[fromCountry] ?? 'USPS';
  const home = usable
    .filter((rate) => String(rate.provider ?? '').toUpperCase().replace(/_/g, ' ').startsWith(preferred))
    .sort(byPrice);
  return home[0] ?? usable.sort(byPrice)[0];
}

/**
 * Customs form for a package crossing the Canada/US border: secondhand clothing at the price
 * the buyer paid. https://docs.goshippo.com/shippoapi/public-api/#tag/Customs-Declarations
 */
async function createCustomsDeclaration(order: any, shipFrom: PostalAddress, weightOz: number): Promise<string> {
  const snapshot = order.listing_snapshot ?? {};
  const items: any[] = Array.isArray(snapshot.items) && snapshot.items.length ? snapshot.items : [snapshot];
  const count = Math.max(1, items.length);
  const valueCents = Number(order.item_amount_cents ?? snapshot.price_cents ?? 0);
  const declaration = await shippo('POST', '/customs/declarations/', {
    contents_type: 'MERCHANDISE',
    non_delivery_option: 'RETURN',
    certify: true,
    certify_signer: shipFrom.name || 'ModTok seller',
    incoterm: 'DDU',
    items: [{
      description: count > 1 ? 'Used clothing and accessories' : `Used clothing: ${String(items[0]?.title ?? 'item').slice(0, 30)}`,
      quantity: count,
      net_weight: String(Math.max(1, weightOz)),
      mass_unit: 'oz',
      value_amount: (valueCents / 100).toFixed(2),
      value_currency: String(order.currency ?? 'usd').toUpperCase(),
      origin_country: (shipFrom.country ?? 'US').toUpperCase(),
      tariff_number: '630900', // HS 6309: worn clothing and other worn articles
    }],
    metadata: `ModTok order ${order.id}`,
  });
  if (!declaration?.object_id) throw new Error('The customs form could not be created.');
  return declaration.object_id;
}

async function setLabelFailed(orderId: string, message: string) {
  await supabaseAdmin
    .from('orders')
    .update({ label_status: 'failed', label_error: message.slice(0, 500) })
    .eq('id', orderId);
  await supabaseAdmin.from('order_events').insert({
    order_id: orderId,
    event_type: 'label_failed',
    metadata: { message: message.slice(0, 500) },
  });
}

/**
 * Buys the prepaid label for a paid order. Never throws: on failure the order is
 * marked label_status = 'failed' with a reason, and the seller can tap "Try again"
 * or add tracking by hand.
 */
export async function purchaseLabelForOrder(orderId: string): Promise<void> {
  const { data: order, error } = await supabaseAdmin
    .from('orders')
    .select('id, seller_id, buyer_id, status, currency, package_size, label_status, shipping_address, listing_snapshot, item_amount_cents')
    .eq('id', orderId)
    .maybeSingle();
  if (error || !order) {
    console.error('Label: order not found', orderId, error);
    return;
  }
  if (order.label_status === 'purchased') return;
  if (!['paid', 'processing'].includes(order.status)) return;

  // Claim the order so two webhook deliveries cannot buy two labels.
  const { data: claimed } = await supabaseAdmin
    .from('orders')
    .update({ label_status: 'pending', label_error: null })
    .eq('id', orderId)
    .in('label_status', ['none', 'failed'])
    .select('id')
    .maybeSingle();
  if (!claimed) return;

  try {
    if (!shippingConfigured()) {
      throw new Error('Prepaid labels are not switched on yet. Ship with any carrier and add the tracking number.');
    }

    const { data: settings } = await supabaseAdmin
      .from('seller_settings')
      .select('ship_from')
      .eq('user_id', order.seller_id)
      .maybeSingle();
    const shipFrom = settings?.ship_from as PostalAddress | null;
    const fromFrance = String(shipFrom?.country ?? '').toUpperCase() === 'FR';
    if (!shipFrom?.line1 || !shipFrom?.city || (!shipFrom?.state && !fromFrance) || !shipFrom?.postal_code) {
      throw new Error('Add your ship-from address on the Sell page, then tap "Get label" again.');
    }

    const size = (order.package_size ?? order.listing_snapshot?.package_size ?? 'medium') as PackageSize;
    const { data: rate, error: rateError } = await supabaseAdmin
      .from('shipping_rates')
      .select('weight_oz, length_in, width_in, height_in')
      .eq('package_size', size)
      .single();
    if (rateError || !rate) throw new Error('Shipping rates are not set up.');

    const fromCountry = (shipFrom.country ?? 'US').toUpperCase();
    let toAddress = order.shipping_address as PostalAddress;
    if (fromCountry === 'FR' && !toAddress?.email && order.buyer_id) {
      // La Poste sends delivery updates to the buyer by email.
      const { data: buyer } = await supabaseAdmin.auth.admin.getUserById(order.buyer_id).catch(() => ({ data: null as any }));
      if (buyer?.user?.email) toAddress = { ...toAddress, email: buyer.user.email };
    }
    const crossBorder = fromCountry !== (toAddress?.country ?? 'US').toUpperCase();
    if (crossBorder && !shipFrom.phone) {
      throw new Error('Packages between Canada and the US need your phone number. Add it to your ship-from address on the Sell page, then tap "Get label" again.');
    }
    const customs = crossBorder ? await createCustomsDeclaration(order, shipFrom, Number(rate.weight_oz)) : undefined;

    const shipment = await shippo('POST', '/shipments/', {
      address_from: toShippoAddress(shipFrom),
      address_to: toShippoAddress(toAddress, shipFrom.phone),
      ...(customs ? { customs_declaration: customs } : {}),
      parcels: [fromCountry === 'FR'
        ? {
          // Metric for La Poste: the same box, in centimetres and grams.
          length: String(Math.round(Number(rate.length_in) * 2.54)),
          width: String(Math.round(Number(rate.width_in) * 2.54)),
          height: String(Math.round(Number(rate.height_in) * 2.54)),
          distance_unit: 'cm',
          weight: String(Math.round(Number(rate.weight_oz) * 28.35)),
          mass_unit: 'g',
        }
        : {
          length: String(rate.length_in),
          width: String(rate.width_in),
          height: String(rate.height_in),
          distance_unit: 'in',
          weight: String(rate.weight_oz),
          mass_unit: 'oz',
        }],
      metadata: `ModTok order ${order.id}`,
      async: false,
    });

    const chosen = pickRate(shipment?.rates, fromCountry);
    if (!chosen) {
      const reason = messagesText(shipment?.messages);
      throw new Error(`No carrier could ship this package. ${reason || 'Check both addresses.'}`.trim());
    }

    const transaction = await shippo('POST', '/transactions/', {
      rate: chosen.object_id,
      label_file_type: 'PDF_4x6',
      metadata: `ModTok order ${order.id}`,
      async: false,
    });
    if (transaction?.status !== 'SUCCESS' || !transaction?.label_url) {
      const reason = messagesText(transaction?.messages);
      throw new Error(`The label could not be created. ${reason}`.trim());
    }

    const carrier = String(chosen.provider ?? HOME_CARRIER_NAME[fromCountry] ?? 'USPS');
    const now = new Date().toISOString();
    const { error: updateError } = await supabaseAdmin
      .from('orders')
      .update({
        label_status: 'purchased',
        label_url: transaction.label_url,
        label_error: null,
        label_cost_cents: Math.round(Number(chosen.amount) * 100),
        label_created_at: now,
        shippo_shipment_id: shipment.object_id ?? null,
        shippo_transaction_id: transaction.object_id ?? null,
        tracking_carrier: carrier,
        tracking_number: transaction.tracking_number ?? null,
        tracking_url: transaction.tracking_url_provider ?? null,
      })
      .eq('id', order.id);
    if (updateError) throw updateError;

    await supabaseAdmin.from('order_events').insert({
      order_id: order.id,
      event_type: 'label_created',
      metadata: {
        carrier,
        service: chosen?.servicelevel?.name ?? chosen?.servicelevel?.token ?? null,
        tracking_number: transaction.tracking_number ?? null,
        cost: chosen.amount,
        test: Boolean(transaction.test ?? shipment.test),
      },
    });
  } catch (labelError) {
    const message = labelError instanceof Error ? labelError.message : String(labelError);
    console.error('Label purchase failed', order.id, message);
    await setLabelFailed(order.id, message);
  }
}

/** Asks Shippo to refund an unused label (used when an order is refunded). Best effort. */
export async function refundLabel(orderId: string): Promise<void> {
  const { data: order } = await supabaseAdmin
    .from('orders')
    .select('id, label_status, shippo_transaction_id')
    .eq('id', orderId)
    .maybeSingle();
  if (!order?.shippo_transaction_id || order.label_status !== 'purchased' || !shippingConfigured()) return;
  try {
    await shippo('POST', '/refunds/', { transaction: order.shippo_transaction_id, async: true });
    await supabaseAdmin.from('orders').update({ label_status: 'refunded' }).eq('id', order.id);
    await supabaseAdmin.from('order_events').insert({ order_id: order.id, event_type: 'label_refund_requested', metadata: {} });
  } catch (error) {
    console.error('Label refund failed', order.id, error);
  }
}
