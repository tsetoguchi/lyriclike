// The one-time question from Tao: asked once per person, ever, after the
// first week, by email or by a small card in the app. Only whether it was
// shown and asked is kept; an answer is emailed through /api/feedback.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';
import vm from 'node:vm';

import { describeAccount } from '../../functions/_accounts.js';
import * as question from '../../functions/api/question.js';
import { BASE_URL, addGoogleUser, addSession, makeEnv, query } from '../support/auth-harness.mjs';

const TOKEN = 'a'.repeat(64);
const DAY_MS = 24 * 60 * 60 * 1000;
const CARD_SOURCE = readFileSync(new URL('../../question-card.js', import.meta.url), 'utf8');
const DRAFTS_TEXT = 'When you rework a song, do you ever wish you could go back to an earlier draft?';
const REPLACE_TEXT = 'If LyricLike went away tomorrow, what would you use instead?';

let env;
let userId;

function postStatus(body, headers = { Cookie: `sid=${TOKEN}` }) {
  const request = new Request(`${BASE_URL}/api/question`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return question.onRequestPost({ request, env, waitUntil() {} });
}

async function makeAccountOld(days) {
  await env.lyricalmiracle_db.prepare('UPDATE users SET created_at = ? WHERE id = ?')
    .bind(Date.now() - days * DAY_MS, userId).run();
}

async function addPage(saves) {
  await env.lyricalmiracle_db.prepare(
    'INSERT INTO lyrics (id, user_id, title, body, revision, updated_at, created_at) VALUES (?, ?, ?, ?, ?, 1, 1)'
  ).bind(crypto.randomUUID(), userId, 'Song', 'words', saves).run();
}

const due = async () => (await describeAccount(env, userId)).question_due;

describe('who is asked', () => {
  beforeEach(async () => {
    env = makeEnv();
    userId = await addGoogleUser(env);
    await addSession(env, userId, TOKEN);
    await makeAccountOld(30);
  });

  it('never asks in the first week, when the welcome question may be due', async () => {
    await makeAccountOld(6);
    assert.equal(await due(), null);
  });

  it('asks once the account is more than a week old', async () => {
    await makeAccountOld(8);
    assert.equal(await due(), 'replace');
  });

  it('asks someone with 50 saves in total about earlier drafts', async () => {
    await addPage(30);
    await addPage(20);
    assert.equal(await due(), 'drafts');
  });

  it('asks someone with fewer saves what they would use instead', async () => {
    await addPage(49);
    assert.equal(await due(), 'replace');
  });

  for (const status of ['emailed', 'closed', 'answered']) {
    it(`never asks someone whose row says ${status}`, async () => {
      await env.lyricalmiracle_db.prepare(
        "INSERT INTO question_answers (user_id, question, status, updated_at) VALUES (?, 'replace', ?, 1)"
      ).bind(userId, status).run();
      assert.equal(await due(), null);
    });
  }

  it('asks nobody, without failing, on a database without the table', async () => {
    await env.lyricalmiracle_db.prepare('DROP TABLE question_answers').run();
    assert.equal(await due(), null);
  });
});

describe('POST /api/question', () => {
  beforeEach(async () => {
    env = makeEnv();
    userId = await addGoogleUser(env);
    await addSession(env, userId, TOKEN);
  });

  it('marks it closed, with the question the server picks', async () => {
    await addPage(60);
    const response = await postStatus({ status: 'closed' });

    assert.equal(response.status, 204);
    const rows = await query(env, 'SELECT user_id, question, status FROM question_answers');
    assert.deepEqual(rows, [{ user_id: userId, question: 'drafts', status: 'closed' }]);
    assert.equal(await due(), null);
  });

  // Someone near 50 saves can autosave past it while the card is open.
  it('records the question the page showed', async () => {
    await postStatus({ status: 'answered', question: 'drafts' });
    const rows = await query(env, 'SELECT question FROM question_answers');
    assert.deepEqual(rows, [{ question: 'drafts' }]);
  });

  it("uses the server's pick for any other question", async () => {
    await postStatus({ status: 'answered', question: 'versions' });
    const rows = await query(env, 'SELECT question FROM question_answers');
    assert.deepEqual(rows, [{ question: 'replace' }]);
  });

  it('keeps the first write only', async () => {
    await postStatus({ status: 'closed' });
    await postStatus({ status: 'answered' });
    const rows = await query(env, 'SELECT status FROM question_answers');
    assert.deepEqual(rows, [{ status: 'closed' }]);
  });

  it('counts each time the card is shown, and still asks', async () => {
    await makeAccountOld(30);
    await postStatus({ status: 'shown', question: 'replace' });
    await postStatus({ status: 'shown', question: 'drafts' });

    const rows = await query(env, 'SELECT user_id, question, views FROM question_views');
    assert.deepEqual(rows, [{ user_id: userId, question: 'drafts', views: 2 }]);
    assert.deepEqual(await query(env, 'SELECT * FROM question_answers'), []);
    assert.equal(await due(), 'replace');
  });

  it('counts no view for a close or an answer', async () => {
    await postStatus({ status: 'closed' });
    await postStatus({ status: 'answered' });
    assert.deepEqual(await query(env, 'SELECT * FROM question_views'), []);
  });

  it('refuses any other status, emailed included', async () => {
    for (const status of ['emailed', '', 'skipped', 3, null]) {
      assert.equal((await postStatus({ status })).status, 400, String(status));
    }
    assert.deepEqual(await query(env, 'SELECT * FROM question_answers'), []);
  });

  it('refuses anyone signed out', async () => {
    const response = await postStatus({ status: 'closed' }, { Cookie: `sid=${'b'.repeat(64)}` });
    assert.equal(response.status, 401);
  });
});

// What the page sends as the card opens.
const SHOWN = { url: '/api/question', body: { status: 'shown', question: 'drafts' } };

// Just enough of the page for question-card.js.
class FakeElement {
  constructor(id) {
    this.id = id;
    this.hidden = id === 'question-overlay' || id === 'question-sent';
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.listeners = new Map();
    this.classes = new Set();
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name),
    };
  }

  addEventListener(type, listener) { this.listeners.set(type, listener); }
  focus() {}
  fire(type, event = {}) { return this.listeners.get(type)({ target: this, preventDefault() {}, ...event }); }
}

