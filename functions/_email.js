// Transactional email through Resend. Every emailed link is built from
// APP_BASE_URL, never from the Host header, which blocks reset-link poisoning.
// Tokens ride in the URL fragment, so they never reach request logs.

import { DAY_MS, checkRateLimit, hitRateLimit, peekRateLimit } from './_ratelimit.js';
import { base64Url, fromBase64Url, jsonError, sha256Hex, writeLog } from './_shared.js';

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 5000;

export const SIGNUP_LINK_HOURS = 24;
export const RESET_LINK_MINUTES = 30;

// Mail per address per day, and a daily budget kept under Resend's free cap
// of 100. Signup, invite, feedback and song reminder mail each have their own
// pool, so abuse that gets past Turnstile, a burst of shares, a flood of
// feedback or a busy reminder day cannot use up the quota that reset mail
// depends on.
const ADDRESS_DAILY_LIMIT = 5;
export const EMAIL_POOL = Object.freeze({
  SIGNUP: 'signup', ACCOUNT: 'account', INVITE: 'invite', FEEDBACK: 'feedback',
  REMINDER: 'reminder',
});
export const POOL_DAILY_LIMIT = Object.freeze({
  signup: 30, account: 30, invite: 20, feedback: 10, reminder: 10,
});

// A pool that reaches this share of its cap emails ALERT_EMAIL, so a busy day
// shows up before mail starts being refused.
const ALERT_FRACTION = 0.7;
const RESEND_DASHBOARD_URL = 'https://resend.com/emails';

const HTTP_SERVICE_UNAVAILABLE = 503;
const POOL_FULL_MESSAGE = Object.freeze({
  signup: "We can't send any more sign-up emails today. Try again tomorrow, " +
    'or continue with Google.',
  account: "We can't send any more account emails today. Try again tomorrow.",
});

// The app's own colors (tokens.css): the desk, its ink and pencil, and the
// amber accent with the tint it lays behind an amber button.
const AMBER = '#e9b45f';
const AMBER_TINT = '#201e1b';
const INK = '#e2e7ef';
const FADED_INK = '#8b96a6';
const PAGE_BACKGROUND = '#0a0d13';
const CARD = '#1c222d';
const RHYME_COLORS = Object.freeze({ A: '#5ad19a' });

// Tao makes LyricLike alone and signs its mail. A reply reaches a real inbox,
// not the noreply address it comes from.
const SIGNATURE = 'Tao from LyricLike';
const REPLY_TO = 'support@lyriclike.com';

// The app's own type: iA Writer Quattro throughout, bold for headings, with
// the same fallbacks as --font-editor (minus system-ui, which mail clients do
// not know). Clients that load web fonts
// (Apple Mail, iOS Mail, Thunderbird) fetch the self-hosted files below; Gmail
// and Outlook ignore @font-face and use the fallbacks.
const FONT_BODY = "'iA Writer Quattro', -apple-system, 'SF Pro Text', 'Helvetica Neue', 'Segoe UI', Arial, sans-serif";

// The app's wordmark, as the public pages' header sets it (Montserrat Bold,
// 22px), on a plate of the app's own dark. The file is drawn at 3x. Gmail's
// dark mode darkens the email but leaves pictures alone, so a logo with
// see-through ground vanishes on one theme or the other; on its own plate it
// reads on both. Gmail's image proxy keeps a picture under its URL for good,
// so bump the version whenever the file changes or old inboxes keep the old
// logo.
const LOGO_PATH = 'assets/wordmark-email.png?v=2';
const LOGO_WIDTH = 131;
const LOGO_HEIGHT = 54;
// The plate's side padding as shown, pulled back so the lettering lines up
// with the text below.
const LOGO_PLATE_INSET = 15;

const FONT_FACES = [
  ['iA Writer Quattro', 400, 'normal', 'iAWriterQuattroS-Regular'],
  ['iA Writer Quattro', 400, 'italic', 'iAWriterQuattroS-Italic'],
  ['iA Writer Quattro', 700, 'normal', 'iAWriterQuattroS-Bold'],
];

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function baseUrl(env) {
  if (!env.APP_BASE_URL) throw new Error('APP_BASE_URL is not set');
  return env.APP_BASE_URL.replace(/\/+$/, '');
}

