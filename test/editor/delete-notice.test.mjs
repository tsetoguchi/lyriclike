// The extension hook's delete notice: a line an extension script sets that
// the account delete dialog shows above its confirm field. These run the real
// dialog.js, account-security.js and extensions.js against a small fake page.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const SCRIPTS = ['dialog.js', 'account-security.js', 'slot-inputs.js', 'extensions.js'];
const NOTICE = 'Stop the renewal in Settings first, or it keeps going.';
const PASSWORD = 'correct horse battery';
const DELETE_BUTTON_ID = 'settings-delete-account-btn';
const OK_STATUS = 200;

function readScript(name) {
  return readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
}

class FakeElement {
  constructor() {
    this.hidden = false;
    this.textContent = '';
    this.value = '';
    this.disabled = false;
    this.listeners = {};
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, isOn) => (isOn ? classes.add(name) : classes.delete(name)),
    };
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  fire(type, event = {}) {
    for (const listener of this.listeners[type] || []) listener({ target: this, ...event });
  }

  focus() {}
  select() {}
  reset() {}
  setAttribute() {}
  removeAttribute() {}
  appendChild() {}
}

function fakeDocument() {
  const elements = new Map();
  const document = new FakeElement();
  document.getElementById = (id) => {
    if (!elements.has(id)) elements.set(id, new FakeElement());
    return elements.get(id);
  };
  document.createElement = () => new FakeElement();
  document.head = new FakeElement();
  return document;
}

function flush() {
  return new Promise(resolve => setImmediate(resolve));
}

function fakeStorage() {
  const items = new Map();
  return {
    getItem: key => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => items.set(key, String(value)),
  };
}

// One page, signed in to an account with a password. `answer` is what
// DELETE /api/account answers with; `user` adds to the signed-in account.
function loadPage({ answer = {}, user = {}, storage = fakeStorage() } = {}) {
  const document = fakeDocument();
  const requests = [];
  const page = { document, requests, warnings: [], hasEnded: false, notices: [] };
  const context = {
    document,
    localStorage: storage,
    setTimeout: () => 0,
    console: { warn: (...args) => page.warnings.push(args) },
    currentUser: { email: 'ann@example.com', has_password: true, ...user },
    endSession: () => { page.hasEnded = true; },
    PageNotice: { show: text => page.notices.push(text), hide() {} },
    fetch: async (url, init) => {
      requests.push({ url, init });
      return { status: OK_STATUS, json: async () => answer };
    },
  };
  context.window = context;
  Object.assign(context, motionGlobals);
  vm.createContext(context);
  for (const script of SCRIPTS) vm.runInContext(readScript(script), context);
  page.hooks = context.siteExtensions;
  page.dialog = context.Dialog;
  page.notice = () => document.getElementById('dialog-notice');
  page.openDelete = () => document.getElementById(DELETE_BUTTON_ID).fire('click');
  return page;
}

describe('the delete notice extension hook', () => {
  it('hooks report version 12', () => {
    assert.equal(loadPage().hooks.version, 12);
  });

  it('the delete dialog shows the notice an extension set', () => {
    const page = loadPage();
    page.hooks.setDeleteNotice(NOTICE);
    page.openDelete();
    assert.equal(page.notice().textContent, NOTICE);
    assert.equal(page.notice().hidden, false);
  });

  it('the delete dialog shows no notice by default', () => {
    const page = loadPage();
    page.openDelete();
    assert.equal(page.notice().textContent, '');
    assert.equal(page.notice().hidden, true);
  });

  it('setDeleteNotice(null) clears it', () => {
    const page = loadPage();
    page.hooks.setDeleteNotice(NOTICE);
    page.hooks.setDeleteNotice(null);
    page.openDelete();
    assert.equal(page.notice().hidden, true);
  });

  it('refuses a notice that is not text, and keeps the one set before', () => {
    const page = loadPage();
    page.hooks.setDeleteNotice(NOTICE);
    page.hooks.setDeleteNotice({ html: '<b>no</b>' });
    page.openDelete();
    assert.equal(page.notice().textContent, NOTICE);
    assert.equal(page.warnings.length, 1);
  });

  it('other dialogs never show the notice', async () => {
    const page = loadPage();
    page.hooks.setDeleteNotice(NOTICE);
    page.openDelete();
    page.document.getElementById('dialog-cancel').fire('click');
    await flush();
    page.dialog.open({ heading: 'Rename page', confirmLabel: 'OK' });
    assert.equal(page.notice().hidden, true);
  });

  it('deleting still works with a notice shown', async () => {
    const page = loadPage();
    page.hooks.setDeleteNotice(NOTICE);
    page.openDelete();
    page.document.getElementById('dialog-input').value = PASSWORD;
    page.document.getElementById('dialog-confirm').fire('click');
    await flush();
    assert.equal(page.requests.length, 1);
    assert.equal(page.requests[0].url, '/api/account');
    assert.equal(page.requests[0].init.method, 'DELETE');
    assert.deepEqual(JSON.parse(page.requests[0].init.body), { password: PASSWORD });
    assert.equal(page.hasEnded, true);
  });
});

describe('the 14-day wait on the page', () => {
  // 2026-12-28 12:00 UTC.
  const DELETE_AFTER = Date.UTC(2026, 11, 28, 12);

  async function confirmDelete(page) {
    page.openDelete();
    page.document.getElementById('dialog-input').value = PASSWORD;
    page.document.getElementById('dialog-confirm').fire('click');
    await flush();
  }

  it('the delete dialog says 14 days and how to keep the account', () => {
    const page = loadPage();
    page.openDelete();
    const message = page.document.getElementById('dialog-message').textContent;
    assert.match(message, /in 14 days/);
    assert.match(message, /Sign in before then to keep it/);
    assert.doesNotMatch(message, /cannot be undone/);
  });

  it('after deleting, the page says the date', async () => {
    const page = loadPage({ answer: { delete_after: DELETE_AFTER } });
    await confirmDelete(page);
    assert.equal(page.hasEnded, true);
    assert.deepEqual(page.notices,
      ['Your account will be deleted on December 28, 2026. Sign in before then to keep it.']);
  });

  it('a sign-in that kept the account says so once', () => {
    const storage = fakeStorage();
    const keptAt = Date.now() - 1000;
    const first = loadPage({ user: { deletion_cancelled_at: keptAt }, storage });
    first.document.fire('notebook-opened');
    assert.deepEqual(first.notices, ["Welcome back. Your account won't be deleted."]);

    const reload = loadPage({ user: { deletion_cancelled_at: keptAt }, storage });
    reload.document.fire('notebook-opened');
    assert.deepEqual(reload.notices, []);
  });

  it('says nothing for an account that was never going, or was kept long ago', () => {
    const never = loadPage({ user: { deletion_cancelled_at: null } });
    never.document.fire('notebook-opened');
    const old = loadPage({ user: { deletion_cancelled_at: Date.now() - 2 * 60 * 60 * 1000 } });
    old.document.fire('notebook-opened');
    assert.deepEqual([...never.notices, ...old.notices], []);
  });
});
