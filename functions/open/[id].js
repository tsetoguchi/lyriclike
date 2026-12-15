// GET /open/<page>: a page link for emails. In the iOS app, Apple sends it
// straight to the app (.well-known/apple-app-site-association), and
// native-shell.js opens the page there. Anywhere else it lands here and goes
// on to the link the website already understands, /#shared=<page>, which also
// asks a signed-out person to log in first. A share email adds to= (the
// address it was shared with) and signup=1 (no account yet), so the sign-in
// box can start with that address; native-shell.js reads them the same way.

const PAGE_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const FROM_PATTERN = /^[a-z]{1,20}$/;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTTP_FOUND = 302;

// The rest of the shared-page fragment: from=, signup=1 and to=, each only
// when it is what it says.
export function sharedLinkParts(searchParams) {
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const isAddress = Boolean(to) && to.length <= MAX_EMAIL_LENGTH && EMAIL_SHAPE.test(to);
  return (from && FROM_PATTERN.test(from) ? `&from=${from}` : '')
    + (searchParams.get('signup') === '1' ? '&signup=1' : '')
    + (isAddress ? `&to=${encodeURIComponent(to)}` : '');
}

export function onRequestGet({ request, params }) {
  const url = new URL(request.url);
  const id = String(params.id || '');
  if (!PAGE_ID_PATTERN.test(id)) return Response.redirect(`${url.origin}/`, HTTP_FOUND);
  return Response.redirect(`${url.origin}/#shared=${id}${sharedLinkParts(url.searchParams)}`, HTTP_FOUND);
}
