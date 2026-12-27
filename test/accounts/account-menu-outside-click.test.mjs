// A click outside the account menu closes it (auth.js). The "Log out" question
// opens over the menu from inside it, so a click in there is not outside:
// Cancel goes back to the menu, still open.
//
//   node --test "test/accounts/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { loadMobileView } from '../support/mobile-view.mjs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SOURCE = read('auth.js');

function fakeElement() {
  return {
    style: {}, textContent: '', parentElement: null, hidden: false,
    classList: { add() {}, remove() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {},
  };
}

// Loads auth.js signed out with the menu open, and hands back a way to click.
async function openMenu() {
  const elements = new Map();
  const clicks = [];
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, fakeElement());
      return elements.get(id);
    },
    addEventListener(type, listener) {
      if (type === 'click') clicks.push(listener);
    },
    dispatchEvent() {},
    body: fakeElement(),
    documentElement: fakeElement(),
    visibilityState: 'visible',
  };
  const context = {
    document,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    Event: class {},
    NotebookList: { load() {}, refreshPageCount() {} },
    setSignedInProperty() {},
    trackEventOnce() {},
    openNotebook() {},
  };
  context.window = context;
  loadMobileView(context);
  vm.runInNewContext(SOURCE, context);
  await new Promise(resolve => setImmediate(resolve));
  const menu = document.getElementById('account-menu');
  menu.hidden = false;

  // A click whose only parent worth naming is the one given.
  function clickInside(parent) {
    const closest = (selectors) => (selectors.split(',').some((one) => one.trim() === parent) ? {} : null);
    for (const listener of clicks) listener({ target: { closest } });
  }
  return { menu, clickInside };
}

describe('a click while the account menu is open', () => {
  it('closes the menu when it lands elsewhere', async () => {
    const { menu, clickInside } = await openMenu();
    clickInside('.lyrics-area');
    assert.equal(menu.hidden, true);
  });

  it('keeps the menu when it lands in the question opened from it', async () => {
    const { menu, clickInside } = await openMenu();
    clickInside('#dialog-overlay');
    assert.equal(menu.hidden, false);
  });

  it('names the question by the id the page gives it', () => {
    assert.match(read('index.html'), /id="dialog-overlay"/);
  });
});
