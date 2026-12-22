// The words and look of the mystery emails, in English and French.
export type Language = 'en' | 'fr';
export interface EmailMessage { subject: string; html: string; text: string }
export interface Look {
  play_date: string;
  kind: 'who' | 'when';
  image_urls: string[];
  clue: string | null;
  choices: string[];
  answer_index: number;
  fr: { choices?: string[]; clue?: string } | null;
}

/** Change the game's name here (and GAME_NAME in src/lib/dailyLook.ts, GAME in the website's mystery.html). */
export const GAME = 'Mod Mystery';
export const PAGE = 'https://modtokapp.com/mystery';

/** Kept with each sign-up as proof of consent. The website shows the same words next to the box. */
export const CONSENT: Record<Language, string> = {
  en: `Yes, email me the daily ${GAME} from ModTok (Modtok Technologies Inc.). I can unsubscribe at any time.`,
  fr: `Oui, envoyez-moi chaque jour ${GAME} de ModTok (Modtok Technologies Inc.) par courriel. Je peux me désabonner à tout moment.`,
};

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const answerOf = (look: Look, language: Language) =>
  (language === 'fr' && look.fr?.choices?.[look.answer_index]) || look.choices[look.answer_index];

const button = (label: string, url: string) =>
  `<p style="margin:26px 0"><a href="${url}" style="background:#1A1A1A;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:999px;display:inline-block">${label}</a></p>`;

function layout(language: Language, body: string, footer: string) {
  return `<!doctype html><html lang="${language}"><body style="margin:0;background:#F5F0EB;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#1A1A1A;font-size:16px;line-height:1.5">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:18px;padding:28px;text-align:center">
<img src="https://modtokapp.com/images/logo.png" alt="ModTok" width="110" style="display:block;margin:0 auto 18px">
${body}
</div>
<div style="max-width:520px;margin:16px auto 0;text-align:center;color:#6B6560;font-size:12px;line-height:1.6">${footer}</div>
</body></html>`;
}

export function confirmEmail(language: Language, token: string, address: string): EmailMessage {
  const url = `${PAGE}?confirm=${token}`;
  const fr = language === 'fr';
  const subject = fr ? `Confirmez votre inscription à ${GAME}` : `Confirm your ${GAME} sign-up`;
  const text = fr
    ? `Touchez le bouton pour recevoir ${GAME} chaque matin. Si vous n’avez rien demandé, ignorez ce courriel : vous ne recevrez rien d’autre.`
    : `Tap the button to get ${GAME} every morning. If you didn’t ask for this, ignore this email and you won’t get anything else.`;
  const sender = `ModTok, Modtok Technologies Inc., ${address} · info@modtokapp.com`;
  return {
    subject,
    html: layout(language, `<h1 style="font-size:24px;margin:0 0 10px">${subject}</h1><p style="margin:0">${text}</p>${button(fr ? 'Confirmer' : 'Confirm', url)}`, escape(sender)),
    text: `${text}\n\n${url}\n\n${sender}`,
  };
}

export function dailyEmail(language: Language, look: Look, yesterday: string | null, token: string, address: string): EmailMessage {
  const fr = language === 'fr';
  const question = look.kind === 'when'
    ? (fr ? 'Devinez de quand ça date ?' : 'Guess when this was worn?')
    : (fr ? 'Devinez qui l’a porté ?' : 'Guess who wore this?');
  const clue = (fr && look.fr?.clue) || look.clue;
  const last = yesterday ? (fr ? `La réponse d’hier : ${yesterday}` : `The last answer: ${yesterday}`) : '';
  const stop = `${PAGE}?unsubscribe=${token}`;
  const sender = `ModTok, Modtok Technologies Inc., ${address} · info@modtokapp.com`;
  const why = fr ? `Vous recevez ce courriel parce que vous vous êtes inscrit(e) à ${GAME}.` : `You get this email because you signed up for ${GAME}.`;
  const pictures = look.image_urls.slice(0, 3)
    .map((url) => `<img src="${escape(url)}" alt="" width="148" style="width:31%;height:auto;border-radius:10px;margin:0 1%;vertical-align:middle">`).join('');
  return {
    subject: `${GAME}: ${question}`,
    html: layout(
      language,
      `<p style="margin:0;color:#C45A52;font-weight:700;font-size:13px;letter-spacing:1px">${GAME.toUpperCase()}</p>
<h1 style="font-size:26px;margin:4px 0 18px">${question}</h1><div>${pictures}</div>
${clue ? `<p style="margin:18px 0 0"><b>${fr ? 'Indice :' : 'Clue:'}</b> ${escape(clue)}</p>` : ''}
${button(fr ? 'Jouer' : 'Play', PAGE)}
${last ? `<p style="margin:0;color:#6B6560">${escape(last)}</p>` : ''}`,
      `${why}<br>${escape(sender)}<br><a href="${stop}" style="color:#6B6560">${fr ? 'Se désabonner' : 'Unsubscribe'}</a>`,
    ),
    text: [question, clue ?? '', `${fr ? 'Jouer' : 'Play'}: ${PAGE}`, last, '', why, sender, `${fr ? 'Se désabonner' : 'Unsubscribe'}: ${stop}`].filter((line, i) => line || i === 4).join('\n'),
  };
}
