// The "your song is waiting" email and the "write your first line" one: who
// is due, what the email says, the daily run in the reminders Worker, and the
// two ways to turn them off.
//
//   node --test test/server/song-reminders.test.mjs

import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { reminderStopToken } from '../../functions/_email.js';
import {
  findDueFirstSongs, findDueReminders, hasRealWriting, isHeldOut,
} from '../../functions/_reminders.js';
import * as account from '../../functions/api/account.js';
import * as remindersSetting from '../../functions/api/me/reminders.js';
import * as stop from '../../functions/api/reminders/stop.js';
import { runReminders } from '../../reminders/src/index.js';
import {
  addGoogleUser, addSession, BASE_URL, makeEnv, post, query, stubServices,
} from '../support/auth-harness.mjs';
import { purgeAfterGrace } from '../support/account-purge.mjs';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const NOW = 1_800_000_000_000;
const SONG = 'one line\ntwo line\nthree line\nfour line';
const SECRET_WORDS = 'four line';
// Ann's id lands in the emailed group, Hal's in the held-back one.
const ANN = { id: 'ann-1', email: 'ann@example.com', token: 'ann-token' };
const HAL = { id: 'user-1', email: 'hal@example.com' };
const REMINDER_SETTINGS = {
  REMINDER_SIGNING_SECRET: 'reminder-secret-not-a-secret',
};

let env;
let services;

async function addSong(userId, { id = 'song-1', title = 'Midnight Drive', body = SONG,
  updatedAt = NOW - 80 * HOUR_MS } = {}) {
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO lyrics (id, user_id, title, body, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, userId, title, body, updatedAt, 1).run();
}

async function addVisit(userId, at) {
  await env.lyricalmiracle_db.prepare(
    "INSERT INTO logs (id, user_id, event, created_at) VALUES (?, ?, 'app_open', ?)"
  ).bind(`visit-${at}`, userId, at).run();
}

// The song reminder's counts, without the first-song email's.
function songCounts({ due, sent, held }) {
  return { due, sent, held };
}

async function dueIds() {
  return (await findDueReminders(env, NOW)).map(row => row.user_id);
}

beforeEach(async () => {
  env = makeEnv(REMINDER_SETTINGS);
  services = stubServices();
  await addGoogleUser(env, { id: ANN.id, email: ANN.email });
  await addSession(env, ANN.id, ANN.token);
});

afterEach(() => services.restore());

describe('who is due a reminder', () => {
  it('a song last saved 3 days ago, with no visit since', async () => {
    await addSong(ANN.id);
    assert.deepEqual(await dueIds(), [ANN.id]);
  });

  it('not a song saved under 3 days or over 4 days ago', async () => {
    await addSong(ANN.id, { updatedAt: NOW - 70 * HOUR_MS });
    assert.deepEqual(await dueIds(), []);
    await env.lyricalmiracle_db.prepare('UPDATE lyrics SET updated_at = ?')
      .bind(NOW - 100 * HOUR_MS).run();
    assert.deepEqual(await dueIds(), []);
  });

  it('only the newest song counts, so an older idle one sends nothing', async () => {
    await addSong(ANN.id, { id: 'old', updatedAt: NOW - 80 * HOUR_MS });
    await addSong(ANN.id, { id: 'new', updatedAt: NOW - HOUR_MS });
    assert.deepEqual(await dueIds(), []);
  });

  it('not after a visit since the save', async () => {
    await addSong(ANN.id);
    await addVisit(ANN.id, NOW - 10 * HOUR_MS);
    assert.deepEqual(await dueIds(), []);
  });

  it('a visit before the save does not count', async () => {
    await addSong(ANN.id);
    await addVisit(ANN.id, NOW - 90 * HOUR_MS);
    assert.deepEqual(await dueIds(), [ANN.id]);
  });

  it('not for an account that turned them off', async () => {
    await addSong(ANN.id);
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO reminder_opt_outs (user_id, created_at) VALUES (?, ?)'
    ).bind(ANN.id, 1).run();
    assert.deepEqual(await dueIds(), []);
  });

  it('not within 14 days of the last one', async () => {
    await addSong(ANN.id);
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO reminder_emails (user_id, lyric_id, sent_at) VALUES (?, ?, ?)'
    ).bind(ANN.id, 'other', NOW - 13 * DAY_MS).run();
    assert.deepEqual(await dueIds(), []);
  });

  it('not in an account\'s first day', async () => {
    await env.lyricalmiracle_db.prepare('UPDATE users SET created_at = ?')
      .bind(NOW - HOUR_MS).run();
    await addSong(ANN.id);
    assert.deepEqual(await dueIds(), []);
  });

  it('only real writing: 4 lines or more, and not the sample verse', () => {
    assert.equal(hasRealWriting(SONG), true);
    assert.equal(hasRealWriting('one\n\ntwo\n  \nthree'), false);
    assert.equal(hasRealWriting(`(This is a sample verse.)\n${SONG}`), false);
    assert.equal(hasRealWriting(`(Words in brackets don't count.)\n${SONG}`), false);
    assert.equal(hasRealWriting(''), false);
  });
});

