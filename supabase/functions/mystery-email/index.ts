// The daily mystery by email: sign up, confirm, unsubscribe, and the morning send.
// Deploy with --no-verify-jwt (people without an account use it from modtokapp.com/mystery).
//
// It stays OFF (no email is ever sent) until all of these secrets are saved:
//   MYSTERY_EMAIL_ENABLED = true
//   MYSTERY_EMAIL_FROM    = Mod Mystery <mystery@modtokapp.com>   (domain verified in Resend)
//   MYSTERY_EMAIL_ADDRESS = the company's mailing address (required by Canada's anti-spam law)
//   RESEND_API_KEY        = already saved for the problem reports
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { errorResponse, handleCors, jsonResponse } from '../_shared/http.ts';
import {
  answerOf, confirmEmail, CONSENT, dailyEmail, type EmailMessage, type Language, type Look, PAGE,
} from './emails.ts';

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM = Deno.env.get('MYSTERY_EMAIL_FROM') ?? '';
const ADDRESS = Deno.env.get('MYSTERY_EMAIL_ADDRESS') ?? '';
const ENABLED = Deno.env.get('MYSTERY_EMAIL_ENABLED') === 'true' && Boolean(API_KEY && FROM && ADDRESS);
const SELF = `${Deno.env.get('SUPABASE_URL')}/functions/v1/mystery-email`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
const BATCH = 100; // Resend's largest batch
const MAX_CONFIRMATIONS_PER_HOUR = 200;

async function resend(path: string, body: unknown, idempotencyKey?: string) {
  const response = await fetch(`https://api.resend.com/${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Resend ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

const message = (to: string, content: EmailMessage, token: string) => ({
  from: FROM,
  to: [to],
  reply_to: 'info@modtokapp.com',
  ...content,
  headers: {
    'List-Unsubscribe': `<${SELF}?unsubscribe=${token}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  },
});

async function subscribe(input: any) {
  const email = String(input.email ?? '').trim().toLowerCase();
  const language: Language = input.language === 'fr' ? 'fr' : 'en';
  if (email.length > 254 || !EMAIL.test(email)) return errorResponse('Please check your email address.');
  if (input.consent !== true) return errorResponse('Please tick the box to agree.');

  // The same answer whether or not the address is already on the list, so nobody can find out.
  const done = jsonResponse({ ok: true });
  const { data: existing, error } = await db.from('mystery_subscribers').select('*').eq('email', email).maybeSingle();
  if (error) throw error;
  if (existing?.status === 'confirmed') return done;

  const lastSent = existing?.confirm_sent_at ? Date.parse(existing.confirm_sent_at) : 0;
  if (Date.now() - lastSent < 10 * 60 * 1000) return done;
  // Someone who never answers isn't asked again and again. After 30 days they can start over.
  const recent = Date.now() - lastSent < 30 * 24 * 60 * 60 * 1000;
  if (existing && recent && existing.confirm_emails >= 3) return done;

  const { count, error: countError } = await db.from('mystery_subscribers')
    .select('id', { count: 'exact', head: true })
    .gt('confirm_sent_at', new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (countError) throw countError;
  if ((count ?? 0) >= MAX_CONFIRMATIONS_PER_HOUR) return errorResponse('Many people are signing up right now. Please try again in an hour.', 429);

  const now = new Date().toISOString();
  const { data: saved, error: saveError } = await db.from('mystery_subscribers').upsert({
    email,
    language,
    status: 'pending',
    consent_text: CONSENT[language],
    consent_at: now,
    confirm_sent_at: now,
    confirm_emails: recent && existing ? existing.confirm_emails + 1 : 1,
  }, { onConflict: 'email' }).select('token').single();
  if (saveError) throw saveError;

  await resend('emails', message(email, confirmEmail(language, saved.token, ADDRESS), saved.token));
  return done;
}

async function confirm(token: string) {
  const { data, error } = await db.from('mystery_subscribers')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString(), unsubscribed_at: null })
    .eq('token', token).eq('status', 'pending').select('id').maybeSingle();
  if (error) throw error;
  if (data) return jsonResponse({ ok: true });
  // Pressing Confirm twice is fine. An old link after unsubscribing doesn't sign you up again.
  const { data: already } = await db.from('mystery_subscribers').select('status').eq('token', token).maybeSingle();
  return already?.status === 'confirmed' ? jsonResponse({ ok: true }) : errorResponse('This link no longer works. Please sign up again.', 404);
}

async function unsubscribe(token: string) {
  const { error } = await db.from('mystery_subscribers')
    .update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString() })
    .eq('token', token).neq('status', 'unsubscribed');
  if (error) throw error;
  return jsonResponse({ ok: true });
}

/** Called by the schedule. Calling it from anywhere else can't email anyone twice in a day. */
async function sendToday() {
  const hour = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  if (hour < 8) return jsonResponse({ sent: 0, reason: 'Before 8 AM' });

  const { data: day, error: dayError } = await db.rpc('daily_look_today');
  if (dayError) throw dayError;
  const { data: looks, error } = await db.from('daily_looks')
    .select('play_date, kind, image_urls, clue, choices, answer_index, fr')
    .lte('play_date', day).order('play_date', { ascending: false }).limit(2);
  if (error) throw error;
  const [today, previous] = (looks ?? []) as Look[];
  if (!today || today.play_date !== day) return jsonResponse({ sent: 0, reason: 'No mystery today' });

  let sent = 0;
  for (let round = 0; round < 50; round += 1) {
    const { data: people, error: claimError } = await db.rpc('claim_mystery_emails', { day, how_many: BATCH });
    if (claimError) throw claimError;
    if (!people?.length) break;
    try {
      await resend('emails/batch', people.map((person: any) =>
        message(person.email, dailyEmail(person.language, today, previous ? answerOf(previous, person.language) : null, person.token, ADDRESS), person.token)));
      sent += people.length;
    } catch (sendError) {
      // Not sent (for example the plan's daily limit): let the next run try these people again.
      await db.from('mystery_subscribers').update({ last_sent: null }).in('id', people.map((person: any) => person.id));
      throw sendError;
    }
  }
  return jsonResponse({ sent });
}

Deno.serve(async (request) => {
  const cors = handleCors(request);
  if (cors) return cors;
  try {
    // The unsubscribe button that Gmail and Apple Mail show next to the sender.
    const oneClick = new URL(request.url).searchParams.get('unsubscribe') ?? '';
    if (oneClick) {
      if (!UUID.test(oneClick)) return errorResponse('This link no longer works.');
      if (request.method === 'POST') return await unsubscribe(oneClick);
      return Response.redirect(`${PAGE}?unsubscribe=${oneClick}`, 302);
    }
    if (request.method !== 'POST') return errorResponse('Method not allowed', 405);

    const input = await request.json().catch(() => ({}));
    if (input.action === 'status') return jsonResponse({ enabled: ENABLED });
    // Unsubscribing always works, even when sending is switched off.
    if (input.action === 'unsubscribe' || input.action === 'confirm') {
      if (!UUID.test(String(input.token))) return errorResponse('This link no longer works.');
      return input.action === 'confirm' ? await confirm(input.token) : await unsubscribe(input.token);
    }
    if (!ENABLED) return errorResponse('Emails are not switched on yet.', 503);
    if (input.action === 'subscribe') return await subscribe(input);
    if (input.action === 'send') return await sendToday();
    return errorResponse('Unknown action');
  } catch (error) {
    console.error('mystery-email:', error);
    return errorResponse('Something went wrong. Please try again.', 500);
  }
});
