import { isCodeShaped } from '../../../_friend-invites.js';
import {
  base64Url, cookieHeader, randomHex, sha256Bytes,
} from '../../../_shared.js';

const OAUTH_COOKIE_MAX_AGE_SECONDS = 600;
const PKCE_VERIFIER_BYTES = 32;
const APP_CLIENT = 'app';
const APP_CHALLENGE_PATTERN = /^[0-9a-f]{64}$/;
// Without it Google signs straight back into the last account used in this
// browser, so someone who signed out could never pick a different one.
const ACCOUNT_PROMPT = 'select_account';

// The app starts Google sign-in in the system browser and sends the hash of a
// secret it keeps. The callback ties its one-time code to that hash, so only
// the app that started the sign-in can finish it. Returns the hash, or null
// for a website sign-in or a request that does not carry a usable one.
function appChallengeFrom(url) {
  if (url.searchParams.get('client') !== APP_CLIENT) return null;
  const challenge = url.searchParams.get('challenge') || '';
  return APP_CHALLENGE_PATTERN.test(challenge) ? challenge : null;
}

export async function onRequestGet({ request, env }) {
  const state = randomHex(16);
  const url = new URL(request.url);

  // PKCE: Google sees only the hash of the verifier now, and the verifier
  // itself at the token exchange. A stolen authorization code is useless
  // without the cookie that only this browser holds.
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(PKCE_VERIFIER_BYTES)));
  const challenge = base64Url(await sha256Bytes(verifier));

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.OAUTH_REDIRECT_URL,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: ACCOUNT_PROMPT,
  });

  const headers = new Headers({
    Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
  });
  const maxAge = OAUTH_COOKIE_MAX_AGE_SECONDS;
  headers.append('Set-Cookie', cookieHeader('oauth_state', state, url, { maxAge }));
  headers.append('Set-Cookie', cookieHeader('oauth_verifier', verifier, url, { maxAge }));
  const appChallenge = appChallengeFrom(url);
  if (appChallenge) {
    headers.append('Set-Cookie', cookieHeader('oauth_app_challenge', appChallenge, url, { maxAge }));
  }
  // The invite the person arrived with, so the account takes it as Google's
  // answer makes it, even when that answer lands in the system browser. A
  // start without one clears it, so an invite left by a sign-in that never
  // finished can't go to the next account made in this browser.
  const invite = url.searchParams.get('invite');
  headers.append('Set-Cookie', isCodeShaped(invite)
    ? cookieHeader('oauth_invite', invite, url, { maxAge })
    : cookieHeader('oauth_invite', '', url, { maxAge: 0 }));

  return new Response(null, { status: 302, headers });
}
