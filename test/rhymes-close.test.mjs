// Closing the rhymes panel on desktop: the X in its corner closes it,
// clicking a word in the lyrics brings it back, Esc inside the panel closes
// it, and the choice is kept across reloads. Runs the real rhymes-close.js
// against a small fake page, and checks that styles.css only acts on the
// closed state at desktop widths, so phones never change.
//
//   node --test test/rhymes-close.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const STORAGE_KEY = 'rhymes_panel_open';
const CLOSED_CLASS = 'rhymes-closed';
const WORD_CLICKED_EVENT = 'lyric-word-clicked';
const DESKTOP_MEDIA = '@media (min-width: 769px)';

function readFile(name) {
  return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

class FakeElement {
  constructor(id, parent = null) {
    this.id = id;
    this.parent = parent;
    this.listeners = {};
    this.focused = false;
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, force) => {
        const on = force === undefined ? !classes.has(name) : force;
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
    };
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  dispatch(type, event = {}) {
    for (const listener of this.listeners[type] || []) listener({ target: this, ...event });
  }

  contains(other) {
    for (let node = other; node; node = node.parent) if (node === this) return true;
    return false;
  }

  focus() {
    this.focused = true;
  }
}

function loadPage({ stored = null, storageThrows = false } = {}) {
  const main = new FakeElement('main');
  const panel = new FakeElement('rhymes-panel', main);
  const closeBtn = new FakeElement('rhymes-close-btn', panel);
  const sort = new FakeElement('rhyme-sort', panel);
  const sortOption = new FakeElement('sort-option', sort);
  const lyrics = new FakeElement('lyrics', main);
  const byId = {
    'rhymes-panel': panel,
    'rhymes-close-btn': closeBtn,
    'rhyme-sort': sort,
    lyrics,
  };
  const saved = new Map(stored === null ? [] : [[STORAGE_KEY, stored]]);
  const document = new FakeElement('document');
  document.getElementById = (id) => byId[id] || null;
  document.querySelector = (selector) => (selector === '.main' ? main : null);
  const localStorage = {
    getItem(key) {
      if (storageThrows) throw new Error('blocked');
      return saved.has(key) ? saved.get(key) : null;
    },
    setItem(key, value) {
      if (storageThrows) throw new Error('blocked');
      saved.set(key, value);
    },
  };
  const context = { document, localStorage };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(readFile('rhymes-close.js'), context);
  const pressKey = (target, key) => document.dispatch('keydown', { key, target });
  const clickWord = () => document.dispatch(WORD_CLICKED_EVENT);
  return { context, main, closeBtn, sortOption, lyrics, saved, pressKey, clickWord };
}

describe('closing the rhymes panel', () => {
  it('starts open when nothing was saved', () => {
    const page = loadPage();
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    assert.equal(page.context.RhymesPanel.isOpen(), true);
  });

  it('closes from the X, remembers it and hands focus back to the lyrics', () => {
    const page = loadPage();
    page.closeBtn.dispatch('click');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    assert.equal(page.saved.get(STORAGE_KEY), '0');
    assert.equal(page.lyrics.focused, true);
  });

  it('opens again when a word in the lyrics is clicked, and remembers it', () => {
    const page = loadPage({ stored: '0' });
    page.clickWord();
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    assert.equal(page.saved.get(STORAGE_KEY), '1');
  });

  it('leaves an open panel alone when a word is clicked', () => {
    const page = loadPage();
    page.clickWord();
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    assert.equal(page.saved.has(STORAGE_KEY), false);
  });

  it('closes on Esc while focus is in the panel', () => {
    const page = loadPage();
    page.pressKey(page.closeBtn, 'Escape');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
  });

  it('ignores Esc while writing, so the panel never vanishes mid-line', () => {
    const page = loadPage();
    page.pressKey(page.lyrics, 'Escape');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });

  it('leaves the panel open when Esc only closes the sort menu', () => {
    const page = loadPage();
    page.pressKey(page.sortOption, 'Escape');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });

  it('stays closed after a reload', () => {
    const page = loadPage({ stored: '0' });
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    assert.equal(page.context.RhymesPanel.isOpen(), false);
  });

  it('still opens and closes when storage is blocked, starting open', () => {
    const page = loadPage({ storageThrows: true });
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
    page.closeBtn.dispatch('click');
    assert.equal(page.main.classList.contains(CLOSED_CLASS), true);
    page.clickWord();
    assert.equal(page.main.classList.contains(CLOSED_CLASS), false);
  });
});

describe('app.js tells the panel about clicked words', () => {
  it('sends the event only for a word picked by a click or tap', () => {
    const app = readFile('app.js');
    assert.match(app, /const WORD_CLICKED_EVENT = 'lyric-word-clicked';/);
    assert.match(app, /if \(isPointerPick\) document\.dispatchEvent\(new Event\(WORD_CLICKED_EVENT\)\);/);
  });
});

// Each rule's selector with the at-rules it sits inside.
function cssRules(css) {
  const rules = [];
  const stack = [];
  let prelude = '';
  for (const ch of stripComments(css)) {
    if (ch === '{') {
      const head = prelude.trim();
      stack.push(head);
      if (!head.startsWith('@')) rules.push({ selector: head, media: stack.slice(0, -1) });
      prelude = '';
    } else if (ch === '}') {
      stack.pop();
      prelude = '';
    } else if (ch === ';') {
      prelude = '';
    } else {
      prelude += ch;
    }
  }
  return rules;
}

describe('phone layout is untouched', () => {
  const css = readFile('styles.css');

  it('every closed-panel rule sits inside the desktop media query', () => {
    const closedRules = cssRules(css).filter((rule) => rule.selector.includes(CLOSED_CLASS));
    assert.ok(closedRules.length >= 1, 'expected a rule that hides the panel');
    for (const rule of closedRules) {
      assert.ok(rule.media.includes(DESKTOP_MEDIA), `${rule.selector} is outside ${DESKTOP_MEDIA}`);
    }
  });

  it('the X is hidden outside desktop widths', () => {
    const base = stripComments(css).match(/(?:^|\n)\.rhymes-close-btn\s*\{([^}]*)\}/);
    assert.ok(base, '.rhymes-close-btn needs a base rule that hides it');
    assert.match(base[1], /display:\s*none/);
  });

  it('the page loads the script and has the X', () => {
    const html = readFile('index.html');
    assert.match(html, /<script src="rhymes-close\.js"><\/script>/);
    assert.match(html, /id="rhymes-close-btn"[^>]*aria-label="Close rhymes"/);
  });
});
