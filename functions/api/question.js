// POST /api/question { status, question }
//
// Marks the one-time question (question-card.js) as asked: closed when the X
// is tapped, answered on Send. The answer itself goes by email through
// /api/feedback and is not kept. The page says which question it showed (the
// one /api/me picked), so the record matches what was asked even if the save
// count moved since; anything else falls back to the server's pick. Only the
// first write is kept: the question is asked once.

import { QUESTIONS, QUESTION_STATUSES, pickQuestion } from '../_accounts.js';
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
  const question = QUESTIONS.includes(body.question) ? body.question : await pickQuestion(env, user.id);
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO question_answers (user_id, question, status, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(user.id, question, body.status, Date.now()).run();
  return new Response(null, { status: HTTP_NO_CONTENT });
}
