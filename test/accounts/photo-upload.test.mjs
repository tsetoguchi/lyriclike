// A photo picked on the account page: what the server takes, that it wins
// over the Google photo and survives the next Google sign-in, and how the
// page cuts the picture square.
//
//   node --test test/accounts/photo-upload.test.mjs

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { findAvatar, saveAvatar, uploadedPhoto } from '../../functions/_avatar.js';
import * as photoRoute from '../../functions/api/me/photo.js';
import { createFakeD1 } from '../support/fake-d1.mjs';
import { addGoogleUser, addSession, makeEnv, post } from '../support/auth-harness.mjs';

const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/ACg8ocK-photo=s96-c';
const PICKED = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==';
const TOKEN = 'ann-token';

describe('which picked photos are kept', () => {
  it('keeps a JPEG, PNG or WebP data URL', () => {
    assert.equal(uploadedPhoto(PICKED), PICKED);
    assert.equal(uploadedPhoto('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(uploadedPhoto('data:image/webp;base64,UklGRg=='), 'data:image/webp;base64,UklGRg==');
  });

  const refused = [
    ['an SVG, which can carry script', 'data:image/svg+xml;base64,PHN2Zz4='],
    ['a web link', GOOGLE_PHOTO],
    ['broken base64', 'data:image/jpeg;base64,abc!'],
    ['an empty body', 'data:image/jpeg;base64,'],
    ['a huge photo', `data:image/jpeg;base64,${'A'.repeat(300 * 1024)}`],
    ['nothing', undefined],
  ];
  for (const [label, value] of refused) {
    it(`drops ${label}`, () => assert.equal(uploadedPhoto(value), null));
  }
});

describe('PUT /api/me/photo', () => {
  let env;

  beforeEach(async () => {
    env = makeEnv();
    await addGoogleUser(env, { id: 'ann-1' });
    await addSession(env, 'ann-1', TOKEN);
    await saveAvatar(env, 'ann-1', GOOGLE_PHOTO);
  });

  const send = (body, cookie = `sid=${TOKEN}`) => post(
    { onRequestPost: photoRoute.onRequestPut }, env, '/api/me/photo', body, { method: 'PUT', cookie },
  );

  it('saves the photo and answers with it in place of the Google one', async () => {
    const response = await send({ image: PICKED });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.avatar_url, PICKED);
    assert.equal(await findAvatar(env, 'ann-1'), PICKED);
  });

  it('keeps the picked photo through the next Google sign-in', async () => {
    await send({ image: PICKED });
    await saveAvatar(env, 'ann-1', GOOGLE_PHOTO.replace('photo', 'newer'));
    assert.equal(await findAvatar(env, 'ann-1'), PICKED);
  });

  it('refuses a photo it cannot use, and keeps the old one', async () => {
    const response = await send({ image: 'data:image/svg+xml;base64,PHN2Zz4=' });
    assert.equal(response.status, 400);
    assert.equal(await findAvatar(env, 'ann-1'), GOOGLE_PHOTO);
  });

  it('needs a signed-in account', async () => {
    const response = await send({ image: PICKED }, 'sid=nobody');
    assert.equal(response.status, 401);
  });

  it('DELETE drops the picked photo and the Google one comes back', async () => {
    await send({ image: PICKED });
    const response = await post(
      { onRequestPost: photoRoute.onRequestDelete }, env, '/api/me/photo', undefined,
      { method: 'DELETE', cookie: `sid=${TOKEN}` },
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.avatar_url, GOOGLE_PHOTO);
    assert.equal(await findAvatar(env, 'ann-1'), GOOGLE_PHOTO);
  });

  it('DELETE needs a signed-in account', async () => {
    const response = await post(
      { onRequestPost: photoRoute.onRequestDelete }, env, '/api/me/photo', undefined,
      { method: 'DELETE', cookie: 'sid=nobody' },
    );
    assert.equal(response.status, 401);
  });
});

describe('a database not yet given the picked-photo column', () => {
  it('still hands back the Google photo', async () => {
    const env = { lyricalmiracle_db: createFakeD1({ through: '0021' }) };
    await addGoogleUser(env, { id: 'ann-1' });
    await saveAvatar(env, 'ann-1', GOOGLE_PHOTO);
    assert.equal(await findAvatar(env, 'ann-1'), GOOGLE_PHOTO);
  });
});

describe('cutting the picked picture square', () => {
  let middleSquare;

  beforeEach(async () => {
    globalThis.document ??= { getElementById: () => null };
    ({ middleSquare } = await import('../../account-photo.js'));
  });

  it('takes the middle of a wide picture', () => {
    assert.deepEqual(middleSquare(400, 300), { x: 50, y: 0, side: 300 });
  });

  it('takes the middle of a tall picture', () => {
    assert.deepEqual(middleSquare(300, 500), { x: 0, y: 100, side: 300 });
  });
});
