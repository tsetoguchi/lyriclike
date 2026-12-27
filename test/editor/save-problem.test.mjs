// A save that failed used to read like one that worked: the same small grey
// text beside the title. It now stands out and offers another try. Runs the
// real functions out of storage.js, which needs a whole page to run itself.
//
//   node --test test/editor/save-problem.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const STORAGE = read('storage.js');
const PROBLEM_CLASS = 'is-problem';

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

function fakeElement(tag = 'span') {
  const classes = new Set();
  let text = '';
  return {
    tag, children: [], listeners: {}, attributes: {},
    classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
    set textContent(value) { text = value; this.children = []; },
    get textContent() { return text + this.children.map(child => child.textContent).join(''); },
    append(...nodes) { this.children.push(...nodes); },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    focus() { this.isFocused = true; },
  };
}

function loadIndicator(names = [], globals = {}) {
  const indicator = fakeElement();
  const lyrics = fakeElement('textarea');
  const timers = new Map();
  const context = {
    document: {
      getElementById: id => (id === 'save-indicator' ? indicator : lyrics),
      createElement: fakeElement,
    },
    setTimeout: (fn) => { const id = timers.size + 1; timers.set(id, fn); return id; },
    clearTimeout: id => timers.delete(id),
    NotebookList: { refreshIfBehind() {} },
    SavePill: { show() {}, follow() {} },
    ...globals,
  };
  const constants = ['SAVE_FAILED_STATUS', 'RETRY_SAVE_LABEL', 'SAVE_PROBLEM_CLASS', 'SAVED_NOTE_MS', 'savedNoteTimer'];
  const functions = ['setSaveIndicator', 'drawSaveStatus', 'showSaveProblem', 'saveRetryButton', 'showSaved', ...names];
  vm.runInNewContext([...constants.map(topLevel), ...functions.map(functionSource)].join('\n'), context);
  const button = () => indicator.children.find(child => child.tag === 'button');
  const runTimers = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  return { context, indicator, lyrics, button, runTimers };
}

describe('a save that failed', () => {
  it('stands out, says so, and is read aloud', () => {
    const { context, indicator } = loadIndicator();
    context.showSaveProblem(() => {});
    assert.ok(indicator.classList.contains(PROBLEM_CLASS));
    assert.match(indicator.textContent, /^Not saved\./);
    assert.equal(indicator.children[0].attributes.role, 'alert');
  });

  it('tries again when asked, and hands the cursor back to the lyrics', () => {
    const { context, lyrics, button } = loadIndicator();
    let tries = 0;
    context.showSaveProblem(() => { tries += 1; });
    assert.equal(button().textContent, 'Try again');
    button().listeners.click();
    assert.equal(tries, 1);
    assert.equal(lyrics.isFocused, true);
  });

  it('has no button when the page notice already holds the choice', () => {
    const { context, button } = loadIndicator();
    context.showSaveProblem();
    assert.equal(button(), undefined);
  });

  it('goes back to quiet text with the next status', () => {
    const { context, indicator, button } = loadIndicator();
    context.showSaveProblem(() => {});
    context.setSaveIndicator('Saving...');
    assert.equal(indicator.classList.contains(PROBLEM_CLASS), false);
    assert.equal(indicator.textContent, 'Saving...');
    assert.equal(button(), undefined);
  });

  it('is not wiped by the timer of a save that worked just before', () => {
    const { context, indicator, runTimers } = loadIndicator();
    context.showSaved();
    context.showSaveProblem(() => {});
    runTimers();
    assert.match(indicator.textContent, /^Not saved\./);
  });

  it('still clears "Saved" by itself', () => {
    const { context, indicator, runTimers } = loadIndicator();
    context.showSaved();
    assert.equal(indicator.textContent, 'Saved');
    runTimers();
    assert.equal(indicator.textContent, '');
  });
});

describe('what Try again does', () => {
  function renameThatFails(sendRename) {
    return loadIndicator(['renameCurrentPage'], {
      currentLyricId: 'p1', currentTitle: 'New name', currentRevision: 3, HTTP_UNAUTHORIZED: 401,
      isLive: () => false, waitForSaves: async () => {}, performSave() { throw new Error('saved words, not the name'); },
      sendRename, window: {}, unsentTitles: new Map(),
    });
  }

  it('sends the name again after a failed rename, not the words', async () => {
    const sent = [];
    const page = renameThatFails(async (id, title) => { sent.push(title); return { ok: sent.length > 1, status: 500 }; });
    await page.context.renameCurrentPage();
    await page.button().listeners.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(sent, ['New name', 'New name']);
    assert.equal(page.indicator.textContent, 'Saved');
  });

  it('saves the words again after a failed save', () => {
    const saves = [];
    const page = loadIndicator(['showSaveFailure', 'saveNow'], {
      isOffline: () => false, performSave: options => saves.push({ ...options }),
    });
    page.context.showSaveFailure('p1', false);
    page.button().listeners.click();
    assert.deepEqual(saves, [{ force: true }]);
  });

  it('leaves no quiet "Save failed" behind', () => {
    assert.doesNotMatch(STORAGE, /Save failed/);
  });
});
