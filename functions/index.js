// GET /: the app's own page, served as the static file. One change: on a
// visit from a friend's invite link, Safari's App Store banner (the
// apple-itunes-app tag in index.html) is left out until the visitor has an
// account here. The app, freshly installed from that banner, never hears of
// the invite, so the banner would lose it. Safari reads the tag only from the
// HTML as it arrives, so a script can't take it out; it has to go here.

import { parseCookies } from './_shared.js';

const INVITE_PARAM = 'invite';
// Set on the invite visit, so the banner stays away on the visitor's next
// pages too, until they sign in. A day, as long as the browser keeps the
// code (friend-invite.js).
export const HOLD_COOKIE = 'invite_hold';
const HOLD_SECONDS = 24 * 60 * 60;
const SESSION_COOKIE = 'sid';
const BANNER_SELECTOR = 'meta[name="apple-itunes-app"]';

// Whether this visit leaves the banner out, and whether it starts the hold.
export function bannerHold(url, cookies) {
  const isInviteVisit = url.searchParams.has(INVITE_PARAM);
  const isSignedIn = Boolean(cookies[SESSION_COOKIE]);
  return {
    isHeld: isInviteVisit || (Boolean(cookies[HOLD_COOKIE]) && !isSignedIn),
    startsHold: isInviteVisit && !isSignedIn,
  };
}

export function holdCookie(url) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${HOLD_COOKIE}=1; HttpOnly${secure}; SameSite=Lax; Max-Age=${HOLD_SECONDS}; Path=/`;
}

// Every other visit gets the file untouched.
export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const { isHeld, startsHold } = bannerHold(url, parseCookies(context.request));
  const page = await context.next();
  const isHtml = (page.headers.get('Content-Type') || '').startsWith('text/html');
  if (!isHeld || !page.ok || !isHtml) return page;

  const held = new HTMLRewriter()
    .on(BANNER_SELECTOR, { element: tag => tag.remove() })
    .transform(page);
  const response = new Response(held.body, held);
  // A different body from the file's, so the file's validators don't fit it.
  response.headers.delete('ETag');
  response.headers.delete('Last-Modified');
  response.headers.set('Cache-Control', 'private, no-store');
  if (startsHold) response.headers.append('Set-Cookie', holdCookie(url));
  return response;
}
