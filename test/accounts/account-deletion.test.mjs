// Deleting an account waits 14 days: asking signs it out and hides its shared
// pages, signing in keeps it, and the nightly run wipes it once the date has
// passed. These run the real routes and the reminders Worker's run against a
// database built from migrations/.
//
//   node --test test/accounts/account-deletion.test.mjs

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';

import {
  DELETION_GRACE_MS, cancelPendingDeletion, findDueDeletions, purgeDueAccounts, purgeIfStillDue,
} from '../../functions/_account-deletion.js';
import { findDueFirstSongs, findDueReminders } from '../../functions/_reminders.js';
import * as account from '../../functions/api/account.js';
import * as login from '../../functions/api/auth/login.js';
import * as lyricById from '../../functions/api/lyrics/[id].js';
import * as lyricList from '../../functions/api/lyrics/index.js';
import * as me from '../../functions/api/me.js';
import { readAccess } from '../../collab/src/d1-page.js';
import { runDeletions } from '../../reminders/src/index.js';
import {
  BASE_URL, GOOD_PASSWORD, addPasswordUser, addSession, makeEnv, post, query, stubServices,
} from '../support/auth-harness.mjs';

const ANN = { id: 'ann-1', email: 'ann@example.com', token: 'ann-token' };
const BO = { id: 'bo-1', email: 'bo@example.com', token: 'bo-token' };
const ANN_PAGE = 'ann-page';
const SHARED_PAGE = 'ann-shared';
const BO_PAGE = 'bo-page';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

let env;
let services;

