// POST /api/question { status, question }
//
// shown counts the card opening (question-card.js) and leaves the question due.
// closed (the X) and answered (Send) mark it as asked, and only the first of
// those is kept: the question is asked once. The answer itself goes by email
// through /api/feedback and is not kept. The page says which question it
// showed (the one /api/me picked), so the record matches what was asked even
// if the save count moved since; anything else falls back to the server's pick.

import { QUESTIONS, QUESTION_SHOWN, QUESTION_STATUSES, pickQuestion } from '../_accounts.js';
import { readJsonBody } from '../_request.js';
import { jsonError, requireUser } from '../_shared.js';

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const STATUSES = Object.freeze([QUESTION_SHOWN, ...QUESTION_STATUSES]);

function countView(env, userId, question, now) {
  return env.lyricalmiracle_db.prepare(
    'INSERT INTO question_views (user_id, question, first_shown_at, last_shown_at) VALUES (?, ?, ?, ?) ' +
    'ON CONFLICT (user_id) DO UPDATE SET views = views + 1, ' +
    'question = excluded.question, last_shown_at = excluded.last_shown_at'
  ).bind(userId, question, now, now).run();
}

function markAsked(env, userId, question, status, now) {
  return env.lyricalmiracle_db.prepare(
    'INSERT INTO question_answers (user_id, question, status, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING'
  ).bind(userId, question, status, now).run();
}

export async function onRequestPost({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const body = await readJsonBody(request);
  if (!body || !STATUSES.includes(body.status)) {
    return jsonError(HTTP_BAD_REQUEST, 'bad_request', `Send { "status": one of ${STATUSES.join(', ')} }.`);
  }
  const question = QUESTIONS.includes(body.question) ? body.question : await pickQuestion(env, user.id);
  const now = Date.now();
  if (body.status === QUESTION_SHOWN) await countView(env, user.id, question, now);
  else await markAsked(env, user.id, question, body.status, now);
  return new Response(null, { status: HTTP_NO_CONTENT });
}
