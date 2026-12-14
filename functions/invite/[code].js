// GET /invite/<code>: a friend's invite link, as the Invite sheet shows it.
// In the iOS app, Apple sends it straight to the app
// (.well-known/apple-app-site-association), and native-shell.js keeps the
// code and opens sign-up there. Anywhere else it lands here and goes on to
// the link the website already understands, /?invite=<code>.

import { isCodeShaped } from '../_friend-invites.js';

const HTTP_FOUND = 302;

export function onRequestGet({ request, params }) {
  const { origin } = new URL(request.url);
  const code = String(params.code || '');
  return Response.redirect(isCodeShaped(code) ? `${origin}/?invite=${code}` : `${origin}/`, HTTP_FOUND);
}
