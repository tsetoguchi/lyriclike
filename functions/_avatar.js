// The account photo, shown in the account button in place of the first
// letter: a photo the person picked on the account page, or else the picture
// on their Google account. Apple shares no photo, and a password account has
// none until its owner picks one.
//
// Both reads and writes stand alone and swallow a failure, so a database not
// yet migrated (no avatar_url column) still signs people in and still answers
// /api/me. The button then keeps the letter.

const GOOGLE_PHOTO_HOST = /(^|\.)googleusercontent\.com$/;
const MAX_URL_LENGTH = 2048;

// Google's photo link, or null when it isn't one. The page loads it as an
// image, so only an https link on Google's photo host gets through.
export function googlePhotoUrl(picture) {
  if (typeof picture !== 'string' || picture.length > MAX_URL_LENGTH) return null;
  let url;
  try {
    url = new URL(picture);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !GOOGLE_PHOTO_HOST.test(url.hostname)) return null;
  return url.href;
}

// Stored on every Google sign-in, so a changed or removed photo catches up.
export async function saveAvatar(env, userId, avatarUrl) {
  try {
    await env.lyricalmiracle_db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?')
      .bind(avatarUrl, userId).run();
  } catch (err) {
    console.error('avatar save failed', err);
  }
}

// The picked photo, as the page sends it: a JPEG, PNG or WebP data URL. The
// page shrinks it to a small square first, so anything big is refused.
const UPLOAD_PREFIX = /^data:image\/(jpeg|png|webp);base64,/;
const BASE64_BODY = /^[A-Za-z0-9+/]+={0,2}$/;
export const MAX_UPLOAD_CHARS = 200 * 1024;

export function uploadedPhoto(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_UPLOAD_CHARS) return null;
  const prefix = UPLOAD_PREFIX.exec(dataUrl);
  if (!prefix) return null;
  const body = dataUrl.slice(prefix[0].length);
  if (!body || body.length % 4 !== 0 || !BASE64_BODY.test(body)) return null;
  return dataUrl;
}

export async function saveUploadedAvatar(env, userId, dataUrl) {
  await env.lyricalmiracle_db.prepare('UPDATE users SET avatar_upload = ? WHERE id = ?')
    .bind(dataUrl, userId).run();
}

// Back to the Google photo, or the letter when there is none.
export async function removeUploadedAvatar(env, userId) {
  await env.lyricalmiracle_db.prepare('UPDATE users SET avatar_upload = NULL WHERE id = ?')
    .bind(userId).run();
}

// The picked photo first. A database without the avatar_upload column yet
// still hands back the Google photo.
export async function findAvatar(env, userId) {
  const db = env.lyricalmiracle_db;
  try {
    const row = await db.prepare(
      'SELECT COALESCE(avatar_upload, avatar_url) AS photo FROM users WHERE id = ?'
    ).bind(userId).first();
    return (row && row.photo) || null;
  } catch {
    // Not migrated to 0022 yet: fall through to the Google photo alone.
  }
  try {
    const row = await db.prepare('SELECT avatar_url FROM users WHERE id = ?')
      .bind(userId).first();
    return (row && row.avatar_url) || null;
  } catch (err) {
    console.error('avatar read failed', err);
    return null;
  }
}