describe('the daily run', () => {
  it('sends one email with the title and never the words', async () => {
    await addSong(ANN.id);
    assert.deepEqual(songCounts(await runReminders(env, NOW)), { due: 1, sent: 1, held: 0 });
    const [mail] = services.mail;
    assert.deepEqual(mail.to, [ANN.email]);
    assert.equal(mail.subject, 'Your song "Midnight Drive" is waiting');
    assert.ok(mail.text.includes('https://lyriclike.com/open/song-1?from=reminder'));
    assert.match(mail.text, /#reminder_stop=ann-1\./);
    assert.ok(!mail.text.includes(SECRET_WORDS));
    assert.ok(!mail.html.includes(SECRET_WORDS));
    assert.match(mail.headers['List-Unsubscribe'], /\/api\/reminders\/stop\?token=ann-1\./);
    assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  });

  it('names an untitled song as such', async () => {
    await addSong(ANN.id, { title: 'Untitled' });
    await runReminders(env, NOW);
    assert.equal(services.mail[0].subject, 'Your untitled song is waiting');
  });

  it('records the send, so a second run the same day sends nothing', async () => {
    await addSong(ANN.id);
    await runReminders(env, NOW);
    assert.deepEqual(songCounts(await runReminders(env, NOW + HOUR_MS)), { due: 0, sent: 0, held: 0 });
    assert.equal(services.mail.length, 1);
    const [row] = await query(env, 'SELECT lyric_id, sent_at FROM reminder_emails');
    assert.deepEqual({ ...row }, { lyric_id: 'song-1', sent_at: NOW });
  });

  it('a failed send is not recorded, so it can go out another day', async () => {
    await addSong(ANN.id);
    services.mailDown = true;
    assert.deepEqual(songCounts(await runReminders(env, NOW)), { due: 1, sent: 0, held: 0 });
    assert.deepEqual(await query(env, 'SELECT * FROM reminder_emails'), []);
  });

  it('does nothing until every secret is set', async () => {
    await addSong(ANN.id);
    const result = await runReminders({ ...env, REMINDER_SIGNING_SECRET: '' }, NOW);
    assert.deepEqual(result, { skipped: ['REMINDER_SIGNING_SECRET'] });
    assert.equal(services.mail.length, 0);
  });
});

describe('the holdout', () => {
  it('puts about one in five accounts in the held-back group, the same each time', async () => {
    let heldCount = 0;
    for (let i = 0; i < 1000; i += 1) {
      if (await isHeldOut(`account-${i}`)) heldCount += 1;
    }
    assert.ok(heldCount > 160 && heldCount < 240, `${heldCount} of 1000 held`);
    assert.equal(await isHeldOut(HAL.id), true);
    assert.equal(await isHeldOut(HAL.id), true);
    assert.equal(await isHeldOut(ANN.id), false);
  });

  it('a held-back account gets no email and is written down instead', async () => {
    await addGoogleUser(env, { id: HAL.id, email: HAL.email });
    await addSong(ANN.id);
    await addSong(HAL.id, { id: 'song-2' });
    assert.deepEqual(songCounts(await runReminders(env, NOW)), { due: 2, sent: 1, held: 1 });
    assert.deepEqual(services.mail.map(mail => mail.to[0]), [ANN.email]);
    const holds = await query(env, 'SELECT user_id, lyric_id, held_at FROM reminder_holds');
    assert.deepEqual(holds.map(row => ({ ...row })),
      [{ user_id: HAL.id, lyric_id: 'song-2', held_at: NOW }]);
    const sends = await query(env, 'SELECT user_id FROM reminder_emails');
    assert.deepEqual(sends.map(row => row.user_id), [ANN.id]);
  });

  it('a held-back account is not picked again for 14 days', async () => {
    await addGoogleUser(env, { id: HAL.id, email: HAL.email });
    await addSong(HAL.id, { id: 'song-2' });
    await runReminders(env, NOW);
    assert.deepEqual(songCounts(await runReminders(env, NOW + HOUR_MS)), { due: 0, sent: 0, held: 0 });
  });
});

describe('turning reminders off', () => {
  it('the emailed link turns them off for that account', async () => {
    const token = await reminderStopToken(env, ANN.id);
    const response = await post(stop, env, '/api/reminders/stop', { token });
    assert.equal(response.status, 200);
    assert.equal((await query(env, 'SELECT user_id FROM reminder_opt_outs'))[0].user_id, ANN.id);
  });

  it('a mail app\'s one-click POST with ?token= works too', async () => {
    const token = await reminderStopToken(env, ANN.id);
    const response = await post(stop, env, `/api/reminders/stop?token=${token}`,
      'List-Unsubscribe=One-Click',
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(response.status, 200);
    assert.equal((await query(env, 'SELECT * FROM reminder_opt_outs')).length, 1);
  });

  it('a forged token answers the same and changes nothing', async () => {
    const response = await post(stop, env, '/api/reminders/stop', { token: `${ANN.id}.${'A'.repeat(43)}` });
    assert.equal(response.status, 200);
    assert.deepEqual(await query(env, 'SELECT * FROM reminder_opt_outs'), []);
  });

  it('the account menu switch turns them off and on, and the account says so', async () => {
    // post() calls onRequestPost, so the PUT handler stands in under that name.
    const handler = { onRequestPost: remindersSetting.onRequestPut };
    const send = on => post(handler, env, '/api/me/reminders', { on },
      { method: 'PUT', cookie: `sid=${ANN.token}` });
    const off = await (await send(false)).json();
    assert.equal(off.user.reminders_on, false);
    const on = await (await send(true)).json();
    assert.equal(on.user.reminders_on, true);
  });

  it('the switch refuses a body without a true or false', async () => {
    const handler = { onRequestPost: remindersSetting.onRequestPut };
    const response = await post(handler, env, '/api/me/reminders', { on: 'yes' },
      { method: 'PUT', cookie: `sid=${ANN.token}` });
    assert.equal(response.status, 400);
  });
});

describe('deleting the account', () => {
  it('takes its reminder rows with it', async () => {
    await addSong(ANN.id);
    await runReminders(env, NOW);
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO reminder_opt_outs (user_id, created_at) VALUES (?, ?)'
    ).bind(ANN.id, 1).run();
    const request = new Request(`${BASE_URL}/api/account`, {
      method: 'DELETE', headers: { Cookie: `sid=${ANN.token}` },
    });
    const response = await account.onRequestDelete({ request, env, waitUntil: () => {} });
    assert.equal(response.status, 200);
    await purgeAfterGrace(env);
    assert.deepEqual(await query(env, 'SELECT * FROM reminder_emails'), []);
    assert.deepEqual(await query(env, 'SELECT * FROM reminder_opt_outs'), []);
  });

  it('takes its held-back row with it too', async () => {
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO reminder_holds (user_id, lyric_id, held_at) VALUES (?, ?, ?)'
    ).bind(ANN.id, 'song-1', 1).run();
    const request = new Request(`${BASE_URL}/api/account`, {
      method: 'DELETE', headers: { Cookie: `sid=${ANN.token}` },
    });
    await account.onRequestDelete({ request, env, waitUntil: () => {} });
    await purgeAfterGrace(env);
    assert.deepEqual(await query(env, 'SELECT * FROM reminder_holds'), []);
  });
});

