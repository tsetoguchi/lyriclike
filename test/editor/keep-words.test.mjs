// Words were lost when the page they were on went away before they were saved:
// typed while another page was loading, or on a page whose save had failed.
// Runs the real functions out of storage.js, which needs a whole page to run
// itself.
//
//   node --test test/editor/keep-words.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const STORAGE = readFileSync(new URL('../../storage.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function functionSource(name) {
  const start = STORAGE.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `storage.js has no ${name}()`);
  return STORAGE.slice(start, STORAGE.indexOf('\n}\n', start) + 3);
}

const FUNCTIONS = [
  'loadLyric', 'openLyricWhenOnline', 'openLyric', 'saveWordsTypedMeanwhile', 'flushSave',
  'hasWordsAtRisk', 'isEmptyNewPage', 'hasUnsavedEdits', 'deleteLyric', 'tellRequestFailed',
];

// A page 'open' on screen, saved at revision 1 as "saved". `server` holds what
// each page answers; `save` is what a save does.
function loadPage({ save, revision = 1, isPadUnused = false } = {}) {
  const textarea = { value: 'saved' };
  const seen = { shown: [], notices: [], saves: [], dialogs: [], scheduled: 0 };
  const answers = new Map();
  const page = {
    REQUEST_FAILED: 0, NOT_SHOWN: -1, HTTP_UNAUTHORIZED: 401, HTTP_NOT_FOUND: 404, UNSAVED_LEAVE_MESSAGE: 'not saved yet',
    REQUEST_FAILED_HEADING: 'no', REQUEST_FAILED_MESSAGE: 'no', DELETE_LYRIC_HEADING: 'Delete page',
    DEFAULT_TITLE: 'Untitled',
    currentLyricId: 'open', currentRevision: revision, lastSavedBody: 'saved', wantedLyricId: null,
    pendingConflict: null, isLiveDraft: false, isEditorLocked: false, saveTimer: null,
    setTimeout: () => 1, clearTimeout() {}, readMotionMs: () => 0,
    document: { getElementById: () => textarea },
    window: { currentUser: { id: 'u' } },
    NotebookList: { mark() {}, markLoading() {}, load() {} },
    Sidebar: { close() {} },
    PageNotice: { show: text => seen.notices.push(text) },
    Dialog: { open: async (box) => { seen.dialogs.push(box.heading); return true; } },
    takePrefetchedLyric: () => null,
    fetchLyric: id => new Promise((resolve) => {
      answers.set(id, () => resolve({ ok: true, status: 200, json: async () => ({ id, body: `words of ${id}`, revision: 1 }) }));
    }),
    isOffline: () => false, isLive: () => false, isRoomSaved: () => false, isPageBlocked: () => false,
    isSampleShowing: () => false, isPadUnused: () => isPadUnused && textarea.value === 'saved',
    waitForSaves: async () => {}, titleForName: title => title,
    scheduleSave: () => { seen.scheduled += 1; },
    startBlankPage: () => seen.shown.push('blank'),
    showLyric: (lyric) => {
      seen.shown.push(lyric.id);
      page.currentLyricId = lyric.id;
      page.lastSavedBody = lyric.body;
      textarea.value = lyric.body;
    },
    keepMineAsCopy: async () => { seen.saves.push(`copy: ${textarea.value}`); page.lastSavedBody = textarea.value; return true; },
    performSave: async () => {
      seen.saves.push(textarea.value);
      if (save) return save(page);
      page.lastSavedBody = textarea.value;
      return undefined;
    },
  };
  vm.runInNewContext(FUNCTIONS.map(functionSource).join('\n'), page);
  const settle = async () => { for (let i = 0; i < 20; i += 1) await null; };
  return { page, textarea, seen, settle, answer: async (id) => { answers.get(id)(); await settle(); } };
}

describe('a page that is slow to open', () => {
  it('saves what is typed while it is on its way', async () => {
    const { page, textarea, seen, settle, answer } = loadPage();
    page.loadLyric('next');
    await settle();
    textarea.value = 'saved and more';
    await answer('next');
    assert.deepEqual(seen.saves, ['saved and more']);
    assert.deepEqual(seen.shown, ['next']);
  });

  it('stays away when a newer tap opened another page', async () => {
    const { page, seen, settle, answer } = loadPage();
    page.loadLyric('slow');
    await settle();
    page.loadLyric('quick');
    await settle();
    await answer('quick');
    await answer('slow');
    assert.deepEqual(seen.shown, ['quick']);
  });

  it('stays away when the writer started typing on an unused pad', async () => {
    const { page, textarea, seen, settle, answer } = loadPage({ isPadUnused: true });
    const status = page.loadLyric('first', { onlyIfUnused: true });
    await settle();
    textarea.value = 'quick idea';
    await answer('first');
    assert.equal(await status, -1);
    assert.deepEqual(seen.shown, []);
  });

  it('does not put older words back when it is the open page itself', async () => {
    const { page, textarea, seen, settle, answer } = loadPage();
    page.loadLyric('open');
    await settle();
    textarea.value = 'saved and more';
    await answer('open');
    assert.deepEqual(seen.shown, []);
    assert.equal(textarea.value, 'saved and more');
  });
});

describe('leaving a page', () => {
  it('is refused while its words cannot be saved', async () => {
    const { page, textarea, seen } = loadPage({ save: () => {} });
    textarea.value = 'saved and more';
    assert.equal(await page.flushSave(), false);
    assert.deepEqual(seen.notices, ['not saved yet']);
  });

  it('keeps the words as a copy when the save meets a newer version', async () => {
    const { page, textarea, seen } = loadPage({ save: (at) => { at.pendingConflict = {}; } });
    textarea.value = 'mine';
    assert.equal(await page.flushSave(), true);
    assert.deepEqual(seen.saves, ['mine', 'copy: mine']);
  });

  it('is free when nothing was written', async () => {
    const { page, textarea } = loadPage({ revision: null, save: () => {} });
    textarea.value = '  ';
    assert.equal(await page.flushSave(), true);
  });

  it('saves a page the writer emptied', async () => {
    const { page, textarea } = loadPage();
    textarea.value = '';
    assert.equal(page.isEmptyNewPage(), false);
    assert.equal(await page.flushSave(), true);
    assert.equal(page.lastSavedBody, '');
  });
});

describe('a delete the server refused', () => {
  it('keeps the page on screen, says so, and saves its words', async () => {
    const { page, textarea, seen } = loadPage();
    page.sendDelete = async () => ({ ok: false, status: 500 });
    textarea.value = 'saved and more';
    await page.deleteLyric({ id: 'open', title: 'Song' });
    assert.deepEqual(seen.shown, []);
    assert.deepEqual(seen.dialogs, ['Delete page', 'no']);
    assert.equal(seen.scheduled, 1);
  });

  it('is no refusal when the page was gone already', async () => {
    const { page, seen } = loadPage();
    page.sendDelete = async () => ({ ok: false, status: 404 });
    await page.deleteLyric({ id: 'open', title: 'Song' });
    assert.deepEqual(seen.shown, ['blank']);
    assert.deepEqual(seen.dialogs, ['Delete page']);
  });
});