// `more` adds further key=value pairs after the first, joined with '&'.
function linkTo(env, key, token, more = '') {
  if (!token) return baseUrl(env) + '/';
  return `${baseUrl(env)}/#${key}=${token}` + (more ? `&${more}` : '');
}

function fontFaceRules(env) {
  return FONT_FACES.map(([family, weight, style, file]) =>
    `@font-face{font-family:'${family}';font-weight:${weight};font-style:${style};` +
    `src:url('${baseUrl(env)}/fonts/${file}.woff2') format('woff2');}`).join('\n');
}

// Dark, in the app's own colors. A light email gets repainted by dark-mode
// inboxes (Gmail turned the amber button brown); one that is dark already is
// left close to as sent, and color-scheme says so to the clients that ask.
// The page color sits on a full-width table too, since Gmail drops <body>
// styles. One button, the app's amber pill, with no edge. An optional footer link
// (the invite's stop link) goes in both parts.
// The preheader is the inbox's preview line, the first paragraph unless one is
// given. It is hidden in the email, and the run of zero-width characters after
// it stops inboxes from filling the rest of the line with the heading.
const PREHEADER_PADDING = '&zwnj;&nbsp;'.repeat(60);

function preheaderHtml(preheader) {
  if (!preheader) return '';
  return '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;'
    + `font-size:1px;line-height:1px;mso-hide:all;">${escapeHtml(preheader)}${PREHEADER_PADDING}</div>\n`;
}

// Lines of a song as the app shows them: the count, the words, and the rhyme
// letter right after the last word. A no-break space holds the two together,
// so a line that wraps never leaves its letter alone.
function verseHtml(verse) {
  const rows = verse.map(({ count, words, letter }, i) => {
    const gap = i ? 'padding-top:8px;' : '';
    const cell = `${gap}font-family:${FONT_BODY};font-size:15px;line-height:1.5;vertical-align:top;`;
    return `<tr><td style="${cell}padding-right:12px;color:${FADED_INK};">${count}</td>`
      + `<td style="${cell}color:${INK};">${escapeHtml(words)}&nbsp;`
      + `<b style="color:${RHYME_COLORS[letter]};">${letter}</b></td></tr>`;
  }).join('\n');
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">'
    + `<tr><td bgcolor="${CARD}" style="background:${CARD};border-radius:8px;padding:16px;">\n`
    + `<table role="presentation" cellpadding="0" cellspacing="0" border="0">\n${rows}\n</table></td></tr></table>\n`;
}

function renderEmail(env, {
  heading, paragraphs, verse = [], button, footer, footerLink, preheader = paragraphs[0],
  signature = SIGNATURE,
}) {
  const footerText = footerLink ? `${footer} ${footerLink.label}: ${footerLink.url}` : footer;
  const footerHtml = escapeHtml(footer) + (footerLink
    ? ` <a href="${escapeHtml(footerLink.url)}" style="color:${FADED_INK};">${escapeHtml(footerLink.label)}</a>`
    : '');
  const verseText = verse.map(({ count, words, letter }) => `${count}  ${words}  ${letter}`);
  const text = [
    heading, '', ...paragraphs, '',
    ...(verse.length ? [...verseText, ''] : []),
    `${button.label}: ${button.url}`, '',
    ...(signature ? [signature, ''] : []),
    footerText,
  ].join('\n');
  // Outlook on Windows ignores max-width, so it gets a fixed-width table, and
  // ignores padding on a link, so mso-padding-alt pads the button's cell.
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${escapeHtml(heading)}</title>
<style>
:root{color-scheme:dark;}
${fontFaceRules(env)}
</style></head>
<body style="margin:0;background:${PAGE_BACKGROUND};" bgcolor="${PAGE_BACKGROUND}">
${preheaderHtml(preheader)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE_BACKGROUND}" style="background:${PAGE_BACKGROUND};"><tr><td>
<!--[if mso]><table role="presentation" width="480" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<div style="max-width:480px;margin:0 auto;padding:32px 24px;font-family:${FONT_BODY};color:${INK};">
<p style="margin:0 0 20px -${LOGO_PLATE_INSET}px;"><a href="${escapeHtml(baseUrl(env))}/" style="text-decoration:none;"><img src="${escapeHtml(baseUrl(env))}/${LOGO_PATH}" alt="LyricLike" width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" style="display:block;border:0;width:${LOGO_WIDTH}px;height:${LOGO_HEIGHT}px;font-family:${FONT_BODY};font-weight:700;font-size:20px;color:${INK};"></a></p>
<h1 style="font-family:${FONT_BODY};font-weight:700;font-size:20px;line-height:1.3;margin:0 0 8px;color:${INK};">${escapeHtml(heading)}</h1>
${paragraphs.map(p => `<p style="font-size:17px;line-height:1.5;margin:0 0 12px;color:${INK};">${escapeHtml(p)}</p>`).join('\n')}
${verse.length ? verseHtml(verse) : ''}<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;"><tr><td bgcolor="${AMBER_TINT}" style="background:${AMBER_TINT};border-radius:999px;mso-padding-alt:12px 24px;"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 24px;background:${AMBER_TINT};color:${AMBER};text-decoration:none;border-radius:999px;font-family:${FONT_BODY};font-weight:700;font-size:15px;line-height:20px;">${escapeHtml(button.label)}</a></td></tr></table>
${signature ? `<p style="font-size:17px;line-height:1.5;margin:0 0 24px;color:${INK};">${escapeHtml(signature)}</p>\n` : ''}<p style="font-family:${FONT_BODY};font-size:13px;line-height:1.5;color:${FADED_INK};margin:0;">${footerHtml}</p>
</div>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  return { text, html };
}