describe('the first-song email', () => {
  const SIGNED_UP = NOW - 50 * HOUR_MS;

  async function setSignUp(userId, at) {
    await env.lyricalmiracle_db.prepare('UPDATE users SET created_at = ? WHERE id = ?')
      .bind(at, userId).run();
  }

  async function firstSongIds() {
    return (await findDueFirstSongs(env, NOW)).map(row => row.user_id);
  }

  beforeEach(() => setSignUp(ANN.id, SIGNED_UP));

  it('an account from 2 days ago with a near-empty page and no visit since', async () => {
    await addSong(ANN.id, { body: 'just one line', updatedAt: SIGNED_UP + HOUR_MS });
    assert.deepEqual(await firstSongIds(), [ANN.id]);
  });

  it('not for an account under 2 days or over 3 days old', async () => {
    await addSong(ANN.id, { body: '' });
    await setSignUp(ANN.id, NOW - 40 * HOUR_MS);
    assert.deepEqual(await firstSongIds(), []);
    await setSignUp(ANN.id, NOW - 80 * HOUR_MS);
    assert.deepEqual(await firstSongIds(), []);
  });

  it('an account with no page gets an empty one, and the email opens it', async () => {
    assert.deepEqual(await firstSongIds(), [ANN.id]);
    const result = await runReminders(env, NOW);
    assert.deepEqual(result.firstSongs, { due: 1, sent: 1, held: 0 });
    const pages = await query(env, 'SELECT id, title, body, revision FROM lyrics WHERE user_id = ?', ANN.id);
    assert.equal(pages.length, 1);
    assert.deepEqual({ title: pages[0].title, body: pages[0].body, revision: pages[0].revision },
      { title: 'Untitled', body: '', revision: 0 });
    assert.ok(services.mail[0].text.includes(`/open/${pages[0].id}?from=firstsong`));
    const [row] = await query(env, 'SELECT lyric_id FROM first_song_emails');
    assert.equal(row.lyric_id, pages[0].id);
  });

  it('no page is left behind when the email fails', async () => {
    services.mailDown = true;
    const result = await runReminders(env, NOW);
    assert.deepEqual(result.firstSongs, { due: 1, sent: 0, held: 0 });
    assert.deepEqual(await query(env, 'SELECT * FROM lyrics'), []);
    assert.deepEqual(await query(env, 'SELECT * FROM first_song_emails'), []);
  });

  it('a held-back account with no page gets no page either', async () => {
    await addGoogleUser(env, { id: HAL.id, email: HAL.email });
    await setSignUp(HAL.id, SIGNED_UP);
    // Too new for the email, so only Hal is looked at.
    await setSignUp(ANN.id, NOW - HOUR_MS);
    const result = await runReminders(env, NOW);
    assert.deepEqual(result.firstSongs, { due: 1, sent: 0, held: 1 });
    assert.deepEqual(await query(env, 'SELECT * FROM lyrics'), []);
    const [row] = await query(env, 'SELECT lyric_id, held FROM first_song_emails');
    assert.deepEqual({ ...row }, { lyric_id: '', held: 1 });
  });

  it('not when any page has real writing on it', async () => {
    await addSong(ANN.id, { id: 'old', body: SONG, updatedAt: SIGNED_UP + HOUR_MS });
    await addSong(ANN.id, { id: 'new', body: '', updatedAt: SIGNED_UP + 2 * HOUR_MS });
    assert.deepEqual(await firstSongIds(), []);
  });

  it('the sample verse is not real writing', async () => {
    await addSong(ANN.id, { body: `(This is a sample verse.)\n${SONG}` });
    assert.deepEqual(await firstSongIds(), [ANN.id]);
  });

  it('a visit on the sign-up day still counts as not back', async () => {
    await addSong(ANN.id, { body: '' });
    await addVisit(ANN.id, SIGNED_UP);
    assert.deepEqual(await firstSongIds(), [ANN.id]);
  });

  it('not after a visit on a later day', async () => {
    await addSong(ANN.id, { body: '' });
    await addVisit(ANN.id, SIGNED_UP + 30 * HOUR_MS);
    assert.deepEqual(await firstSongIds(), []);
  });

  it('not after a page was saved on a later day', async () => {
    await addSong(ANN.id, { body: 'one line', updatedAt: SIGNED_UP + 30 * HOUR_MS });
    assert.deepEqual(await firstSongIds(), []);
  });

  it('an account from before the email existed gets it once too', async () => {
    const BEFORE = Date.UTC(2026, 10, 1);
    await setSignUp(ANN.id, BEFORE);
    await addSong(ANN.id, { body: '', updatedAt: BEFORE + HOUR_MS });
    assert.deepEqual(await firstSongIds(), [ANN.id]);
    await runReminders(env, NOW);
    assert.deepEqual(await firstSongIds(), []);
  });

  it('but not one made after that, outside its own 2 to 3 days', async () => {
    const AFTER = Date.UTC(2026, 11, 8, 2);
    await setSignUp(ANN.id, AFTER);
    await addSong(ANN.id, { body: '', updatedAt: AFTER + HOUR_MS });
    assert.deepEqual(await firstSongIds(), []);
  });

  it('not for an account that turned reminders off', async () => {
    await addSong(ANN.id, { body: '' });
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO reminder_opt_outs (user_id, created_at) VALUES (?, ?)'
    ).bind(ANN.id, 1).run();
    assert.deepEqual(await firstSongIds(), []);
  });

  it('sends one email that opens the newest page and names no words', async () => {
    await addSong(ANN.id, { body: 'my secret first line', updatedAt: SIGNED_UP + HOUR_MS });
    const result = await runReminders(env, NOW);
    assert.deepEqual(result.firstSongs, { due: 1, sent: 1, held: 0 });
    const [mail] = services.mail;
    assert.deepEqual(mail.to, [ANN.email]);
    assert.equal(mail.subject, 'Your first song starts with one line');
    assert.ok(mail.text.includes('https://lyriclike.com/open/song-1?from=firstsong'));
    assert.match(mail.text, /#reminder_stop=ann-1\./);
    assert.ok(!mail.text.includes('secret'));
    assert.ok(!mail.html.includes('secret'));
    assert.match(mail.headers['List-Unsubscribe'], /\/api\/reminders\/stop\?token=ann-1\./);
  });

  it('only ever once, even on a later run', async () => {
    await addSong(ANN.id, { body: '' });
    await runReminders(env, NOW);
    const again = await runReminders(env, NOW + HOUR_MS);
    assert.deepEqual(again.firstSongs, { due: 0, sent: 0, held: 0 });
    assert.equal(services.mail.length, 1);
    const [row] = await query(env, 'SELECT lyric_id, sent_at, held FROM first_song_emails');
    assert.deepEqual({ ...row }, { lyric_id: 'song-1', sent_at: NOW, held: 0 });
  });

  it('holds back the same one in five as the song reminder', async () => {
    await addGoogleUser(env, { id: HAL.id, email: HAL.email });
    await setSignUp(HAL.id, SIGNED_UP);
    // Too new for the email, so only Hal is looked at.
    await setSignUp(ANN.id, NOW - HOUR_MS);
    await addSong(HAL.id, { id: 'song-2', body: '' });
    const result = await runReminders(env, NOW);
    assert.deepEqual(result.firstSongs, { due: 1, sent: 0, held: 1 });
    assert.equal(services.mail.length, 0);
    const [row] = await query(env, 'SELECT user_id, held FROM first_song_emails');
    assert.deepEqual({ ...row }, { user_id: HAL.id, held: 1 });
  });

  it('a song reminder waits 14 days after a first-song email', async () => {
    await addSong(ANN.id, { body: SONG });
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO first_song_emails (user_id, lyric_id, sent_at, held) VALUES (?, ?, ?, 0)'
    ).bind(ANN.id, 'song-1', NOW - 3 * DAY_MS).run();
    assert.deepEqual(await dueIds(), []);
  });

  it('deleting the account takes its row with it', async () => {
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO first_song_emails (user_id, lyric_id, sent_at, held) VALUES (?, ?, ?, 0)'
    ).bind(ANN.id, 'song-1', 1).run();
    const request = new Request(`${BASE_URL}/api/account`, {
      method: 'DELETE', headers: { Cookie: `sid=${ANN.token}` },
    });
    await account.onRequestDelete({ request, env, waitUntil: () => {} });
    await purgeAfterGrace(env);
    assert.deepEqual(await query(env, 'SELECT * FROM first_song_emails'), []);
  });
});
