// PUT /api/me/photo { image }
// DELETE /api/me/photo  (drops the picked photo; the Google one, or the letter, comes back)
//
// The photo picked on the account page. The page shrinks it to a small square
// JPEG before it sends it, so the body stays small. The answer is the
// account, with the new photo in avatar_url.

import { describeAccount } from '../../_accounts.js';
import { MAX_UPLOAD_CHARS, removeUploadedAvatar, saveUploadedAvatar, uploadedPhoto } from '../../_avatar.js';
import { HOUR_MS, checkRateLimit, rateLimitedResponse } from '../../_ratelimit.js';
import { jsonError, requireUser } from '../../_shared.js';

const HTTP_BAD_REQUEST = 400;
const CHANGES_PER_HOUR = 30;
// Room for the JSON around the data URL.
const MAX_BODY_CHARS = MAX_UPLOAD_CHARS + 1024;

async function readImage(request) {
  const text = await request.text();
  if (!text || text.length > MAX_BODY_CHARS) return null;
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' ? uploadedPhoto(body.image) : null;
  } catch {
    return null;
  }
}

export async function onRequestPut({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const limit = await checkRateLimit(env, `photo:${user.id}`, CHANGES_PER_HOUR, HOUR_MS);
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterSeconds);

  const photo = await readImage(request);
  if (!photo) return jsonError(HTTP_BAD_REQUEST, 'bad_photo', 'That photo could not be used.');
  await saveUploadedAvatar(env, user.id, photo);
  return Response.json({ user: await describeAccount(env, user.id) });
}

export async function onRequestDelete({ request, env }) {
  const { user, response } = await requireUser(request, env);
  if (response) return response;
  const limit = await checkRateLimit(env, `photo:${user.id}`, CHANGES_PER_HOUR, HOUR_MS);
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterSeconds);

  await removeUploadedAvatar(env, user.id);
  return Response.json({ user: await describeAccount(env, user.id) });
}