// An invite code, when the sign-up came from one, rides in the link too.
function confirmSignupMessage(env, token, invite) {
  return {
    subject: 'Confirm your email for LyricLike',
    ...renderEmail(env, {
      heading: 'Confirm your email',
      paragraphs: [
        'Open the link and enter the password you chose. Then your account is ready.',
        `The link works for ${SIGNUP_LINK_HOURS} hours.`,
      ],
      button: {
        label: 'Confirm email', url: linkTo(env, 'signup_token', token, invite ? `invite=${invite}` : ''),
      },
      footer: "If you didn't sign up, ignore this email. There is no account until you confirm.",
    }),
  };
}

function existingAccountMessage(env) {
  return {
    subject: 'You already have a LyricLike account',
    ...renderEmail(env, {
      heading: 'You already have an account',
      paragraphs: [
        'Someone tried to create a LyricLike account with this address, but it already has one.',
        'If it was you, log in. If you need a new password, choose "Forgot password?" ' +
          'when you log in.',
      ],
      button: { label: 'Go to LyricLike', url: linkTo(env) },
      footer: "If it wasn't you, ignore this email. Your account hasn't changed.",
    }),
  };
}

function resetMessage(env, token) {
  return {
    subject: 'Reset your LyricLike password',
    ...renderEmail(env, {
      heading: 'Reset your password',
      paragraphs: [
        'Open the link to choose a new password.',
        `The link works for ${RESET_LINK_MINUTES} minutes, and only once.`,
      ],
      button: { label: 'Set a new password', url: linkTo(env, 'reset_token', token) },
      footer: "If you didn't ask for this, ignore this email. Your password won't change.",
    }),
  };
}

function setPasswordMessage(env, token) {
  return {
    subject: 'Add a password to your LyricLike account',
    ...renderEmail(env, {
      heading: 'Add a password',
      paragraphs: [
        'Open the link to choose a password. After that, you can log in with ' +
          'your email and password too.',
        `The link works for ${RESET_LINK_MINUTES} minutes, and only once.`,
      ],
      button: { label: 'Choose a password', url: linkTo(env, 'reset_token', token) },
      footer: "If you didn't ask for this, ignore this email. Your account won't change.",
    }),
  };
}

function passwordChangedMessage(env) {
  return {
    subject: 'Your LyricLike password was changed',
    ...renderEmail(env, {
      heading: 'Your password was changed',
      paragraphs: [
        'Someone just set or changed the password on your LyricLike account. Any other ' +
          'devices are now logged out.',
        "If it was you, you don't need to do anything.",
      ],
      button: { label: 'Go to LyricLike', url: linkTo(env) },
      footer: "If it wasn't you, set a new password now. Choose \"Forgot password?\" when you log in.",
    }),
  };
}

