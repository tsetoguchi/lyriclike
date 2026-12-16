// The daily activity row: one per person per UTC day per platform, with counts
// only (opened, saves, new pages, the longest page saved in written lines).
// Never words. Kept until the account is deleted, so returns can be counted
// past the account log's 90 days.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { countWrittenLines, utcDay } from '../../functions/_activity.js';
import * as account from '../../functions/api/account.js';
import * as page from '../../functions/api/lyrics/[id].js';
import * as me from '../../functions/api/me.js';
import { BASE_URL, addGoogleUser, addSession, makeEnv, query } from '../support/auth-harness.mjs';
import { purgeAfterGrace } from '../support/account-purge.mjs';

const TOKEN = 'a'.repeat(64);
const IOS_APP = { Origin: 'capacitor://localhost', 'X-LyricLike-Client': 'app', Authorization: `Bearer ${TOKEN}` };
const SAMPLE = "(Words in brackets don't count.)\nI left the porch light on for you\nThe way I did";

let env;
let userId;

async function run(handler, request, params) {
  const pending = [];
  const response = await handler({ request, env, params, waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  return response;
}

function openApp(headers = { Cookie: `sid=${TOKEN}` }) {
  return run(me.onRequestGet, new Request(`${BASE_URL}/api/me`, { headers }));
}

function save(id, json, headers = { Cookie: `sid=${TOKEN}` }) {
  const request = new Request(`${BASE_URL}/api/lyrics/${id}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(json),
  });
  return run(page.onRequestPut, request, { id });
}

function days() {
  return query(env,
    'SELECT user_id, day, platform, opened, saves, new_pages, lines_max FROM activity_days ORDER BY platform');
}

beforeEach(async () => {
  env = makeEnv();
  userId = await addGoogleUser(env);
  await addSession(env, userId, TOKEN);
});

describe('countWrittenLines', () => {
  it('counts lines with something on them', () => {
    assert.equal(countWrittenLines('one\n\ntwo\n   \nthree'), 3);
  });

  it('counts the sample verse as nothing written', () => {
    assert.equal(countWrittenLines(SAMPLE), 0);
  });

  it('counts an empty page as nothing', () => {
    assert.equal(countWrittenLines(''), 0);
  });
});

describe('utcDay', () => {
  it('names the UTC day', () => {
    assert.equal(utcDay(Date.UTC(2026, 11, 14, 23, 59)), '2026-12-14');
  });
});

describe('daily activity', () => {
  it('marks the day opened when the page asks who is signed in', async () => {
    await openApp();

    const [row] = await days();
    assert.deepEqual(row, {
      user_id: userId, day: utcDay(Date.now()), platform: 'web',
      opened: 1, saves: 0, new_pages: 0, lines_max: 0,
    });
  });

  it('keeps one row however often the page opens that day', async () => {
    await openApp();
    await openApp();

    assert.equal((await days()).length, 1);
  });

  it('keeps the app and the website apart', async () => {
    await openApp();
    await openApp(IOS_APP);

    assert.deepEqual((await days()).map(row => row.platform), ['ios', 'web']);
  });

  it('counts a new page and its lines', async () => {
    const response = await save('p1', { title: 'Song', body: 'one\ntwo\nthree' });

    assert.equal(response.status, 200);
    const [row] = await days();
    assert.equal(row.saves, 1);
    assert.equal(row.new_pages, 1);
    assert.equal(row.lines_max, 3);
    assert.equal(row.opened, 0);
  });

  it('adds up saves and keeps the longest page', async () => {
    await save('p1', { title: 'Song', body: 'one\ntwo\nthree\nfour' });
    await save('p1', { body: 'one\ntwo', base_revision: 0 });
    await save('p2', { title: 'Other', body: 'a' });

    const [row] = await days();
    assert.equal(row.saves, 3);
    assert.equal(row.new_pages, 2);
    assert.equal(row.lines_max, 4);
  });

  it('counts the sample verse as no lines', async () => {
    await save('p1', { title: 'Sample', body: SAMPLE });

    assert.equal((await days())[0].lines_max, 0);
  });

  it('counts nothing for a save that lost the race', async () => {
    await save('p1', { title: 'Song', body: 'one' });
    const response = await save('p1', { body: 'one\ntwo', base_revision: 7 });

    assert.equal(response.status, 409);
    assert.equal((await days())[0].saves, 1);
  });

  it('never keeps the words', async () => {
    await save('p1', { title: 'Midnight Drive', body: 'secret words here' });

    const rows = await query(env, 'SELECT * FROM activity_days');
    assert.ok(!JSON.stringify(rows).includes('secret'));
    assert.ok(!JSON.stringify(rows).includes('Midnight'));
  });

  it('goes with the account when it is deleted', async () => {
    await openApp();
    await save('p1', { title: 'Song', body: 'one' });
    const request = new Request(`${BASE_URL}/api/account`, {
      method: 'DELETE', headers: { Cookie: `sid=${TOKEN}` },
    });

    const response = await run(account.onRequestDelete, request);
    await purgeAfterGrace(env);

    assert.equal(response.status, 200);
    assert.deepEqual(await query(env, 'SELECT * FROM activity_days'), []);
  });

  it('outlives the 90-day cleanup of the account log', async () => {
    const old = Date.now() - 100 * 24 * 60 * 60 * 1000;
    await env.lyricalmiracle_db.prepare(
      'INSERT INTO activity_days (user_id, day, platform, opened) VALUES (?, ?, ?, 1)'
    ).bind(userId, utcDay(old), 'web').run();

    await openApp();

    assert.equal((await days()).length, 2);
  });
});
