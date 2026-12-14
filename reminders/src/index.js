// The reminders Worker: a daily cron that first wipes the accounts whose
// 14 days are up (functions/_account-deletion.js), then sends the "your song
// is waiting" emails, then the "write your first line" ones. The work is the
// site's own code, bundled in by wrangler, so the rules live in one place.
import { purgeDueAccounts } from '../../functions/_account-deletion.js';
import { sendDueFirstSongs, sendDueReminders } from '../../functions/_reminders.js';

const HTTP_NOT_FOUND = 404;

// The mail helpers log through writeLog, which reads its request for an IP
// and a platform. A cron has neither, so this stands in with no headers.
function cronContext(env) {
  return { env, request: new Request(env.APP_BASE_URL) };
}

const REQUIRED_SETTINGS = ['RESEND_API_KEY', 'EMAIL_FROM', 'REMINDER_SIGNING_SECRET'];

// Until every secret is set, nobody is claimed as due and no mail is counted.
export async function runReminders(env, now = Date.now()) {
  const missing = REQUIRED_SETTINGS.filter(name => !env[name]);
  if (missing.length > 0) {
    console.log('song reminders skipped, missing', missing.join(', '));
    return { skipped: missing };
  }
  const context = cronContext(env);
  const songs = await sendDueReminders(context, now);
  const firstSongs = await sendDueFirstSongs(context, now);
  const result = { ...songs, firstSongs };
  console.log('song reminders', JSON.stringify(result));
  return result;
}

// Runs whatever mail is set up: a deletion is due on its date even if the
// "your account is deleted" email cannot go out.
export async function runDeletions(env, now = Date.now()) {
  const result = await purgeDueAccounts(cronContext(env), now);
  console.log('account deletions', JSON.stringify(result));
  return result;
}

// A failed wipe must not cost the night's reminder emails.
async function runNightly(env, now) {
  try {
    await runDeletions(env, now);
  } catch (err) {
    console.error('account deletions failed', err);
  }
  await runReminders(env, now);
}

export default {
  fetch() {
    return new Response(null, { status: HTTP_NOT_FOUND });
  },
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runNightly(env, controller.scheduledTime));
  },
};
