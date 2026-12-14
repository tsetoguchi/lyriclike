// POST /api/welcome { answer }
//
// The answer to "What brings you to LyricLike?" (welcome-question.js). Only
// the first answer is kept: the question is asked once.

import { WELCOME_ANSWERS } from '../_accounts.js';
import { readJsonBody } from '../_request.js';
import { jsonError, requireUser } from '../_shared.js';

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const body = await readJsonBody(request);
  if (!body || !WELCOME_ANSWERS.includes(body.answer)) {
    return jsonError(HTTP_BAD_REQUEST, 'bad_request', `Send { "answer": one of ${WELCOME_ANSWERS.join(', ')} }.`);
  }
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO welcome_answers (user_id, answer, answered_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(user.id, body.answer, Date.now()).run();
  return new Response(null, { status: HTTP_NO_CONTENT });
}
