// "What brings you to LyricLike?": asked once, in an account's first week,
// answered with one tap or skipped. The answer is kept with the account, so
// whether people come back can be read against why they came.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';
import vm from 'node:vm';

import { describeAccount } from '../../functions/_accounts.js';
import * as account from '../../functions/api/account.js';
import * as welcome from '../../functions/api/welcome.js';
import { BASE_URL, addGoogleUser, addSession, makeEnv, query } from '../support/auth-harness.mjs';
import { motionGlobals } from '../support/motion.mjs';
import { purgeAfterGrace } from '../support/account-purge.mjs';

const TOKEN = 'a'.repeat(64);
const DAY_MS = 24 * 60 * 60 * 1000;
const DIALOG_SOURCE = readFileSync(new URL('../../dialog.js', import.meta.url), 'utf8');
const QUESTION_SOURCE = readFileSync(new URL('../../welcome-question.js', import.meta.url), 'utf8');

let env;
let userId;

function answerWith(body, headers = { Cookie: `sid=${TOKEN}` }) {
  const request = new Request(`${BASE_URL}/api/welcome`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return welcome.onRequestPost({ request, env, waitUntil() {} });
}

async function makeAccountOld(days) {
  await env.lyricalmiracle_db.prepare('UPDATE users SET created_at = ? WHERE id = ?')
    .bind(Date.now() - days * DAY_MS, userId).run();
}

describe('who is asked', () => {
  // The harness makes accounts long ago; these start new.
  beforeEach(async () => {
    env = makeEnv();
    userId = await addGoogleUser(env);
    await addSession(env, userId, TOKEN);
    await makeAccountOld(0);
  });

  it('asks a new account', async () => {
    assert.equal((await describeAccount(env, userId)).welcome_due, true);
  });

  it('asks through the first week', async () => {
    await makeAccountOld(6);
    assert.equal((await describeAccount(env, userId)).welcome_due, true);
  });

  it('never asks an account older than a week', async () => {
    await makeAccountOld(8);
    assert.equal((await describeAccount(env, userId)).welcome_due, false);
  });

  it('stops asking once answered', async () => {
    const response = await answerWith({ answer: 'often' });

    assert.equal(response.status, 204);
    assert.equal((await describeAccount(env, userId)).welcome_due, false);
  });

  it('stops asking once skipped', async () => {
    await answerWith({ answer: 'skipped' });
    assert.equal((await describeAccount(env, userId)).welcome_due, false);
  });
});

describe('POST /api/welcome', () => {
  beforeEach(async () => {
    env = makeEnv();
    userId = await addGoogleUser(env);
    await addSession(env, userId, TOKEN);
  });

  it('keeps the first answer only', async () => {
    await answerWith({ answer: 'one_song' });
    await answerWith({ answer: 'rhymes' });

    const rows = await query(env, 'SELECT user_id, answer FROM welcome_answers');
    assert.deepEqual(rows, [{ user_id: userId, answer: 'one_song' }]);
  });

  it('takes each of the answers', async () => {
    for (const answer of ['one_song', 'often', 'trying', 'rhymes', 'skipped']) {
      await env.lyricalmiracle_db.prepare('DELETE FROM welcome_answers').run();
      assert.equal((await answerWith({ answer })).status, 204, answer);
    }
  });

  it('refuses anything else', async () => {
    for (const answer of ['', 'other', 3, null]) {
      assert.equal((await answerWith({ answer })).status, 400, String(answer));
    }
    assert.deepEqual(await query(env, 'SELECT * FROM welcome_answers'), []);
  });

  it('refuses anyone signed out', async () => {
    const response = await answerWith({ answer: 'often' }, { Cookie: `sid=${'b'.repeat(64)}` });
    assert.equal(response.status, 401);
  });

  it('goes with the account when it is deleted', async () => {
    await answerWith({ answer: 'often' });
    const request = new Request(`${BASE_URL}/api/account`, {
      method: 'DELETE', headers: { Cookie: `sid=${TOKEN}` },
    });

    const response = await account.onRequestDelete({ request, env, waitUntil() {} });
    await purgeAfterGrace(env);

    assert.equal(response.status, 200);
    assert.deepEqual(await query(env, 'SELECT * FROM welcome_answers'), []);
  });
});

// Just enough of the page for dialog.js and welcome-question.js.
class FakeElement {
  constructor(id) {
    this.id = id;
    this.hidden = true;
    this.disabled = false;
    this.text = '';
    this.value = '';
    this.className = '';
    this.type = '';
    this.children = [];
    this.listeners = new Map();
    this.classes = new Set();
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      toggle: (name, on) => (on ? this.classes.add(name) : this.classes.delete(name)),
      contains: name => this.classes.has(name),
    };
  }

  // Setting the text replaces the children, as in a real page.
  get textContent() { return this.text; }
  set textContent(value) { this.text = value; this.children = []; }

  addEventListener(type, listener) { this.listeners.set(type, listener); }
  setAttribute() {}
  removeAttribute() {}
  focus() { FakeElement.focused = this.id; }
  select() {}
  appendChild(child) { this.children.push(child); }
  click() { this.listeners.get('click')({ target: this }); }
}

