// The account menu's Song reminders switch (song-reminders.js): it flips at
// once with the switches' light tap, readied at the touch; a save that fails
// slides it back with the error buzz and a line saying so, which goes again
// once a try saves.
//
//   node --test test/editor/song-reminders-switch.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../song-reminders.js', import.meta.url), 'utf8');
const FAILED_TEXT = "Couldn't save. Try again.";

function makeElement() {
  const attributes = {};
  const handlers = {};
  return {
    hidden: false,
    textContent: '',
    handlers,
    setAttribute: (name, value) => { attributes[name] = value; },
    getAttribute: name => attributes[name],
    addEventListener: (type, handler) => { handlers[type] = handler; },
  };
}

// The switch for a signed-in writer with reminders on. `answers` is the
// server's reply to each save in turn: true saved, false refused.
function loadSwitch(answers) {
  const button = makeElement();
  const errorEl = makeElement();
  const felt = [];
  const user = { reminders_on: true };
  const window = {
    currentUser: user,
    AppHaptics: new Proxy({}, { get: (_, moment) => () => felt.push(moment) }),
  };
  const document = {
    getElementById: id => ({ 'reminders-toggle-btn': button, 'reminders-error': errorEl })[id] || null,
    addEventListener: () => {},
  };
  const replies = [...answers];
  const fetch = async (url, { body }) => {
    if (!replies.shift()) return { ok: false, status: 500 };
    return { ok: true, json: async () => ({ user: { reminders_on: JSON.parse(body).on } }) };
  };
  vm.runInNewContext(SOURCE, { window, document, fetch, String, JSON, Error });
  // One press: the finger's touch, its click, and the save's reply.
  async function press() {
    button.handlers.pointerdown({ pointerType: 'touch' });
    button.handlers.click({});
    await new Promise(resolve => setImmediate(resolve));
  }
  return { button, errorEl, felt, user, press };
}

describe('the Song reminders switch', () => {
  it('flips with a light tap, readied as the finger touches', async () => {
    const reminders = loadSwitch([true]);
    await reminders.press();
    assert.equal(reminders.button.getAttribute('aria-checked'), 'false');
    assert.equal(reminders.user.reminders_on, false);
    assert.deepEqual(reminders.felt, ['prepareTap', 'tap']);
    assert.equal(reminders.errorEl.textContent, '');
  });

  it('slides back with the error buzz when the save fails, and says so', async () => {
    const reminders = loadSwitch([false]);
    await reminders.press();
    assert.equal(reminders.button.getAttribute('aria-checked'), 'true');
    assert.equal(reminders.user.reminders_on, true);
    assert.deepEqual(reminders.felt, ['prepareTap', 'tap', 'error']);
    assert.equal(reminders.errorEl.textContent, FAILED_TEXT);
  });

  it('takes the line away once a try saves', async () => {
    const reminders = loadSwitch([false, true]);
    await reminders.press();
    await reminders.press();
    assert.equal(reminders.button.getAttribute('aria-checked'), 'false');
    assert.equal(reminders.errorEl.textContent, '');
  });
});
