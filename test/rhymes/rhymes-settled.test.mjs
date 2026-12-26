// The splash waits for rhymeDataSettled(). It used to answer once the
// dictionary was fetched, while the rhymes were still being indexed, so the
// logo lifted on grey bars. With a word picked it waits for the last slice.
//
//   node --test test/rhymes/rhymes-settled.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const settle = () => new Promise(resolve => setImmediate(resolve));

// app.js needs a whole page to run, so its loading section runs alone.
function loadingSection() {
  const source = read('app.js');
  const start = source.indexOf('let rhymeDataPromise = null;');
  const end = source.indexOf('// A search before then would finish');
  assert.ok(start > 0 && end > start, 'the loading section moved');
  return source.slice(start, end);
}

function loadApp({ word = '', isSplashing = false, slicesNeeded = 3, dictionaryOk = true } = {}) {
  const seen = { batches: 0, drawn: 0, timers: [], waits: [] };
  let clock = 0;
  const nothing = () => {};
  const loaded = () => Promise.resolve();
  const context = {
    rhymeIndex: null, statusEl: {}, DATA_URLS: {}, RHYME_DATA_ERROR_MESSAGE: 'failed',
    INDEX_SLICE_MS: 8, INDEX_SPLASH_SLICE_MS: 50, INDEX_BATCH_WORDS: 250, INDEX_WAIT_MS: 600, SPLASH_CLASS: 'is-splashing',
    document: { documentElement: { classList: { contains: () => isSplashing } } },
    // Each batch of words takes 5ms.
    performance: { now: () => clock },
    fetch: async () => ({ ok: dictionaryOk, json: async () => ({}) }),
    RhymeCore: {
      createRhymeIndex: () => ({}),
      indexMoreWords() { clock += 5; seen.batches += 1; return seen.timers.length + 1 >= slicesNeeded; },
    },
    // Slices ask for no delay; anything longer is a wait.
    setTimeout: (fn, ms) => (ms > 0 ? seen.waits.push({ fn, ms }) : seen.timers.push(fn)),
    console: { error: nothing },
    loadEnglishWords: loaded, loadNameWords: loaded, loadCrudeWords: loaded, loadBlocklist: loaded,
    shownRhymeWord: () => word,
    refreshCurrentResults: () => { seen.drawn += 1; },
    updateGutters: nothing, invalidateInternalRhymeMarks: nothing, renderHighlight: nothing, redrawPreview: nothing,
  };
  vm.runInNewContext(loadingSection(), context);
  return { context, seen };
}

async function isSettled(promise) {
  let isDone = false;
  promise.then(() => { isDone = true; });
  await settle();
  return isDone;
}

describe('rhymeDataSettled', () => {
  it('waits for the last slice when a word is picked', async () => {
    const { context, seen } = loadApp({ word: 'blue' });
    context.ensureRhymeData();
    const settled = context.rhymeDataSettled();
    assert.equal(await isSettled(settled), false);
    seen.timers[0]();
    assert.equal(await isSettled(settled), false);
    seen.timers[1]();
    assert.equal(await isSettled(settled), true);
  });

  it('stops waiting on a slow computer, where the lyrics matter more', async () => {
    const { context, seen } = loadApp({ word: 'blue' });
    context.ensureRhymeData();
    const settled = context.rhymeDataSettled();
    assert.equal(await isSettled(settled), false);
    assert.deepEqual(seen.waits.map(wait => wait.ms), [600]);
    seen.waits[0].fn();
    assert.equal(await isSettled(settled), true);
  });

  it('does not hold the page for rhymes nobody asked for', async () => {
    const { context } = loadApp({ word: '' });
    context.ensureRhymeData();
    assert.equal(await isSettled(context.rhymeDataSettled()), true);
  });

  it('answers at once when nothing asked for the dictionary', async () => {
    assert.equal(await isSettled(loadApp().context.rhymeDataSettled()), true);
  });

  it('answers when the dictionary fails, so the logo still lifts', async () => {
    const { context } = loadApp({ word: 'blue', dictionaryOk: false });
    context.ensureRhymeData();
    assert.equal(await isSettled(context.rhymeDataSettled()), true);
  });
});

describe('indexing', () => {
  it('takes longer slices under the splash, where there is nothing to type in', async () => {
    const page = loadApp();
    const splash = loadApp({ isSplashing: true });
    for (const { context } of [page, splash]) context.ensureRhymeData();
    await settle();
    assert.equal(page.seen.batches, 2);
    assert.equal(splash.seen.batches, 10);
  });
});

describe('the splash', () => {
  it('asks about the rhymes after the notebook opens, which picks the last word', () => {
    const source = read('splash.js');
    const body = source.slice(source.indexOf('async function whenAccountPageReady'));
    const opened = body.indexOf('await notebookOpened');
    assert.ok(opened > 0 && opened < body.indexOf('rhymesSettled()'));
  });
});