function loadPage({ user = { welcome_due: true }, editorFocused = false, tourOpen = false } = {}) {
  const elements = new Map();
  const docListeners = {};
  const timers = [];
  const sent = [];
  const document = {
    visibilityState: 'visible',
    activeElement: null,
    getElementById: id => {
      if (!elements.has(id)) elements.set(id, new FakeElement(id));
      return elements.get(id);
    },
    createElement: () => new FakeElement(null),
    addEventListener(type, listener) {
      (docListeners[type] = docListeners[type] || []).push(listener);
    },
  };
  if (editorFocused) document.activeElement = document.getElementById('lyrics');
  if (tourOpen) document.getElementById('coach-tour').classList.add('is-open');
  const context = {
    document,
    currentUser: user,
    setTimeout: fn => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    fetch: async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true }; },
  };
  context.window = context;
  Object.assign(context, motionGlobals);
  vm.runInNewContext(DIALOG_SOURCE, context);
  vm.runInNewContext(QUESTION_SOURCE, context);

  const runTimers = () => { while (timers.length) timers.shift()(); };
  const fire = (type, event = {}) => { for (const listener of docListeners[type] || []) listener(event); };
  const editor = document.getElementById('lyrics');
  const typeLine = () => fire('input', { target: editor });
  const choices = () => document.getElementById('dialog-choices').children;
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return { context, document, sent, runTimers, fire, typeLine, choices, settle, elements };
}

describe('the question on the page', () => {
  it('asks with four answers and a Skip', () => {
    const page = loadPage();
    page.runTimers();

    assert.deepEqual(page.choices().map(choice => choice.textContent), [
      "Finishing a song I'm working on", 'I write songs often', 'Just trying it out', 'Looking up rhymes',
    ]);
    assert.equal(page.document.getElementById('dialog-title').textContent, 'What brings you to LyricLike?');
    assert.equal(page.document.getElementById('dialog-cancel').textContent, 'Skip');
    assert.equal(page.document.getElementById('dialog-confirm').hidden, true);
  });

  // A lit-up Skip would point at the one answer we least want.
  it('puts the focus on the panel, not on Skip', () => {
    const page = loadPage();
    page.runTimers();
    assert.equal(FakeElement.focused, 'dialog-panel');
  });

  it('sends the tapped answer once', async () => {
    const page = loadPage();
    page.runTimers();
    page.choices()[1].click();
    await page.settle();
    page.fire('auth-checked');
    page.runTimers();

    assert.deepEqual(page.sent, [{ url: '/api/welcome', body: { answer: 'often' } }]);
  });

  it('sends skipped for Skip', async () => {
    const page = loadPage();
    page.runTimers();
    page.document.getElementById('dialog-cancel').click();
    await page.settle();

    assert.deepEqual(page.sent.map(({ body }) => body.answer), ['skipped']);
  });

  it('asks nothing when the account is not due', () => {
    const page = loadPage({ user: { welcome_due: false } });
    page.runTimers();
    assert.equal(page.choices().length, 0);
  });

  it('asks nothing while signed out', () => {
    const page = loadPage({ user: null });
    page.runTimers();
    assert.equal(page.choices().length, 0);
  });

  // On a computer the page puts the cursor in the lyrics by itself, so a
  // cursor there alone doesn't mean someone is writing.
  it('asks when the cursor sits in the lyrics but nothing was typed', () => {
    const page = loadPage({ editorFocused: true });
    page.runTimers();
    assert.equal(page.choices().length, 4);
  });

  it('waits once the person types, and asks when they leave the lyrics', () => {
    const page = loadPage({ editorFocused: true });
    page.typeLine();
    page.runTimers();
    assert.equal(page.choices().length, 0);

    page.document.activeElement = null;
    page.fire('focusout', { target: page.document.getElementById('lyrics') });
    page.runTimers();
    assert.equal(page.choices().length, 4);
  });

  it('waits while they name the song, and asks when they leave the title', () => {
    const page = loadPage();
    const title = page.document.getElementById('lyrics-panel-title');
    page.document.activeElement = title;
    page.runTimers();
    assert.equal(page.choices().length, 0);

    page.document.activeElement = null;
    page.fire('focusout', { target: title });
    page.runTimers();
    assert.equal(page.choices().length, 4);
  });

  it('waits again when they come back to the lyrics and type', () => {
    const page = loadPage({ editorFocused: true });
    page.typeLine();
    page.document.activeElement = null;
    page.fire('focusout', { target: page.document.getElementById('lyrics') });
    page.document.activeElement = page.document.getElementById('lyrics');
    page.fire('focusin', { target: page.document.getElementById('lyrics') });
    page.typeLine();
    page.runTimers();
    assert.equal(page.choices().length, 0);
  });

  it('waits while the tour is open', () => {
    const page = loadPage({ tourOpen: true });
    page.runTimers();
    assert.equal(page.choices().length, 0);
  });

  it('leaves the next dialog as it always was', async () => {
    const page = loadPage();
    page.runTimers();
    page.choices()[0].click();
    await page.settle();
    page.context.Dialog.open({ heading: 'Delete page', confirmLabel: 'Delete' });

    assert.equal(page.document.getElementById('dialog-confirm').hidden, false);
    assert.equal(page.document.getElementById('dialog-choices').hidden, true);
    assert.equal(page.choices().length, 0);
  });
});
