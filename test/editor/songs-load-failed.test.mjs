// When the songs could not be fetched, a signed-in writer used to see a
// blank "Write your lyrics" page, as if their songs were gone. The page now
// says what happened and offers another try. Runs the real functions out of
// storage.js, which needs a whole page to run itself.
//
//   node --test test/editor/songs-load-failed.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const STORAGE = read('storage.js');
const SONG = { id: 'p1', title: 'Porch Light' };

function functionSource(name) {
  const start = STORAGE.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `storage.js has no ${name}()`);
  return STORAGE.slice(start, STORAGE.indexOf('\n}\n', start) + 3);
}

function topLevel(name) {
  const line = STORAGE.match(new RegExp(`^(?:const|let) ${name} = .*;$`, 'm'));
  assert.ok(line, `storage.js has no ${name}`);
  return line[0].replace(/^const|^let/, 'var');
}

// list: what NotebookList.load() gives; status: what opening the first song
// answers; isPadUnused: false when a draft with words is on screen.
async function openNotebook({ list, status = 200, isPadUnused = true, isOffline = false }) {
  const classes = new Set();
  const seen = { notices: [], reloads: 0, classes };
  const context = {
    HTTP_OK: 200, HTTP_UNAUTHORIZED: 401, HTTP_NOT_FOUND: 404, NOT_SHOWN: -1,
    document: { body: { classList: { add: c => classes.add(c), remove: c => classes.delete(c) } } },
    window: { location: { reload: () => { seen.reloads += 1; } } },
    PageNotice: {
      show: (text, actions = [], options = {}) => seen.notices.push({ text, actions, options }),
      hide() {},
    },
    NotebookList: { load: async () => list },
    whenScriptsReady: async () => {}, refreshSharingUi() {}, reconcileRestoredDraft: async () => {},
    saveSignedOutWords() {}, isPadUnused: () => isPadUnused, isOffline: () => isOffline,
    loadLyric: async () => status,
  };
  const constants = ['LOAD_FAILED_CLASS', 'SONGS_FAILED_MESSAGE', 'RETRY_LOAD_LABEL'];
  const functions = ['openNotebookPage', 'openFirstSong', 'showSongsFailed', 'clearPageNotice'];
  vm.runInNewContext([...constants.map(topLevel), ...functions.map(functionSource)].join('\n'), context);
  await context.openNotebookPage();
  return { context, seen };
}

describe('songs that would not load', () => {
  const FAILURES = {
    'the list': { list: null },
    'the first song (server error)': { list: [SONG], status: 500 },
    'the first song (no answer)': { list: [SONG], status: 0 },
  };
  for (const [what, setup] of Object.entries(FAILURES)) {
    it(`says so, and hides the blank page, when it is ${what}`, async () => {
      const { seen } = await openNotebook(setup);
      assert.equal(seen.notices.length, 1);
      assert.match(seen.notices[0].text, /Couldn't open your songs/);
      assert.equal(seen.notices[0].options.closable, false);
      assert.equal(seen.classes.size, 1);
      seen.notices[0].actions[0].onClick();
      assert.equal(seen.reloads, 1);
    });
  }

  const QUIET = {
    'the song opened': { list: [SONG] },
    'the notebook is empty': { list: [] },
    'the sign-in ran out, which has its own notice': { list: undefined },
    'the first song is gone': { list: [SONG], status: 404 },
    'the sign-in ran out on the song': { list: [SONG], status: 401 },
    'the device is offline, which waits and asks again': { list: null, isOffline: true },
    'words are on screen': { list: null, isPadUnused: false },
  };
  for (const [when, setup] of Object.entries(QUIET)) {
    it(`says nothing when ${when}`, async () => {
      const { seen } = await openNotebook(setup);
      assert.equal(seen.notices.length, 0);
      assert.equal(seen.classes.size, 0);
    });
  }

  it('gives the page back once another one opens', async () => {
    const { context, seen } = await openNotebook({ list: null });
    context.clearPageNotice();
    assert.equal(seen.classes.size, 0);
  });
});

// On a phone page-head.js moves the title and the notice into the lyrics
// area, so hiding the whole area would hide the notice with it.
describe('what is hidden', () => {
  it('is never the page head, which holds the notice', () => {
    const rule = read('styles.css').match(/^\.songs-load-failed [^{]*\{[^}]*\}/m);
    assert.ok(rule, 'no .songs-load-failed rule');
    assert.match(rule[0], /visibility: hidden/);
    assert.match(rule[0], /\.lyrics-area > :not\(\.page-head\)/);
    assert.doesNotMatch(rule[0], /\.lyrics-area,/);
  });
});

// notebook-list.js: null for a failure, nothing for a sign-in that ran out.
describe('NotebookList.load', () => {
  function fakeElement() {
    return {
      classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
      addEventListener() {}, querySelector: () => fakeElement(), querySelectorAll: () => [], focus() {},
    };
  }

  function loadWith(fetch) {
    const document = { ...fakeElement(), readyState: 'complete', getElementById: () => fakeElement() };
    const window = {
      document, fetch, navigator: { onLine: true }, currentUser: { email: 'ann@example.com' }, OpenPage: {},
      localStorage: { getItem: () => null, setItem() {} }, escapeHtml: text => text,
      setTimeout: () => 0, clearTimeout() {}, readMotionMs: () => 0,
    };
    window.window = window;
    vm.runInNewContext(read('notebook-list.js'), window);
    return window.NotebookList.load();
  }

  it('answers null when the server fails or never answers', async () => {
    assert.equal(await loadWith(async () => ({ ok: false, status: 500 })), null);
    assert.equal(await loadWith(async () => { throw new Error('no answer'); }), null);
  });

  it('answers nothing when the sign-in ran out', async () => {
    assert.equal(await loadWith(async () => ({ ok: false, status: 401 })), undefined);
  });
});
