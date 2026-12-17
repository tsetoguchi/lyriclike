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

// The owner asked (2026-12-18): picking a photo must not change it at once.
// It shows in the circle with Save photo and Cancel; only Save sends it.
describe('a picked photo waits for Save', () => {
  const SHRUNK = 'data:image/jpeg;base64,c2hydW5r';

  function fakeElement(id) {
    const handlers = {};
    const classes = new Set();
    return {
      id,
      hidden: id === 'account-photo-confirm' || id === 'account-photo-remove',
      disabled: false,
      value: '',
      files: null,
      textContent: '',
      children: [],
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        contains: (c) => classes.has(c),
      },
      replaceChildren(...kids) { this.children = kids; },
      // Only the Save/Cancel row holds other buttons.
      contains(el) {
        return el === this || (id === 'account-photo-confirm'
          && ['account-photo-save', 'account-photo-cancel'].includes(el && el.id));
      },
      focus() { globalThis.document.activeElement = this; },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      fire: (type) => handlers[type] && handlers[type](),
      click() { return this.fire('click'); },
    };
  }

  let els;
  let calls;
  let drawnWho;
  let failSave;

  beforeEach(async () => {
    const ids = ['account-page-avatar', 'account-photo-input', 'account-photo-error',
      'account-photo-confirm', 'account-photo-save', 'account-photo-cancel', 'account-photo-remove'];
    els = Object.fromEntries(ids.map((id) => [id, fakeElement(id)]));
    els['account-photo-input'].click = () => {};
    calls = [];
    drawnWho = 0;
    const user = { avatar_url: 'https://old.example/photo' };
    globalThis.window = {
      currentUser: user,
      AppHaptics: { success() {}, error() {} },
      drawAccountInitial() {},
      // Like auth.js: the saved photo back, and Save + Cancel hidden.
      drawAccountPageWho() { drawnWho += 1; els['account-photo-confirm'].hidden = true; },
    };
    globalThis.document = {
      activeElement: null,
      getElementById: (id) => els[id] || null,
      createElement: (tag) => (tag === 'canvas'
        ? { getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => SHRUNK }
        : { className: '', alt: '', src: '' }),
      addEventListener() {},
    };
    globalThis.FileReader = class {
      readAsDataURL() { this.result = 'data:image/png;base64,eA=='; queueMicrotask(() => this.onload()); }
    };
    globalThis.Image = class {
      set src(_) { this.naturalWidth = 400; this.naturalHeight = 300; queueMicrotask(() => this.onload()); }
    };
    failSave = false;
    globalThis.fetch = async (url, options) => {
      calls.push({ url, method: options.method });
      if (failSave) return { ok: false, status: 500 };
      return { ok: true, json: async () => ({ user: { avatar_url: SHRUNK } }) };
    };
    await import(`../../account-photo.js?confirm=${Math.random()}`);
  });

  async function pick() {
    els['account-photo-input'].files = [{ name: 'me.png' }];
    await els['account-photo-input'].fire('change');
  }

  it('shows the picked photo with Save and Cancel, and sends nothing', async () => {
    await pick();
    assert.equal(calls.length, 0);
    assert.equal(els['account-photo-confirm'].hidden, false);
    assert.equal(els['account-page-avatar'].children[0].src, SHRUNK);
    assert.equal(window.currentUser.avatar_url, 'https://old.example/photo');
  });

  it('Save sends the photo and hides Save and Cancel', async () => {
    await pick();
    await els['account-photo-save'].click();
    assert.deepEqual(calls, [{ url: '/api/me/photo', method: 'PUT' }]);
    assert.equal(window.currentUser.avatar_url, SHRUNK);
    assert.equal(els['account-photo-confirm'].hidden, true);
  });

  it('Cancel puts the old photo back and sends nothing', async () => {
    await pick();
    await els['account-photo-cancel'].click();
    assert.equal(calls.length, 0);
    assert.equal(drawnWho, 1);
    assert.equal(els['account-photo-confirm'].hidden, true);
    await els['account-photo-save'].click();
    assert.equal(calls.length, 0, 'a cancelled photo cannot be saved later');
  });

  it('a failed Save keeps Save and Cancel up, and Cancel clears the error', async () => {
    await pick();
    failSave = true;
    await els['account-photo-save'].click();
    assert.equal(els['account-photo-confirm'].hidden, false);
    assert.equal(els['account-photo-save'].disabled, false);
    assert.match(els['account-photo-error'].textContent, /Couldn't change/);
    await els['account-photo-cancel'].click();
    assert.equal(els['account-photo-error'].textContent, '');
  });

  it('focus moves to the circle when Save and Cancel hide', async () => {
    await pick();
    els['account-photo-cancel'].focus();
    await els['account-photo-cancel'].click();
    assert.equal(document.activeElement, els['account-page-avatar']);
    await pick();
    els['account-photo-save'].focus();
    await els['account-photo-save'].click();
    assert.equal(document.activeElement, els['account-page-avatar']);
  });
});