// "December 28, 2026", in UTC, the day the nightly run counts in.
export function deletionDateText(deleteAfter) {
  return new Date(deleteAfter).toLocaleDateString('en-US', {
    timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
  });
}

function deletionScheduledMessage(env, deleteAfter) {
  const date = deletionDateText(deleteAfter);
  return {
    subject: `Your LyricLike account will be deleted on ${date}`,
    ...renderEmail(env, {
      heading: `Your account will be deleted on ${date}`,
      paragraphs: [
        'You asked to delete your LyricLike account. Every page in it will be deleted too. ' +
          "After that, you can't get them back.",
        'To keep your account, log in before then. Your pages will still be there.',
      ],
      button: { label: 'Log in to keep it', url: linkTo(env) },
      footer: "If you didn't ask for this, log in now and change your password.",
    }),
  };
}

function accountDeletedMessage(env) {
  return {
    subject: 'Your LyricLike account is deleted',
    ...renderEmail(env, {
      heading: 'Your account is deleted',
      paragraphs: [
        'Your LyricLike account and every page in it are deleted, as you asked.',
        'You can make a new account any time.',
      ],
      button: { label: 'Go to LyricLike', url: linkTo(env) },
      footer: 'This is the last email this account will get.',
    }),
  };
}

const PROVIDER_LABELS = Object.freeze({ google: 'Google', apple: 'Apple' });

function providerAddedMessage(env, token, provider) {
  const label = PROVIDER_LABELS[provider];
  return {
    subject: `${label} was added to your LyricLike account`,
    ...renderEmail(env, {
      heading: `${label} was added to your account`,
      paragraphs: [
        `Someone logged in with ${label} using this address. You can now log in to ` +
          `your LyricLike account with ${label} too.`,
        `If it wasn't you, set a new password now. The link works for ${RESET_LINK_MINUTES} minutes.`,
      ],
      button: { label: 'Set a new password', url: linkTo(env, 'reset_token', token) },
      footer: "If it was you, you don't need to do anything.",
    }),
  };
}

// ── Invites ──

export const INVITE_SENDER_DAILY_LIMIT = 5;
export const INVITE_ADDRESS_DAILY_LIMIT = 2;
const INVITE_TITLE_MAX = 60;
const INVITE_NAME_MAX = 40;
const STOP_LINK_LABEL = 'Stop emails like this.';

// The stop token is "{hash}.{hmac}": the sha256 of the address, signed with
// INVITE_SIGNING_SECRET. It never holds the address, so the one-click URL
// keeps it out of request logs, and nobody can stop mail to someone else.
async function signingKey(env) {
  if (!env.INVITE_SIGNING_SECRET) throw new Error('INVITE_SIGNING_SECRET is not set');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.INVITE_SIGNING_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function inviteStopToken(env, emailNormalized) {
  const hash = await sha256Hex(emailNormalized);
  const signature = await crypto.subtle.sign('HMAC', await signingKey(env), new TextEncoder().encode(hash));
  return `${hash}.${base64Url(new Uint8Array(signature))}`;
}

// Returns the address hash a valid token carries, or null. The compare is
// crypto.subtle.verify, which takes the same time however much matches.
export async function verifyStopToken(env, token) {
  if (typeof token !== 'string' || token.length > 200) return null;
  const match = /^([0-9a-f]{64})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await signingKey(env), fromBase64Url(match[2]),
      new TextEncoder().encode(match[1]));
    return ok ? match[1] : null;
  } catch {
    return null;
  }
}

// Anyone picks their own name and page title, and both go in a subject line.
// One line each, and short, so neither can pass for a message.
function oneLine(text, max) {
  const flat = String(text).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + '…' : flat;
}

export function inviteSenderName(user) {
  return oneLine(user.name || '', INVITE_NAME_MAX) || user.email;
}

// The invited address rides in the link, so the sign-in box can start with
// it: the page opens only for the account with that address. The link is an
// /open/ link, like the song reminder's: on an iPhone with the app it opens
// the app, and anywhere else functions/open/[id].js sends it on to the
// website's /#shared= link with the same to= and signup=.
function sharedPageUrl(env, lyricId, { to, signup }) {
  const signupPart = signup ? 'signup=1&' : '';
  return `${baseUrl(env)}/open/${encodeURIComponent(lyricId)}?${signupPart}`
    + `to=${encodeURIComponent(to.trim())}`;
}

