// POST /api/question { status }
//
// Marks the one-time question (question-card.js) as asked: closed when the X
// is tapped, answered on Send. The answer itself goes by email through
// /api/feedback and is not kept. The server picks which question it was; the
// page never says. Only the first write is kept: the question is asked once.

import { QUESTION_STATUSES, pickQuestion } from '../_accounts.js';
import { readJsonBody } from '../_request.js';
import { jsonError, requireUser } from '../_shared.js';

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const body = await readJsonBody(request);
  if (!body || !QUESTION_STATUSES.includes(body.status)) {
    return jsonError(HTTP_BAD_REQUEST, 'bad_request', `Send { "status": one of ${QUESTION_STATUSES.join(', ')} }.`);
  }
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO question_answers (user_id, question, status, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(user.id, await pickQuestion(env, user.id), body.status, Date.now()).run();
  return new Response(null, { status: HTTP_NO_CONTENT });
}
