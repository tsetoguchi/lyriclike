// Deleting your own page: it goes at once and waits a few seconds before the
// server hears, so the notice can offer Undo (pending-delete.js, storage.js).
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const PendingDelete = require('../pending-delete.js');
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

function fakeClock() {
  let next = 1;
  const timers = new Map();
  return {
    setTimer: (fn, ms) => { const id = next++; timers.set(id, { fn, ms }); return id; },
    clearTimer: id => timers.delete(id),
    fire() { for (const [id, { fn }] of [...timers]) { timers.delete(id); fn(); } },
    count: () => timers.size,
    lastMs: () => [...timers.values()].at(-1)?.ms,
  };
}

function setup() {
  const clock = fakeClock();
  const sent = [];
  const restored = [];
  const pending = PendingDelete.create({
    send: page => { sent.push(page.id); return 'sent'; },
    restore: page => restored.push(page.id),
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  return { clock, sent, restored, pending };
}

describe('pending delete', () => {
  it('sends nothing until the Undo runs out', () => {
    const { clock, sent, pending } = setup();
    pending.hold({ id: 'a' });
    assert.deepEqual(sent, []);
    assert.equal(clock.lastMs(), PendingDelete.UNDO_WINDOW_MS);
    clock.fire();
    assert.deepEqual(sent, ['a']);
    assert.equal(pending.isWaiting('a'), false);
  });

  it('Undo restores the page and never sends it', () => {
    const { clock, sent, restored, pending } = setup();
    pending.hold({ id: 'a' });
    assert.equal(pending.undo(), true);
    assert.equal(clock.count(), 0);
    clock.fire();
    assert.deepEqual(sent, []);
    assert.deepEqual(restored, ['a']);
    assert.equal(pending.undo(), false);
  });

  it('a second delete sends the first at once', () => {
    const { clock, sent, pending } = setup();
    pending.hold({ id: 'a' });
    pending.hold({ id: 'b' });
    assert.deepEqual(sent, ['a']);
    assert.equal(pending.isWaiting('b'), true);
    assert.equal(clock.count(), 1);
  });

  it('sendNow sends the waiting page once', () => {
    const { clock, sent, pending } = setup();
    assert.equal(pending.sendNow(), null);
    pending.hold({ id: 'a' });
    assert.equal(pending.sendNow(), 'sent');
    clock.fire();
    assert.deepEqual(sent, ['a']);
  });
});

describe('deleting a page in the app', () => {
  const storage = read('storage.js');

  it('no longer says it cannot be undone', () => {
    assert.doesNotMatch(storage, /cannot be undone/);
  });

  it('offers Undo in the page notice', () => {
    assert.match(storage, /label: 'Undo', onClick: \(\) => pendingDelete\.undo\(\)/);
  });

  it('sends a waiting delete when the tab closes and before sign-out', () => {
    assert.match(storage, /addEventListener\('pagehide', \(\) => pendingDelete\.sendNow\(\)\)/);
    assert.match(storage, /async function confirmSignOut\(\) \{\n  await pendingDelete\.sendNow\(\);/);
    assert.match(storage, /method: 'DELETE', keepalive: true/);
  });

  it('Create page never reopens a page waiting to be deleted', () => {
    assert.match(storage, /!pendingDelete\.isWaiting\(lyric\.id\)/);
  });

  it('still asks before leaving a shared page', () => {
    assert.match(storage, /heading: LEAVE_LYRIC_HEADING/);
  });

  it('loads pending-delete.js before storage.js', () => {
    const html = read('index.html');
    const at = name => html.indexOf(`<script src="${name}"></script>`);
    assert.ok(at('pending-delete.js') > 0 && at('pending-delete.js') < at('storage.js'));
    assert.match(read('_headers'), /\/pending-delete\.js\n  Cache-Control: no-cache/);
  });

  it('keeps a hidden page out of the notebook list', () => {
    const list = read('notebook-list.js');
    assert.match(list, /allLyrics\.filter\(lyric => !hiddenIds\.has\(lyric\.id\)\)/);
    assert.match(list, /hide: id => setHidden\(id, true\)/);
  });
});
