// A new page kept things from the page before it: the rhymes button still
// named the last song's word, and the title being typed was an empty grey
// box. Runs the real functions out of storage.js, which needs a whole page to
// run itself.
//
//   node --test test/editor/new-page.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const STORAGE = read('storage.js');
const CSS = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;

function functionSource(name) {
  const start = STORAGE.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `storage.js has no ${name}()`);
  return STORAGE.slice(start, STORAGE.indexOf('\n}\n', start) + 3);
}

// The Create page steps, with the page around them left out. `calls` is what
// happened, in order.
function loadCreate({ isBlankOpen = false, blankPageId = null, loadStatus = HTTP_OK, canLeave = true } = {}) {
  const calls = [];
  const note = name => (...args) => { calls.push([name, ...args].join(' ')); };
  const page = {
    HTTP_OK, DEFAULT_TITLE: 'Untitled', isTitleHeld: false,
    titleEl: { focus: note('focus title') },
    Sidebar: { close() {} },
    trackEvent() {}, saveDraft() {}, saveNewLyric() {},
    holdTitleForNewPage() {}, releaseHeldTitle() {},
    isOpenPageEmptyUntitled: () => isBlankOpen,
    showOpenPageForWriting: () => true,
    findEmptyUntitledPageId: async () => blankPageId,
    loadLyric: async (id) => { calls.push(`load ${id}`); return loadStatus; },
    flushSave: async () => canLeave,
    startBlankPage: note('blank page'),
    resetRhymesPanel: note('reset rhymes'),
  };
  page.window = page;
  vm.runInNewContext(['createLyric', 'openEmptyUntitledPage'].map(functionSource).join('\n'), page);
  return { page, calls };
}

function rule(selector) {
  const found = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, name]) => name.trim() === selector);
  assert.ok(found, `styles.css has no rule for ${selector}`);
  return found[2];
}

describe('the rhymes on a new page', () => {
  it('lets go of the last page\'s word', async () => {
    const { page, calls } = loadCreate();
    await page.createLyric();
    assert.ok(calls.indexOf('reset rhymes') > calls.indexOf('blank page Untitled'), calls.join(', '));
  });

  it('lets go of it when Create page goes back to a blank page', async () => {
    const { page, calls } = loadCreate({ blankPageId: 'blank-1' });
    await page.createLyric();
    assert.ok(calls.indexOf('reset rhymes') > calls.indexOf('load blank-1'), calls.join(', '));
  });

  it('keeps it while the old page stays open', async () => {
    const { page, calls } = loadCreate({ canLeave: false });
    await page.createLyric();
    assert.ok(!calls.includes('reset rhymes'));
  });
});

describe('the title of an unnamed page', () => {
  it('says Untitled in quiet ink while the cursor is in it', () => {
    const words = rule('#lyrics-panel-title:empty:focus::before');
    assert.match(words, /content: attr\(data-placeholder\)/);
    assert.match(words, /color: var\(--ink-faded\)/);
  });

  // Out of the text's flow, so the cursor sits before the word, not after it.
  it('keeps the cursor at the start', () => {
    const words = rule('#lyrics-panel-title:empty:focus::before');
    assert.match(words, /float: left/);
    assert.match(words, /height: 0/);
  });

  // Browsers leave a line break behind once every letter is erased, and a
  // title holding one isn't empty to the style sheet.
  it('says Untitled again once every letter is erased', () => {
    const cleared = [];
    const page = { titleEl: { textContent: '', replaceChildren: () => cleared.push('clear') } };
    vm.runInNewContext(functionSource('emptyErasedTitle'), page);
    page.emptyErasedTitle();
    assert.deepEqual(cleared, ['clear']);
    page.titleEl.textContent = 'Hi';
    page.emptyErasedTitle();
    assert.equal(cleared.length, 1);
    assert.match(STORAGE, /titleEl\.addEventListener\('input', emptyErasedTitle\);/);
  });

  it('draws no box around it', () => {
    const box = rule('#lyrics-panel-title:empty:focus');
    assert.match(box, /background: none/);
    assert.match(box, /box-shadow: none/);
  });
});

describe('the rhymes button before its script has run', () => {
  it('says what to do, not "Rhymes for Rhymes"', () => {
    const html = read('index.html');
    const chip = html.slice(html.indexOf('id="rhymes-chip"'), html.indexOf('id="rhymes-button-note"'));
    assert.match(chip, /class="rhymes-chip is-empty"/);
    assert.match(chip, />Tap a word for rhymes</);
  });
});
