// Sends one ModTok alert to the person's phones through Expo's push service.
// Called by the database (see supabase/v1_2_push_notifications.sql) with { notification_id }.
// It only sends alerts that already exist in the notifications table and haven't been sent,
// so calling it from anywhere else can't send anything new. Deploy with --no-verify-jwt.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  let notificationId = '';
  try {
    notificationId = String((await request.json())?.notification_id ?? '');
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  if (!UUID.test(notificationId)) return new Response('Bad request', { status: 400 });

  // Claim the alert so it is only ever sent once.
  const { data: claimed, error: claimError } = await supabaseAdmin
    .from('notifications')
    .update({ push_sent_at: new Date().toISOString() })
    .eq('id', notificationId)
    .is('push_sent_at', null)
    .gt('created_at', new Date(Date.now() - 10 * 60 * 1000).toISOString())
    .select('id, user_id, type, title, body, data')
    .maybeSingle();
  if (claimError) return new Response(claimError.message, { status: 500 });
  if (!claimed) return new Response('Nothing to send', { status: 200 });

  const [{ data: tokens }, { count: unread }] = await Promise.all([
    supabaseAdmin.from('push_tokens').select('token').eq('user_id', claimed.user_id),
    supabaseAdmin
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', claimed.user_id)
      .is('read_at', null),
  ]);
  if (!tokens?.length) return new Response('No phones', { status: 200 });

  const messages = tokens.map(({ token }) => ({
    to: token,
    title: claimed.title,
    body: claimed.body,
    sound: 'default',
    badge: unread ?? undefined,
    data: { ...(claimed.data ?? {}), notificationId: claimed.id, type: claimed.type },
  }));

  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(messages),
  });
  const result = await response.json().catch(() => null);

  // Forget phones that uninstalled the app or turned alerts off.
  const tickets: any[] = Array.isArray(result?.data) ? result.data : [];
  const stale = tickets
    .map((ticket, index) => (ticket?.details?.error === 'DeviceNotRegistered' ? messages[index].to : null))
    .filter(Boolean);
  if (stale.length) await supabaseAdmin.from('push_tokens').delete().in('token', stale as string[]);

  return new Response(JSON.stringify({ sent: messages.length, removed: stale.length }), {
    status: response.ok ? 200 : 502,
    headers: { 'Content-Type': 'application/json' },
  });
});