function inviteMessage(env, { to, senderName, title, lyricId, hasAccount, stopUrl }) {
  const sender = oneLine(senderName, INVITE_NAME_MAX);
  const pageTitle = oneLine(title, INVITE_TITLE_MAX) || 'Untitled';
  const stopLink = { label: STOP_LINK_LABEL, url: stopUrl };
  const content = hasAccount
    ? {
      heading: `${sender} shared a page with you`,
      paragraphs: [`${sender} shared "${pageTitle}" with you on LyricLike. You can read and edit it.`],
      button: { label: 'Open page', url: sharedPageUrl(env, lyricId, { to, signup: false }) },
      footer: `You got this because ${sender} shared a page with this address.`,
    }
    : {
      heading: `${sender} shared a page with you`,
      paragraphs: [
        `${sender} wants to write "${pageTitle}" with you on LyricLike.`,
        'Create a free account with this email address to read and edit it.',
      ],
      button: { label: 'Sign up to see it', url: sharedPageUrl(env, lyricId, { to, signup: true }) },
      footer: `You got this because ${sender} shared a page with this address.`,
    };
  return {
    subject: `${sender} shared "${pageTitle}" with you`,
    ...renderEmail(env, { ...content, footerLink: stopLink }),
  };
}

// Invite limits are checked by the share route before it answers, so the
// sender can be told when no mail went. This builds, sends and, from
// `poolCount`, warns the owner when the pool is filling. Both mail apps'
// one-click unsubscribe and the footer link reach the stop route.
export async function sendInviteEmail(
  context, { to, senderName, title, lyricId, hasAccount, poolCount }) {
  try {
    const { env } = context;
    const token = await inviteStopToken(env, to.trim().toLowerCase());
    const oneClickUrl = `${baseUrl(env)}/api/invites/stop?token=${token}`;
    const message = inviteMessage(env, {
      to, senderName, title, lyricId, hasAccount, stopUrl: linkTo(env, 'stop_token', token),
    });
    const headers = {
      'List-Unsubscribe': `<${oneClickUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
    const { ok } = await sendEmail(env, { to, ...message, headers, replyTo: REPLY_TO });
    if (!ok) await logEmailEvent(context, 'email_failed');
    await warnIfPoolFilling(context, EMAIL_POOL.INVITE, poolCount);
  } catch (err) {
    console.error('invite email error', err);
    await logEmailEvent(context, 'email_failed');
  }
}

// ── Song reminders ──

const REMINDER_TITLE_MAX = 60;
const UNTITLED = 'Untitled';
// No full stop: the plain-text part puts a colon and the link after it.
const REMINDER_STOP_LABEL = 'Turn off these reminders';
// The reminder stop token is "{account id}.{hmac}", signed with
// REMINDER_SIGNING_SECRET. The reminders Worker signs it and the site's stop
// route checks it, so both hold that secret. The prefix names what the
// signature is for.
const REMINDER_STOP_PREFIX = 'reminder-stop:';
const REMINDER_TOKEN_PATTERN = /^([A-Za-z0-9-]{1,64})\.([A-Za-z0-9_-]{43})$/;
// Tags on the /open/ link, so the site can count which email was opened
// (sharing.js). Lowercase letters only (functions/open/[id].js).
const FROM_REMINDER = 'reminder';
const FROM_FIRST_SONG = 'firstsong';

async function reminderSigningKey(env) {
  if (!env.REMINDER_SIGNING_SECRET) throw new Error('REMINDER_SIGNING_SECRET is not set');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(env.REMINDER_SIGNING_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signReminderStop(env, userId) {
  const message = new TextEncoder().encode(REMINDER_STOP_PREFIX + userId);
  return crypto.subtle.sign('HMAC', await reminderSigningKey(env), message);
}

export async function reminderStopToken(env, userId) {
  return `${userId}.${base64Url(new Uint8Array(await signReminderStop(env, userId)))}`;
}

// Returns the account id a valid token carries, or null.
export async function verifyReminderStopToken(env, token) {
  if (typeof token !== 'string') return null;
  const match = REMINDER_TOKEN_PATTERN.exec(token);
  if (!match) return null;
  try {
    const message = new TextEncoder().encode(REMINDER_STOP_PREFIX + match[1]);
    const ok = await crypto.subtle.verify('HMAC', await reminderSigningKey(env),
      fromBase64Url(match[2]), message);
    return ok ? match[1] : null;
  } catch {
    return null;
  }
}

// The title only, never a line of the song: the words are private, and this
// mail passes through Resend and the person's mail provider. The button is an
// /open/ link: on an iPhone with the app it opens the app (Universal Links),
// and anywhere else functions/open/[id].js sends it on to the website's
// shared-page link, which also covers a person who is signed out.
function openPageUrl(env, lyricId, from = FROM_REMINDER) {
  return `${baseUrl(env)}/open/${encodeURIComponent(lyricId)}?from=${from}`;
}

function reminderMessage(env, { title, lyricId, stopToken }) {
  const pageTitle = oneLine(title, REMINDER_TITLE_MAX);
  const isUntitled = !pageTitle || pageTitle === UNTITLED;
  const named = isUntitled ? 'your untitled page' : `"${pageTitle}"`;
  const headline = `${isUntitled ? 'Your untitled page' : named} is waiting`;
  return {
    subject: headline,
    ...renderEmail(env, {
      heading: headline,
      paragraphs: [`You last wrote in ${named} a few days ago. Open it to keep going.`],
      button: { label: 'Open page', url: openPageUrl(env, lyricId) },
      footer: 'I send this at most once every two weeks.',
      footerLink: { label: REMINDER_STOP_LABEL, url: linkTo(env, 'reminder_stop', stopToken) },
    }),
  };
}

// Our own words, never a real artist's.
const SAMPLE_VERSE = Object.freeze([
  { count: 8, words: 'I left the porch light on for you', letter: 'A' },
  { count: 8, words: 'The tea is cold, the sky is blue', letter: 'A' },
]);

function firstSongMessage(env, { lyricId, stopToken }) {
  return {
    subject: 'Write the first line of your song',
    ...renderEmail(env, {
      heading: 'Write your first line',
      preheader: 'Pick a word you like and write one line that ends with it.',
      paragraphs: [
        "You started a page on LyricLike but haven't written much on it yet.",
        'Pick a word you like and write one line that ends with it. ' +
          'When you start the next line, LyricLike shows rhymes for that word.',
      ],
      verse: SAMPLE_VERSE,
      button: { label: 'Write a line', url: openPageUrl(env, lyricId, FROM_FIRST_SONG) },
      footer: 'You got this because you started a page. I only send it once.',
      footerLink: { label: REMINDER_STOP_LABEL, url: linkTo(env, 'reminder_stop', stopToken) },
    }),
  };
}

// Counts against the reminder pool and the address like other mail. Returns
// { sent } so the caller records only mail that went out.
async function sendReminderKind(context, { to, userId, buildMessage }) {
  try {
    const { env } = context;
    const { count, skipped } = await claimEmailSlot(env, EMAIL_POOL.REMINDER, to);
    if (skipped) {
      await logEmailEvent(context, emailSkippedEvent(skipped, EMAIL_POOL.REMINDER));
      return { sent: false, isPoolFull: skipped === 'pool' };
    }
    const stopToken = await reminderStopToken(env, userId);
    const headers = {
      'List-Unsubscribe': `<${baseUrl(env)}/api/reminders/stop?token=${stopToken}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
    const { event, ...message } = buildMessage(env, stopToken);
    const { ok } = await sendEmail(env, { to, ...message, headers, replyTo: REPLY_TO });
    await logEmailEvent(context, ok ? event : 'email_failed');
    await warnIfPoolFilling(context, EMAIL_POOL.REMINDER, count);
    return { sent: ok };
  } catch (err) {
    console.error('reminder email error', err);
    await logEmailEvent(context, 'email_failed');
    return { sent: false };
  }
}

export function sendReminderEmail(context, { to, title, lyricId, userId }) {
  return sendReminderKind(context, {
    to, userId,
    buildMessage: (env, stopToken) => ({
      event: 'reminder_sent', ...reminderMessage(env, { title, lyricId, stopToken }),
    }),
  });
}

// The "write your first line" email (functions/_reminders.js picks who).
export function sendFirstSongEmail(context, { to, lyricId, userId }) {
  return sendReminderKind(context, {
    to, userId,
    buildMessage: (env, stopToken) => ({
      event: 'first_song_sent', ...firstSongMessage(env, { lyricId, stopToken }),
    }),
  });
}

function quotaWarningMessage(env, pool, count) {
  const limit = POOL_DAILY_LIMIT[pool];
  return {
    subject: `LyricLike ${pool} email is at ${count} of ${limit} today`,
    ...renderEmail(env, {
      heading: `Today's ${pool} email is filling up`,
      paragraphs: [
        `LyricLike has sent ${count} of today's ${limit} ${pool} emails. After ${limit}, ` +
          'people have to try again tomorrow.',
        'If this keeps happening, upgrade the Resend plan and raise POOL_DAILY_LIMIT ' +
          'in functions/_email.js.',
      ],
      button: { label: 'Open Resend', url: RESEND_DASHBOARD_URL },
      footer: 'Sent at most once a day per pool, because ALERT_EMAIL is set.',
      signature: '',
    }),
  };
}

// A thin adapter: one fetch. Returns { ok } and never throws. `headers` are
// extra mail headers, such as List-Unsubscribe.
export async function sendEmail(env, { to, subject, text, html, headers, replyTo }) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return { ok: false };
  const message = { from: env.EMAIL_FROM, to: [to], subject, text, html };
  if (headers) message.headers = headers;
  if (replyTo) message.reply_to = replyTo;
  try {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (!response.ok) await logRefusal(response);
    return { ok: response.ok };
  } catch (err) {
    console.error('email not sent', err?.name || 'error');
    return { ok: false };
  }
}