function loadPage({ user = { id: 'ann', question_due: 'drafts' }, storage = {}, failFetch = () => false } = {}) {
  const elements = new Map();
  const docListeners = {};
  const timers = [];
  const sent = [];
  const bodyClasses = new Set();
  let scrimDisplay = 'block';
  const document = {
    visibilityState: 'visible',
    activeElement: null,
    body: { classList: { contains: name => bodyClasses.has(name) } },
    getElementById: id => {
      if (!elements.has(id)) elements.set(id, new FakeElement(id));
      return elements.get(id);
    },
    // Any other popup open on the page.
    querySelector: selector => { busySelector = selector; return otherPopupOpen ? {} : null; },
    addEventListener(type, listener) {
      (docListeners[type] = docListeners[type] || []).push(listener);
    },
  };
  let otherPopupOpen = false;
  let busySelector = '';
  const localStorage = {
    getItem: key => (key in storage ? storage[key] : null),
    setItem: (key, value) => { storage[key] = String(value); },
    removeItem: key => { delete storage[key]; },
  };
  const context = {
    document,
    localStorage,
    currentUser: user,
    setTimeout: fn => { timers.push(fn); return timers.length; },
    clearTimeout() {},
    getComputedStyle: element => ({ display: element.id === 'sidebar-scrim' ? scrimDisplay : 'block' }),
    fetch: async (url, init) => {
      if (failFetch(url)) throw new TypeError('offline');
      sent.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({}) };
    },
  };
  context.window = context;
  vm.runInNewContext(CARD_SOURCE, context);

  const runTimers = () => { while (timers.length) timers.shift()(); };
  const fire = (type, event = {}) => { for (const listener of docListeners[type] || []) listener(event); };
  const el = id => document.getElementById(id);
  const isOpen = () => !el('question-overlay').hidden;
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const setPopupOpen = value => { otherPopupOpen = value; };
  const checkedFor = () => busySelector;
  const waiting = () => timers.length;
  // The sidebar open, and whether it docks beside the page (no scrim) or covers it.
  const setSidebar = ({ open, docked }) => {
    if (open) bodyClasses.add('sidebar-open'); else bodyClasses.delete('sidebar-open');
    scrimDisplay = docked ? 'none' : 'block';
  };
  return { context, document, sent, storage, runTimers, fire, el, isOpen, settle, setPopupOpen, checkedFor, waiting, setSidebar };
}

