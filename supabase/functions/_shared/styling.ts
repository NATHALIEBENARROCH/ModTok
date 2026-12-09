import type Stripe from 'npm:stripe@22.0.0';
import { supabaseAdmin } from './clients.ts';

// Shared by styling-payments and marketplace-webhook.

export function periodEnd(sub: Stripe.Subscription): string | null {
  // Newer Stripe API versions keep the period on the subscription item.
  const seconds = (sub as any).current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  return typeof seconds === 'number' ? new Date(seconds * 1000).toISOString() : null;
}

export function subscriptionStatus(sub: Stripe.Subscription): string {
  if (sub.status === 'canceled' || sub.status === 'incomplete_expired') return 'canceled';
  if (sub.cancel_at_period_end) return 'canceling';
  if (sub.status === 'active' || sub.status === 'trialing') return 'active';
  if (sub.status === 'past_due' || sub.status === 'unpaid') return 'past_due';
  return 'incomplete';
}

/** Copies a Stripe subscription's state onto the styling_subscriptions row (if it is one). */
export async function syncStylingSubscription(sub: Stripe.Subscription) {
  const rowId = sub.metadata?.modtok_styling_subscription_id;
  if (!rowId) return;
  const status = subscriptionStatus(sub);
  const { error } = await supabaseAdmin
    .from('styling_subscriptions')
    .update({
      status,
      current_period_end: periodEnd(sub),
      ...(status === 'canceled' ? { canceled_at: new Date().toISOString() } : {}),
    })
    .eq('id', rowId);
  if (error) throw error;
}

/** Marks a closet setup payment from a PaymentIntent event. */
export async function syncStylingPayment(intent: Stripe.PaymentIntent) {
  const paymentId = intent.metadata?.modtok_styling_payment_id;
  if (!paymentId) return;
  const status = intent.status === 'succeeded' ? 'paid' : intent.status === 'canceled' ? 'canceled' : 'failed';
  const { error } = await supabaseAdmin
    .from('styling_payments')
    .update({ status, ...(status === 'paid' ? { paid_at: new Date().toISOString() } : {}) })
    .eq('id', paymentId)
    .neq('status', 'paid');
  if (error) throw error;
}
