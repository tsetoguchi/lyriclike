// POST /api/activity { lookups }
//
// The page sends how many rhyme lookups it counted as it hides, and they are
// added to the signed-in person's row for today (functions/_activity.js).
// Only a number arrives, never a word.

import { recordLookups } from '../_activity.js';
import { readJsonBody } from '../_request.js';
import { jsonError, requireUser } from '../_shared.js';

// Far more than anyone looks up between two hides of the page.
const MAX_LOOKUPS = 1000;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;

function isLookupCount(value) {
  return Number.isInteger(value) && value >= 1 && value <= MAX_LOOKUPS;
}

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const body = await readJsonBody(request);
  if (!body || !isLookupCount(body.lookups)) {
    return jsonError(HTTP_BAD_REQUEST, 'bad_request', `Send { "lookups": 1 to ${MAX_LOOKUPS} }.`);
  }
  await recordLookups(env, request, user.id, body.lookups, Date.now());
  return new Response(null, { status: HTTP_NO_CONTENT });
}