// Resend's status and error name, so a refused send says why in the logs.
// Its message can repeat the address, so that part is left out.
async function logRefusal(response) {
  const body = await response.json().catch(() => ({}));
  console.error('email refused', response.status, body?.name || 'unknown');
}

async function logEmailEvent({ env, request }, event) {
  try {
    await writeLog(env, request, { event });
  } catch (err) {
    console.error('log failed', event, err);
  }
}

// The event logged when a mail is skipped. The reason goes in the name,
// because the logs table has no room for more: a full pool is the one to act
// on, a busy address is normal.
export function emailSkippedEvent(reason, pool) {
  return reason === 'pool' ? `email_skipped_pool_${pool}` : 'email_skipped_address';
}

// Counts this send against the address and the pool. Returns { count }, the
// pool's count so far today, or { skipped } naming which one is out of room.
// The address is checked first, so a refused address does not spend the
// pool's budget.
async function claimEmailSlot(env, pool, to) {
  const perAddress = await checkRateLimit(
    env, `email:addr:${await sha256Hex(to.trim().toLowerCase())}`, ADDRESS_DAILY_LIMIT, DAY_MS);
  if (!perAddress.allowed) return { skipped: 'address' };
  const { count } = await hitRateLimit(env, `email:pool:${pool}`, DAY_MS);
  return count <= POOL_DAILY_LIMIT[pool] ? { count } : { skipped: 'pool' };
}

