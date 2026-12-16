import { supabase } from './supabase';
import { functionError } from '../context/MarketplaceContext';
import { initPaymentSheet, initStripe, presentPaymentSheet } from './stripeNative';
import { t } from '../i18n';

// Paid styling (see supabase/v1_3_styling_payments.sql and the styling-payments function).
// ModTok keeps 10% of what clients pay their stylist.
export const MODTOK_STYLING_SHARE = 0.1;

export interface StylistServices {
  pro_id: string;
  setup_fee_cents: number | null;
  monthly_cents: number | null;
  monthly_includes: string | null;
}

export interface LinkBilling {
  setupPaid: boolean;
  monthly: { id: string; status: 'incomplete' | 'active' | 'past_due' | 'canceling' | 'canceled'; current_period_end: string | null } | null;
}

export const dollars = (cents: number | null | undefined) =>
  cents == null ? '' : `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;

export async function getServices(proId: string): Promise<StylistServices | null> {
  const { data, error } = await supabase.from('stylist_services').select('*').eq('pro_id', proId).maybeSingle();
  if (error) throw error;
  return data as StylistServices | null;
}

export async function saveMyServices(changes: Omit<StylistServices, 'pro_id'>) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error(t('Please sign in again.'));
  const { error } = await supabase
    .from('stylist_services')
    .upsert({ pro_id: user.id, ...changes, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function getLinkBilling(linkId: string): Promise<LinkBilling> {
  const [{ data: payments }, { data: plans }] = await Promise.all([
    supabase.from('styling_payments').select('status').eq('link_id', linkId).eq('status', 'paid').limit(1),
    supabase
      .from('styling_subscriptions')
      .select('id, status, current_period_end')
      .eq('link_id', linkId)
      .neq('status', 'canceled')
      .order('created_at', { ascending: false })
      .limit(1),
  ]);
  const plan = (plans ?? [])[0] as LinkBilling['monthly'] | undefined;
  return {
    setupPaid: (payments ?? []).length > 0,
    monthly: plan && plan.status !== 'incomplete' ? plan : null,
  };
}

async function callStyling(body: Record<string, unknown>, fallback: string) {
  const { data, error } = await supabase.functions.invoke('styling-payments', { body });
  if (error) throw await functionError(error, fallback);
  return data as any;
}

/** Opens Stripe's payment sheet. Returns false if the client closed it without paying. */
async function pay(publishableKey: string, clientSecret: string): Promise<boolean> {
  await initStripe({ publishableKey, merchantIdentifier: 'merchant.com.modtok.app', urlScheme: 'modtok' });
  const { error: initError } = await initPaymentSheet({
    merchantDisplayName: 'ModTok',
    paymentIntentClientSecret: clientSecret,
    returnURL: 'modtok://stripe-redirect',
    allowsDelayedPaymentMethods: false,
    applePay: { merchantCountryCode: 'US' },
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

export async function payClosetSetup(linkId: string): Promise<boolean> {
  const data = await callStyling({ action: 'pay_setup', link_id: linkId }, t('Payment could not start.'));
  const paid = await pay(data.publishable_key, data.client_secret);
  await callStyling({ action: 'confirm', payment_id: data.payment_id }, t('Could not check the payment.'));
  return paid;
}

export async function startMonthlyPlan(linkId: string): Promise<boolean> {
  const data = await callStyling({ action: 'start_monthly', link_id: linkId }, t('Monthly plan could not start.'));
  const paid = await pay(data.publishable_key, data.client_secret);
  if (!paid) {
    // Closed without paying: drop the unpaid plan so it can be started again later.
    await callStyling({ action: 'cancel_monthly', subscription_id: data.subscription_id }, t('Could not cancel.'));
    return false;
  }
  await callStyling({ action: 'confirm', subscription_id: data.subscription_id }, t('Could not check the payment.'));
  return true;
}

export async function cancelMonthlyPlan(subscriptionId: string) {
  return callStyling({ action: 'cancel_monthly', subscription_id: subscriptionId }, t('Could not cancel the plan.'));
}