function request(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Cookie = `sid=${token}`;
  return new Request(BASE_URL + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function askToDelete(token = ANN.token, password = GOOD_PASSWORD) {
  const pending = [];
  const response = await account.onRequestDelete({
    request: request('/api/account', { method: 'DELETE', token, body: { password } }),
    env,
    waitUntil: promise => pending.push(promise),
  });
  await Promise.all(pending);
  return response;
}

function logInAsAnn() {
  return post(login, env, '/api/auth/login', { email: ANN.email, password: GOOD_PASSWORD });
}

function cronContext() {
  return { env, request: new Request(BASE_URL) };
}

async function deleteAfter(userId = ANN.id) {
  const [row] = await query(env, 'SELECT delete_after FROM users WHERE id = ?', userId);
  return row ? row.delete_after : undefined;
}

async function addPage(id, userId, body = 'one line\ntwo line\nthree line\nfour line') {
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO lyrics (id, user_id, title, body, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(id, userId, id, body, 1, 1).run();
}

async function sharePage(pageId, email) {
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO lyric_shares (lyric_id, email, email_normalized, had_account, emailed, created_at) ' +
    'VALUES (?, ?, ?, 1, 1, 1)'
  ).bind(pageId, email, email).run();
}

async function openPage(token, id) {
  return lyricById.onRequestGet({ request: request(`/api/lyrics/${id}`, { token }), env, params: { id } });
}

async function notebookIds(token) {
  const response = await lyricList.onRequestGet({ request: request('/api/lyrics', { token }), env });
  return (await response.json()).map(page => page.id);
}

// Every table that holds an account's id or address, read from the schema
// itself, so a table added later is checked without touching this test.
async function rowsLeftFor(user) {
  const tables = await query(env, "SELECT name FROM sqlite_master WHERE type = 'table'");
  const left = {};
  for (const { name } of tables) {
    const columns = (await query(env, `PRAGMA table_info(${name})`)).map(column => column.name);
    const checks = [];
    for (const column of ['user_id', 'friend_id', 'inviter_id']) {
      if (columns.includes(column)) checks.push([`${column} = ?`, user.id]);
    }
    if (name === 'users') checks.push(['id = ?', user.id]);
    if (columns.includes('email_normalized')) checks.push(['email_normalized = ?', user.email]);
    if (checks.length === 0) continue;
    const where = checks.map(([clause]) => clause).join(' OR ');
    const [{ n }] = await query(env, `SELECT count(*) AS n FROM ${name} WHERE ${where}`,
      ...checks.map(([, value]) => value));
    if (n > 0) left[name] = n;
  }
  return left;
}

async function fillAnnsRows() {
  const db = env.lyricalmiracle_db;
  await db.batch([
    db.prepare("INSERT INTO logs (id, user_id, event, created_at) VALUES ('log-ann', ?, 'app_open', 1)").bind(ANN.id),
    db.prepare("INSERT INTO activity_days (user_id, day, platform) VALUES (?, '2026-12-01', 'web')").bind(ANN.id),
    db.prepare("INSERT INTO welcome_answers (user_id, answer, answered_at) VALUES (?, 'often', 1)").bind(ANN.id),
    db.prepare("INSERT INTO question_answers (user_id, question, status, updated_at) VALUES (?, 'drafts', 'closed', 1)").bind(ANN.id),
    db.prepare("INSERT INTO question_views (user_id, question, first_shown_at, last_shown_at) VALUES (?, 'drafts', 1, 1)").bind(ANN.id),
    db.prepare('INSERT INTO ad_sources (user_id, is_from_ad, checked_at) VALUES (?, 1, 1)').bind(ANN.id),
    db.prepare("INSERT INTO identities (id, user_id, provider, provider_subject, created_at) VALUES ('id-ann', ?, 'google', 'sub-ann', 1)").bind(ANN.id),
    db.prepare('INSERT INTO user_limits (user_id, page_limit) VALUES (?, 9)').bind(ANN.id),
    db.prepare("INSERT INTO reminder_opt_outs (user_id, created_at) VALUES (?, 1)").bind(ANN.id),
    db.prepare("INSERT INTO reminder_emails (user_id, lyric_id, sent_at) VALUES (?, ?, 1)").bind(ANN.id, ANN_PAGE),
    db.prepare("INSERT INTO reminder_holds (user_id, lyric_id, held_at) VALUES (?, ?, 1)").bind(ANN.id, ANN_PAGE),
    db.prepare("INSERT INTO first_song_emails (user_id, lyric_id, held, sent_at) VALUES (?, ?, 0, 1)").bind(ANN.id, ANN_PAGE),
  ]);
}

beforeEach(async () => {
  env = makeEnv();
  services = stubServices();
  await addPasswordUser(env, { id: ANN.id, email: ANN.email });
  await addPasswordUser(env, { id: BO.id, email: BO.email, name: 'Bo' });
  await addSession(env, ANN.id, ANN.token);
  await addSession(env, BO.id, BO.token);
  await addPage(ANN_PAGE, ANN.id);
  await addPage(SHARED_PAGE, ANN.id);
  await addPage(BO_PAGE, BO.id);
  await sharePage(SHARED_PAGE, BO.email);
  await sharePage(BO_PAGE, ANN.email);
});

afterEach(() => {
  services.restore();
});

describe('asking to delete', () => {
  it('sets the date 14 days out, says it, and signs out everywhere', async () => {
    await addSession(env, ANN.id, 'ann-phone');
    const before = Date.now();
    const response = await askToDelete();

    assert.equal(response.status, 200);
    assert.match(response.headers.get('Set-Cookie'), /sid=;.*Max-Age=0/);
    const { delete_after: said } = await response.json();
    assert.equal(said, await deleteAfter());
    assert.ok(said >= before + DELETION_GRACE_MS && said <= Date.now() + DELETION_GRACE_MS);
    assert.deepEqual(await query(env, 'SELECT * FROM sessions WHERE user_id = ?', ANN.id), []);
    const phone = await me.onRequestGet({ request: request('/api/me', { token: 'ann-phone' }), env });
    assert.equal(phone.status, 401);
  });

  it('keeps the pages for now', async () => {
    await askToDelete();
    assert.equal((await query(env, 'SELECT id FROM lyrics WHERE user_id = ?', ANN.id)).length, 2);
  });

  it('emails the date and how to keep the account', async () => {
    await askToDelete();
    const mail = services.mail.find(sent => sent.to[0] === ANN.email);
    const date = new Date(await deleteAfter()).toLocaleDateString('en-US', {
      timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
    });
    assert.ok(mail, 'no email went to Ann');
    assert.match(mail.subject, new RegExp(date));
    assert.match(mail.text, /sign in before then/i);
  });

  it('still wants the password', async () => {
    const response = await askToDelete(ANN.token, 'not the password');
    assert.equal(response.status, 403);
    assert.equal(await deleteAfter(), null);
  });
});

describe('the 14 days', () => {
  it('close the pages Ann shared to the people on them', async () => {
    assert.equal((await openPage(BO.token, SHARED_PAGE)).status, 200);
    await askToDelete();
    assert.equal((await openPage(BO.token, SHARED_PAGE)).status, 404);
    assert.deepEqual(await notebookIds(BO.token), [BO_PAGE]);
  });

  it('close the live room to them too', async () => {
    await askToDelete();
    const { allowedEmails } = await readAccess(env.lyricalmiracle_db, SHARED_PAGE, [], Date.now());
    assert.equal(allowedEmails.size, 0);
  });

  it('leave other accounts alone', async () => {
    await askToDelete();
    assert.equal((await openPage(BO.token, BO_PAGE)).status, 200);
    const { allowedEmails } = await readAccess(env.lyricalmiracle_db, BO_PAGE, [], Date.now());
    assert.deepEqual([...allowedEmails].sort(), [ANN.email, BO.email]);
  });

  it('send no reminder emails', async () => {
    const now = Date.now();
    await env.lyricalmiracle_db.prepare('UPDATE lyrics SET updated_at = ? WHERE id = ?')
      .bind(now - 80 * 60 * 60 * 1000, ANN_PAGE).run();
    await askToDelete();
    const reminded = (await findDueReminders(env, now)).map(row => row.user_id);
    const firstSong = (await findDueFirstSongs(env, now)).map(row => row.user_id);
    assert.ok(!reminded.includes(ANN.id));
    assert.ok(!firstSong.includes(ANN.id));
  });
});

describe('signing in during the 14 days', () => {
  it('keeps the account, its pages and its shares', async () => {
    await askToDelete();
    const response = await logInAsAnn();

    assert.equal(response.status, 200);
    assert.equal(await deleteAfter(), null);
    const { user } = await response.json();
    assert.equal(typeof user.deletion_cancelled_at, 'number');
    assert.equal((await openPage(BO.token, SHARED_PAGE)).status, 200);
    await purgeDueAccounts(cronContext(), Date.now() + DELETION_GRACE_MS + ONE_DAY_MS);
    assert.equal((await query(env, 'SELECT id FROM lyrics WHERE user_id = ?', ANN.id)).length, 2);
  });

  it('is logged', async () => {
    await askToDelete();
    await logInAsAnn();
    const rows = await query(env, "SELECT user_id FROM logs WHERE event = 'delete_cancelled'");
    assert.deepEqual(rows.map(row => row.user_id), [ANN.id]);
  });

  it('says nothing for an account that was never going', async () => {
    const { user } = await (await logInAsAnn()).json();
    assert.equal(user.deletion_cancelled_at, null);
  });
});

describe('the nightly run', () => {
  it('leaves the account alone until the date', async () => {
    await askToDelete();
    const result = await purgeDueAccounts(cronContext(), (await deleteAfter()) - 1);
    assert.deepEqual(result, { due: 0, purged: 0 });
    assert.equal((await query(env, 'SELECT id FROM users WHERE id = ?', ANN.id)).length, 1);
  });

  it('leaves no row for the account in any table once the date has passed', async () => {
    await fillAnnsRows();
    await askToDelete();
    assert.notDeepEqual(await rowsLeftFor(ANN), {});

    const result = await runDeletions(env, (await deleteAfter()) + 1);

    assert.deepEqual(result, { due: 1, purged: 1 });
    assert.deepEqual(await rowsLeftFor(ANN), {});
  });

  it("leaves Bo's account and pages as they were, minus Ann's share", async () => {
    await askToDelete();
    await purgeDueAccounts(cronContext(), (await deleteAfter()) + 1);
    assert.equal((await openPage(BO.token, BO_PAGE)).status, 200);
    assert.equal((await query(env, 'SELECT id FROM users WHERE id = ?', BO.id)).length, 1);
    const shares = await query(env, 'SELECT email_normalized FROM lyric_shares');
    assert.deepEqual(shares, []);
  });

  it('emails Ann that it is done', async () => {
    await askToDelete();
    await purgeDueAccounts(cronContext(), (await deleteAfter()) + 1);
    const last = services.mail.at(-1);
    assert.equal(last.to[0], ANN.email);
    assert.match(last.subject, /is deleted/);
  });

  it('is safe to run twice', async () => {
    await askToDelete();
    const after = (await deleteAfter()) + 1;
    await purgeDueAccounts(cronContext(), after);
    const mailCount = services.mail.length;
    assert.deepEqual(await purgeDueAccounts(cronContext(), after), { due: 0, purged: 0 });
    assert.equal(services.mail.length, mailCount);
  });

  it('keeps an account whose sign-in lands after the run listed it', async () => {
    await fillAnnsRows();
    await askToDelete();
    const now = (await deleteAfter()) + 1;
    const [listed] = await findDueDeletions(env, now);
    const mailCount = services.mail.length;
    await cancelPendingDeletion(env, new Request(BASE_URL), ANN.id);

    assert.equal(await purgeIfStillDue(cronContext(), listed, now), false);
    assert.equal((await query(env, 'SELECT id FROM lyrics WHERE user_id = ?', ANN.id)).length, 2);
    assert.equal((await query(env, 'SELECT id FROM users WHERE id = ?', ANN.id)).length, 1);
    assert.equal((await query(env, 'SELECT * FROM identities WHERE user_id = ?', ANN.id)).length, 1);
    assert.equal(services.mail.length, mailCount);
  });

  it('fails the sign-in when the account cannot be kept', async () => {
    await askToDelete();
    const broken = {
      ...env,
      lyricalmiracle_db: {
        prepare(sql) {
          if (sql.startsWith('UPDATE users SET delete_after = NULL')) throw new Error('D1_ERROR: network');
          return env.lyricalmiracle_db.prepare(sql);
        },
      },
    };
    await assert.rejects(cancelPendingDeletion(broken, new Request(BASE_URL), ANN.id), /network/);
    assert.notEqual(await deleteAfter(), null);
  });

  it('logs the wipe without a user', async () => {
    await askToDelete();
    await purgeDueAccounts(cronContext(), (await deleteAfter()) + 1);
    const rows = await query(env, "SELECT user_id FROM logs WHERE event = 'account_purged'");
    assert.deepEqual(rows, [{ user_id: null }]);
  });
});

describe('every sign-in', () => {
  // A route that starts a session without keeping the account would leave a
  // signed-in person whose account is still about to go.
  it('keeps a pending account where it starts a session', () => {
    const files = [];
    const walk = dir => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith('.js')) files.push(path);
      }
    };
    walk(new URL('../../functions/', import.meta.url));
    const starters = files.filter(file => /await createSession\(/.test(readFileSync(file, 'utf8')));
    assert.ok(starters.length >= 4, `found only ${starters.length} session starters`);
    for (const file of starters) {
      assert.match(readFileSync(file, 'utf8'), /cancelPendingDeletion\(/, file.pathname);
    }
  });
});