function alertThreshold(pool) {
  return Math.ceil(POOL_DAILY_LIMIT[pool] * ALERT_FRACTION);
}

// The pool counter is atomic, so exactly one send a day lands on the
// threshold: the warning goes out once with no record of having sent it.
async function warnIfPoolFilling(context, pool, count) {
  const alertTo = context.env.ALERT_EMAIL;
  if (count !== alertThreshold(pool) || !alertTo) return;
  const message = quotaWarningMessage(context.env, pool, count);
  const { ok } = await sendEmail(context.env, { to: alertTo, ...message });
  await logEmailEvent(context, ok ? 'email_quota_warning' : 'email_failed');
}

// Applies the limits, builds and sends. Returns a promise that never rejects;
// callers hand it to waitUntil so the response neither waits for the provider
// nor reveals how long it took. A skipped or failed send is logged, so a quota
// or DNS problem shows up.
async function deliverEmail(context, pool, to, build) {
  try {
    const { count, skipped } = await claimEmailSlot(context.env, pool, to);
    if (skipped) {
      await logEmailEvent(context, emailSkippedEvent(skipped, pool));
      return;
    }
    const message = build(context.env);
    const { ok } = await sendEmail(context.env, { to, ...message, replyTo: REPLY_TO });
    if (!ok) await logEmailEvent(context, 'email_failed');
    await warnIfPoolFilling(context, pool, count);
  } catch (err) {
    console.error('email error', err);
    await logEmailEvent(context, 'email_failed');
  }
}