describe('the card on the page', () => {
  it('never opens on app open, before a save worked', () => {
    const page = loadPage();
    page.fire('auth-checked');
    page.runTimers();
    assert.equal(page.isOpen(), false);
  });

  it('opens after a save worked, with the question the server picked', () => {
    const page = loadPage();
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.isOpen(), true);
    assert.equal(page.el('question-text').textContent, DRAFTS_TEXT);
  });

  it('asks the other question when that one is due', () => {
    const page = loadPage({ user: { id: 'ann', question_due: 'replace' } });
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.el('question-text').textContent, REPLACE_TEXT);
  });

  it('asks nothing when not due, or signed out', () => {
    for (const user of [{ question_due: null }, null]) {
      const page = loadPage({ user });
      page.fire('save-worked');
      page.runTimers();
      assert.equal(page.isOpen(), false, JSON.stringify(user));
    }
  });

  it('waits while typing in the lyrics, and opens once they leave', () => {
    const page = loadPage();
    const editor = page.el('lyrics');
    page.document.activeElement = editor;
    page.fire('focusin', { target: editor });
    page.fire('input', { target: editor });
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.isOpen(), false);

    page.document.activeElement = null;
    page.fire('focusout', { target: editor });
    page.runTimers();
    assert.equal(page.isOpen(), true);
  });

  it('waits while they name the song, and opens once they leave the title', () => {
    const page = loadPage();
    const title = page.el('lyrics-panel-title');
    page.document.activeElement = title;
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.isOpen(), false);

    page.document.activeElement = null;
    page.fire('focusout', { target: title });
    page.runTimers();
    assert.equal(page.isOpen(), true);
  });

  // Seen on the preview: an add-on moved focus 80 times in 5 seconds, and each
  // move restarted the wait, so the card never opened.
  it('opens even while focus keeps moving elsewhere on the page', () => {
    const page = loadPage();
    page.fire('save-worked');
    const other = page.el('lookup');
    for (let i = 0; i < 80; i += 1) page.fire('focusout', { target: other });
    assert.equal(page.waiting(), 1);
    page.runTimers();
    assert.equal(page.isOpen(), true);
  });

  it('keeps the wait already running when another save lands', () => {
    const page = loadPage();
    page.fire('save-worked');
    page.fire('save-worked');
    assert.equal(page.waiting(), 1);
  });

  it('waits while a popup, a menu, or a phone panel is open', () => {
    const page = loadPage();
    page.setPopupOpen(true);
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.isOpen(), false);
  });

  it('waits while the sidebar covers the words', () => {
    const page = loadPage();
    page.setSidebar({ open: true, docked: false });
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.isOpen(), false);
  });

  // Seen on the preview: on a wide screen the sidebar sits beside the words,
  // open all the time, and counting it as busy meant the card never opened.
  it('opens while the sidebar is docked beside the words', () => {
    const page = loadPage();
    page.setSidebar({ open: true, docked: true });
    page.fire('save-worked');
    page.runTimers();
    assert.equal(page.isOpen(), true);
  });

  it('checks for popups, the account menu and the phone rhymes', () => {
    const page = loadPage();
    page.fire('save-worked');
    page.runTimers();
    for (const part of ['.modal-overlay:not([hidden])', '#account-menu:not([hidden])', '.main.show-rhymes']) {
      assert.ok(page.checkedFor().includes(part), part);
    }
  });

  it('counts itself shown once as it opens, and never while it waits', () => {
    const page = loadPage();
    page.setPopupOpen(true);
    page.fire('save-worked');
    page.runTimers();
    assert.deepEqual(page.sent, []);

    page.setPopupOpen(false);
    page.fire('save-worked');
    page.runTimers();
    page.fire('save-worked');
    page.runTimers();
    assert.deepEqual(page.sent, [SHOWN]);
  });

  it('opens and still sends a close when the count fails', async () => {
    let isOffline = true;
    const page = loadPage({ failFetch: () => isOffline });
    page.fire('save-worked');
    page.runTimers();
    await page.settle();
    assert.equal(page.isOpen(), true);

    isOffline = false;
    page.el('question-close').fire('click');
    await page.settle();
    assert.deepEqual(page.sent, [{ url: '/api/question', body: { status: 'closed', question: 'drafts' } }]);
  });

  it('marks it closed when the X is tapped, and never opens again', async () => {
    const page = loadPage();
    page.fire('save-worked');
    page.runTimers();
    page.el('question-close').fire('click');
    await page.settle();
    page.runTimers();
    page.fire('save-worked');
    page.runTimers();

    assert.deepEqual(page.sent, [SHOWN, { url: '/api/question', body: { status: 'closed', question: 'drafts' } }]);
    assert.equal(page.isOpen(), false);
    assert.equal(page.context.currentUser.question_due, null);
  });

  it('keeps a close that could not reach the server, and sends it on the next visit', async () => {
    const storage = {};
    const offline = loadPage({ storage, failFetch: url => url === '/api/question' });
    offline.fire('save-worked');
    offline.runTimers();
    offline.el('question-close').fire('click');
    await offline.settle();
    assert.deepEqual(JSON.parse(storage.question_status_pending),
      { userId: 'ann', status: 'closed', question: 'drafts' });

    const next = loadPage({ storage });
    await next.settle();
    next.fire('save-worked');
    next.runTimers();
    assert.deepEqual(next.sent, [{ url: '/api/question', body: { status: 'closed', question: 'drafts' } }]);
    assert.equal(next.isOpen(), false);
    await next.settle();
    assert.equal(storage.question_status_pending, undefined);
  });

  it("drops someone else's unsent close on a shared device, and asks the new writer", async () => {
    const storage = { question_status_pending: JSON.stringify({ userId: 'bob', status: 'closed', question: 'replace' }) };
    const page = loadPage({ storage });
    await page.settle();
    page.fire('save-worked');
    page.runTimers();

    assert.deepEqual(page.sent, [SHOWN]);
    assert.equal(storage.question_status_pending, undefined);
    assert.equal(page.isOpen(), true);
  });

  it('emails the answer with the question, then marks it answered and thanks them', async () => {
    const page = loadPage();
    page.fire('save-worked');
    page.runTimers();
    page.el('question-input').value = '  All the time.  ';
    page.el('question-input').fire('input');
    await page.el('question-form').fire('submit');
    await page.settle();

    assert.deepEqual(page.sent, [
      SHOWN,
      { url: '/api/feedback', body: { message: `[Question: drafts] ${DRAFTS_TEXT}\n\nAll the time.` } },
      { url: '/api/question', body: { status: 'answered', question: 'drafts' } },
    ]);
    assert.equal(page.el('question-sent').hidden, false);
    assert.equal(page.el('question-form').hidden, true);
  });

  it('does not send an empty answer', async () => {
    const page = loadPage();
    page.fire('save-worked');
    page.runTimers();
    page.el('question-input').value = '   ';
    page.el('question-input').fire('input');
    await page.el('question-form').fire('submit');
    assert.deepEqual(page.sent, [SHOWN]);
  });

  it('keeps the card and says so when the email fails, marking nothing', async () => {
    const page = loadPage({ failFetch: url => url === '/api/feedback' });
    page.fire('save-worked');
    page.runTimers();
    page.el('question-input').value = 'Notes app';
    page.el('question-input').fire('input');
    await page.el('question-form').fire('submit');

    assert.deepEqual(page.sent, [SHOWN]);
    assert.equal(page.el('question-error').textContent, "Couldn't send it. Try again in a moment.");
    assert.equal(page.isOpen(), true);
    assert.equal(page.el('question-sent').hidden, true);
  });

  it('closing after Send writes nothing more', async () => {
    const page = loadPage();
    page.fire('save-worked');
    page.runTimers();
    page.el('question-input').value = 'Yes';
    page.el('question-input').fire('input');
    await page.el('question-form').fire('submit');
    await page.settle();
    page.el('question-close').fire('click');
    await page.settle();

    assert.deepEqual(page.sent.map(({ url }) => url), ['/api/question', '/api/feedback', '/api/question']);
  });
});
