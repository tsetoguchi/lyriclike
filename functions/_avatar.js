// The account photo: the picture on the person's Google account, shown in the
// account button in place of their first letter. Only Google sends one; Apple
// shares no photo, and a password account has none.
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

export async function findAvatar(env, userId) {
  try {
    const row = await env.lyricalmiracle_db.prepare('SELECT avatar_url FROM users WHERE id = ?')
      .bind(userId).first();
    return (row && row.avatar_url) || null;
  } catch (err) {
    console.error('avatar read failed', err);
    return null;
  }
}