// Checked before a request is accepted, so a person is told the mail cannot
// go out instead of waiting for it. The pool is shared by everyone, so the
// answer says nothing about any one address. Returns a Response, or null
// when the pool has room.
export async function gateEmailPool(env, pool) {
  const { allowed, retryAfterSeconds } = await peekRateLimit(
    env, `email:pool:${pool}`, POOL_DAILY_LIMIT[pool], DAY_MS);
  if (allowed) return null;
  return jsonError(HTTP_SERVICE_UNAVAILABLE, 'email_unavailable', POOL_FULL_MESSAGE[pool],
    { 'Retry-After': String(retryAfterSeconds) });
}

// ── Feedback ──

const FEEDBACK_SUBJECT_MAX = 60;
const VISITOR_SIGNATURE = 'From a visitor who was not signed in.';

// Plain text: it is a note to the owner, not mail a person receives.
function feedbackMessage(message, senderEmail) {
  return {
    subject: `Feedback: ${oneLine(message, FEEDBACK_SUBJECT_MAX)}`,
    text: [message, '', senderEmail ? `From ${senderEmail}.` : VISITOR_SIGNATURE].join('\n'),
  };
}

// Every message goes to the one FEEDBACK_EMAIL inbox, so only the pool is
// counted: the per-address limit would stop it after a handful. A signed-in
// sender is the Reply-To, so answering is one click. Returns { sent } and,
// when today's pool is used up, { isPoolFull }.
export async function sendFeedbackEmail(context, { message, senderEmail }) {
  const { env } = context;
  if (!env.FEEDBACK_EMAIL) return { sent: false };
  const pool = EMAIL_POOL.FEEDBACK;
  const { count } = await hitRateLimit(env, `email:pool:${pool}`, DAY_MS);
  if (count > POOL_DAILY_LIMIT[pool]) {
    await logEmailEvent(context, emailSkippedEvent('pool', pool));
    return { sent: false, isPoolFull: true };
  }
  const { ok } = await sendEmail(env, {
    to: env.FEEDBACK_EMAIL, ...feedbackMessage(message, senderEmail), replyTo: senderEmail,
  });
  await logEmailEvent(context, ok ? 'feedback_sent' : 'email_failed');
  await warnIfPoolFilling(context, pool, count);
  return { sent: ok };
}

export function sendConfirmSignupEmail(context, { to, token, invite }) {
  return deliverEmail(context, EMAIL_POOL.SIGNUP, to, env => confirmSignupMessage(env, token, invite));
}

export function sendExistingAccountEmail(context, { to }) {
  return deliverEmail(context, EMAIL_POOL.SIGNUP, to, env => existingAccountMessage(env));
}

export function sendResetEmail(context, { to, token }) {
  return deliverEmail(context, EMAIL_POOL.ACCOUNT, to, env => resetMessage(env, token));
}

export function sendSetPasswordEmail(context, { to, token }) {
  return deliverEmail(context, EMAIL_POOL.ACCOUNT, to, env => setPasswordMessage(env, token));
}

export function sendPasswordChangedEmail(context, { to }) {
  return deliverEmail(context, EMAIL_POOL.ACCOUNT, to, env => passwordChangedMessage(env));
}

export function sendDeletionScheduledEmail(context, { to, deleteAfter }) {
  return deliverEmail(context, EMAIL_POOL.ACCOUNT, to, env => deletionScheduledMessage(env, deleteAfter));
}

export function sendAccountDeletedEmail(context, { to }) {
  return deliverEmail(context, EMAIL_POOL.ACCOUNT, to, env => accountDeletedMessage(env));
}

export function sendProviderAddedEmail(context, { to, token, provider }) {
  return deliverEmail(context, EMAIL_POOL.ACCOUNT, to, env => providerAddedMessage(env, token, provider));
}
