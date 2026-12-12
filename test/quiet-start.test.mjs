// A first visit starts quiet: the sidebar, the rhymes and the bar under the
// lyrics (on a phone, the tabs and the bottom bar) come back once the writer
// stops typing.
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

function runQuiet({ text = '', currentUser, NativeShell } = {}) {
  const body = fakeBody(['quiet-start', 'quiet-bar', 'quiet-rail']);
  const listeners = {};
  const lyrics = {
    value: text,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: type => { delete listeners[type]; },
  };
  const docListeners = {};
  const window = { currentUser, NativeShell };
  // A hand-wound clock: only `wait` moves time on.
  let timer = null;
  const setTimeout = (fn, ms) => { timer = { fn, ms }; return timer; };
  const clearTimeout = handle => { if (handle === timer) timer = null; };
  vm.runInNewContext(read('quiet-start.js'), {
    window,
    setTimeout,
    clearTimeout,
    document: {
      body,
      getElementById: () => lyrics,
      addEventListener: (type, fn) => { docListeners[type] = fn; },
    },
  });
  const type = value => { lyrics.value = value; if (listeners.input) listeners.input(); };
  const wait = ms => {
    if (timer && timer.ms <= ms) { const { fn } = timer; timer = null; fn(); }
  };
  const leave = () => { if (listeners.blur) listeners.blur(); };
  return { classes: body.set, type, wait, leave, body, docListeners, window };
}

describe('quiet first visit: boot', () => {
  it('starts quiet on a wide screen with nothing stored', () => {
    assert.deepEqual([...runBoot()].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('on a phone too', () => {
    assert.deepEqual([...runBoot({ wide: false })].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  // The last three outlast a wipe of the others less often, and any of them
  // means someone has signed in or saved here.
  for (const key of ['swag_draft', 'sample_seen', 'first_write_tracked', 'sidebar_open',
    'signed_in_hint', 'first_sign_in_tracked', 'first_save_tracked']) {
    it(`not once ${key} is stored`, () => {
      const set = runBoot({ stored: { [key]: '1' } });
      assert.ok(![...set].some(name => name.startsWith('quiet')));
    });
  }
});

describe('quiet first visit: coming back', () => {
  it('nothing comes back while the words are coming', () => {
    const quiet = runQuiet();
    quiet.type('I');
    quiet.wait(1000);
    quiet.type('I left the porch light on');
    quiet.type('I left the porch light on\nThe way');
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
  });

  it('the rhymes and the bar come back together at a pause', () => {
    const quiet = runQuiet();
    quiet.type('I left the porch light on');
    quiet.wait(1500);
    assert.deepEqual([...quiet.classes], ['quiet-rail']);
  });

  it('or when the writer leaves the page', () => {
    const quiet = runQuiet();
    quiet.type('I left the porch light on');
    quiet.leave();
    assert.deepEqual([...quiet.classes], ['quiet-rail']);
  });

  it('a pause or leaving with no words keeps it quiet', () => {
    const quiet = runQuiet();
    quiet.type('  \n');
    quiet.wait(1500);
    quiet.leave();
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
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

  // iOS can clear the webview's storage, and with it every first-visit
  // mark, while the app's saved sign-in survives. That person is back,
  // not new, and the launch logo is still up when the phone answers.
  it('a sign-in saved in the app ends it, even with the marks wiped', async () => {
    const quiet = runQuiet({ NativeShell: { hasSavedSession: Promise.resolve(true) } });
    await Promise.resolve();
    assert.equal(quiet.classes.size, 0);
  });

  it('the app with no saved sign-in stays quiet', async () => {
    const quiet = runQuiet({ NativeShell: { hasSavedSession: Promise.resolve(false) } });
    await Promise.resolve();
    assert.deepEqual([...quiet.classes].sort(), ['quiet-bar', 'quiet-rail', 'quiet-start']);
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

  it('tucks the phone bar away only when it would cover words', () => {
    assert.match(read('app.js'), /setBottomNavDucked\(scrollTop > 0 && writingReachesBar\)/);
  });

  it('keeps the sidebar folded while quiet', () => {
    assert.match(read('sidebar.js'), /readSidebarPreference\(\) && !isQuiet\)/);
  });

  it('loads quiet-start.js', () => {
    assert.match(read('index.html'), /<script src="quiet-start\.js"><\/script>/);
    assert.match(read('_headers'), /\/quiet-start\.js\n  Cache-Control: no-cache/);
  });
});
