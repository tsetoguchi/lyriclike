// A first visit starts quiet: the sidebar, the rhymes and the bar under the
// lyrics (on a phone, the tabs and the bottom bar) come back as the writer
// writes.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function fakeBody(classes = []) {
  const set = new Set(classes);
  return {
    set,
    classList: {
      add: (...names) => names.forEach(name => set.add(name)),
      remove: (...names) => names.forEach(name => set.delete(name)),
      contains: name => set.has(name),
    },
  };
}

function runBoot({ wide = true, stored = {} } = {}) {
  const body = fakeBody();
  vm.runInNewContext(read('sidebar-boot.js'), {
    document: { body },
    window: { matchMedia: () => ({ matches: wide }) },
    localStorage: { getItem: key => (key in stored ? stored[key] : null) },
  });
  return body.set;
}

function runQuiet({ text = '', currentUser } = {}) {
  const body = fakeBody(['quiet-start', 'quiet-bar', 'quiet-rail']);
  const listeners = {};
  const lyrics = {
    value: text,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: type => { delete listeners[type]; },
  };
  const docListeners = {};
  const window = { currentUser };
  vm.runInNewContext(read('quiet-start.js'), {
    window,
    document: {
      body,
      getElementById: () => lyrics,
      addEventListener: (type, fn) => { docListeners[type] = fn; },
    },
  });
  const type = value => { lyrics.value = value; if (listeners.input) listeners.input(); };
  return { classes: body.set, type, body, docListeners, window };
}

describe('quiet first visit: boot', () => {
  it('starts quiet on a wide screen with nothing stored', () => {
    assert.deepEqual([...runBoot()].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('on a phone too', () => {
    assert.deepEqual([...runBoot({ wide: false })].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  for (const key of ['swag_draft', 'sample_seen', 'first_write_tracked', 'sidebar_open']) {
    it(`not once ${key} is stored`, () => {
      const set = runBoot({ stored: { [key]: '1' } });
      assert.ok(![...set].some(name => name.startsWith('quiet')));
    });
  }
});

describe('quiet first visit: coming back', () => {
  it('rhymes at the first line, the bar at the second', () => {
    const quiet = runQuiet();
    quiet.type('I left the porch light on for you');
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail']);
    quiet.type('I left the porch light on for you\n\n');
    assert.ok(quiet.classes.has('quiet-bar'));
    quiet.type('I left the porch light on for you\nThe way');
    assert.deepEqual([...quiet.classes], ['quiet-rail']);
  });

  it('the rail comes back when the sidebar opens', () => {
    const quiet = runQuiet();
    quiet.body.set.add('sidebar-open');
    quiet.docListeners['sidebar-change']();
    assert.ok(!quiet.classes.has('quiet-rail'));
  });

  it('a signed-in writer gets everything', () => {
    assert.equal(runQuiet({ currentUser: { id: 'u' } }).classes.size, 0);
    const later = runQuiet();
    later.window.currentUser = { id: 'u' };
    later.docListeners['auth-checked']();
    assert.equal(later.classes.size, 0);
  });

  it('the example fills five lines, so it all shows', () => {
    assert.deepEqual([...runQuiet({ text: 'a\nb\nc\nd\ne' }).classes], ['quiet-rail']);
  });
});

describe('quiet first visit: page', () => {
  it('hides the rhymes, the bar and the rail shortcuts', () => {
    const css = read('styles.css');
    assert.match(css, /body\.quiet-start \.rhymes-panel,\n  body\.quiet-start \.resize-handle,\n  body\.quiet-start \.rhymes-chip,\n  body\.quiet-bar \.lyric-bar,\n  body\.quiet-rail #sidebar-rail > :not\(#rail-open-btn\) \{\n    display: none;/);
  });

  it('hides the phone tabs and the bottom bar', () => {
    assert.match(read('styles.css'), /body\.quiet-start \.mobile-tabs,\n  body\.quiet-bar \.bottom-nav \{\n    display: none;/);
  });

  it('keeps the sidebar folded while quiet', () => {
    assert.match(read('sidebar.js'), /readSidebarPreference\(\) && !isQuiet\)/);
  });

  it('loads quiet-start.js', () => {
    assert.match(read('index.html'), /<script src="quiet-start\.js"><\/script>/);
    assert.match(read('_headers'), /\/quiet-start\.js\n  Cache-Control: no-cache/);
  });
});
