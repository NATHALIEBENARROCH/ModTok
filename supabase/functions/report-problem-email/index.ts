// Emails each new "Report a problem" to the ModTok team (info@modtokapp.com by default).
// Called by the database (see supabase/v1_10_report_problem_email.sql) with { report_id }.
// It only emails reports that already exist and haven't been emailed yet, always to the
// team address, so calling it from anywhere else can't send anything new. Deploy with --no-verify-jwt.
// Secrets: RESEND_API_KEY (required), REPORT_EMAIL_TO (optional), REPORT_EMAIL_FROM (optional).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const TO = Deno.env.get('REPORT_EMAIL_TO') || 'info@modtokapp.com';
// resend.dev works with no domain setup, but only sends to the email the Resend account was made with.
const FROM = Deno.env.get('REPORT_EMAIL_FROM') || 'ModTok Reports <onboarding@resend.dev>';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  let reportId = '';
  try {
    reportId = String((await request.json())?.report_id ?? '');
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  if (!UUID.test(reportId)) return new Response('Bad request', { status: 400 });

  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return new Response('RESEND_API_KEY is not set', { status: 500 });

  // Claim the report so it is only ever emailed once.
  const { data: report, error: claimError } = await supabaseAdmin
    .from('problem_reports')
    .update({ emailed_at: new Date().toISOString() })
    .eq('id', reportId)
    .is('emailed_at', null)
    .gt('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
    .select('id, user_id, message, screenshot_url, app_version, device, created_at')
    .maybeSingle();
  if (claimError) return new Response(claimError.message, { status: 500 });
  if (!report) return new Response('Nothing to send', { status: 200 });

  const [{ data: userData }, { data: profile }] = await Promise.all([
    supabaseAdmin.auth.admin.getUserById(report.user_id),
    supabaseAdmin.from('profiles').select('display_name, username').eq('id', report.user_id).maybeSingle(),
  ]);
  const email = userData?.user?.email ?? '';
  const name =
    profile?.display_name?.trim() || (profile?.username ? `@${String(profile.username).replace(/^@/, '')}` : '') || 'Someone';
  const when = new Date(report.created_at).toLocaleString('en-CA', { timeZone: 'America/Toronto' });

  const rows: [string, string][] = [
    ['From', email ? `${name} (${email})` : name],
    ['When', `${when} (Montreal time)`],
    ['App version', report.app_version ?? ''],
    ['Phone', report.device ?? ''],
  ];
  const screenshot = report.screenshot_url
    ? `<p><a href="${escape(report.screenshot_url)}">Open the screenshot</a></p>`
    : '<p>No screenshot.</p>';
  const html = `
    <h2>New problem report</h2>
    <p style="white-space:pre-wrap;font-size:16px">${escape(report.message)}</p>
    ${screenshot}
    <table cellpadding="4">${rows
      .map(([label, value]) => `<tr><td><b>${label}</b></td><td>${escape(value)}</td></tr>`)
      .join('')}</table>
    <p style="color:#888">Report id ${report.id}. Reply to this email to answer ${escape(name)}.</p>`;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from: FROM,
      to: [TO],
      subject: `ModTok problem report from ${name}`,
      html,
      text: `${report.message}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join('\n')}\n${report.screenshot_url ?? ''}`,
      ...(email ? { reply_to: email } : {}),
    }),
  });

  if (!response.ok) {
    // Let it be tried again (for example once the key is fixed).
    await supabaseAdmin.from('problem_reports').update({ emailed_at: null }).eq('id', report.id);
    return new Response(await response.text(), { status: 502 });
  }
  return new Response(JSON.stringify({ emailed: TO }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
