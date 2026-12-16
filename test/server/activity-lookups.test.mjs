// Rhyme lookups per day: the page tallies the lookups it already reports and,
// as it hides, sends just the number. The server adds it to the signed-in
// person's daily activity row. Never the word.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { utcDay } from '../../functions/_activity.js';
import * as activity from '../../functions/api/activity.js';
import RhymeLookupCount from '../../rhyme-lookup-count.js';
import { BASE_URL, addGoogleUser, addSession, makeEnv, query } from '../support/auth-harness.mjs';

const TOKEN = 'a'.repeat(64);
const IOS_APP = { Origin: 'capacitor://localhost', 'X-LyricLike-Client': 'app', Authorization: `Bearer ${TOKEN}` };

let env;
let userId;

function send(body, headers = { Cookie: `sid=${TOKEN}` }) {
  const request = new Request(`${BASE_URL}/api/activity`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return activity.onRequestPost({ request, env, waitUntil() {} });
}

function rows() {
  return query(env, 'SELECT user_id, day, platform, lookups, opened FROM activity_days ORDER BY platform');
}

beforeEach(async () => {
  env = makeEnv();
  userId = await addGoogleUser(env);
  await addSession(env, userId, TOKEN);
});

describe('the lookup tally', () => {
  it('sends the count once, then starts again from nothing', () => {
    const sent = [];
    const tally = RhymeLookupCount.createLookupTally(count => sent.push(count));
    tally.add();
    tally.add();
    tally.add();
    tally.flush();
    tally.flush();
    tally.add();
    tally.flush();
    assert.deepEqual(sent, [3, 1]);
  });

  it('sends nothing when nothing was looked up', () => {
    const sent = [];
    RhymeLookupCount.createLookupTally(count => sent.push(count)).flush();
    assert.deepEqual(sent, []);
  });
});

describe('POST /api/activity', () => {
  it("adds the lookups to today's row", async () => {
    const response = await send({ lookups: 4 });

    assert.equal(response.status, 204);
    assert.deepEqual(await rows(), [
      { user_id: userId, day: utcDay(Date.now()), platform: 'web', lookups: 4, opened: 0 },
    ]);
  });

  it('adds up over the day', async () => {
    await send({ lookups: 4 });
    await send({ lookups: 2 });

    assert.equal((await rows())[0].lookups, 6);
  });

  it('keeps the app apart from the website', async () => {
    await send({ lookups: 1 });
    await send({ lookups: 2 }, IOS_APP);

    assert.deepEqual((await rows()).map(row => [row.platform, row.lookups]), [['ios', 2], ['web', 1]]);
  });

  it('refuses anyone signed out', async () => {
    const response = await send({ lookups: 1 }, { Cookie: `sid=${'b'.repeat(64)}` });

    assert.equal(response.status, 401);
    assert.deepEqual(await rows(), []);
  });

  it('refuses anything but a whole number from 1 to 1000', async () => {
    for (const lookups of [0, -1, 1.5, '3', 1001, null]) {
      const response = await send({ lookups });
      assert.equal(response.status, 400, String(lookups));
    }
    assert.equal((await send('not json')).status, 400);
    assert.deepEqual(await rows(), []);
  });
});
