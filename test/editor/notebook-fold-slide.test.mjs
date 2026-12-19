// A Notebook fold slides the folding pages themselves up under the row
// above them (or the top of the list), and what sits below moves up with
// them. Nothing is added to the list, so it never grows a scroll bar
// mid-slide, and something you can see always moves.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const LIST_SOURCE = readFileSync(new URL('../../notebook-list.js', import.meta.url), 'utf8');
const ROW_HEIGHT = 32;
const TUCKING = 'is-tucking';

function fakeElement(name = '') {
  const classes = new Set();
  const listeners = {};
  return {
    name,
    hidden: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    children: [],
    offsetHeight: ROW_HEIGHT,
    listeners,
    classList: {
      toggle(c, force = !classes.has(c)) { if (force) classes.add(c); else classes.delete(c); },
      add(...cs) { for (const c of cs) classes.add(c); },
      remove(...cs) { for (const c of cs) classes.delete(c); },
      contains: c => classes.has(c),
    },
    addEventListener(type, listener) { (listeners[type] ||= []).push(listener); },
    appendChild(child) { this.children.push(child); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    setAttribute() {},
    focus() {},
  };
}

// rows: names in list order; folding: the names that fold.
function loadNotebook(rows, folding) {
  const els = {};
  const document = fakeElement();
  document.readyState = 'interactive';
  document.getElementById = id => (els[id] ||= fakeElement());
  document.createElement = () => fakeElement();
  const list = document.getElementById('lyrics-list-items');
  const rowEls = rows.map(name => fakeElement(name));
  list.children.push(...rowEls);
  list.querySelectorAll = () => rowEls.filter(row => folding.includes(row.name));
  const slides = [];
  const window = {
    document,
    localStorage: { getItem: () => null, setItem() {} },
    escapeHtml: text => text,
    currentUser: null,
    isMotionReduced: () => false,
    readMotionMs: () => 0,
    slideFold({ items, done }) {
      slides.push({
        moves: Object.fromEntries(items.map(({ el, distance }) => [el.name, distance])),
        tucked: rowEls.filter(row => row.classList.contains(TUCKING)).map(row => row.name),
        childCount: list.children.length,
        done,
      });
      return () => done();
    },
  };
  window.window = window;
  vm.createContext(window);
  vm.runInContext(LIST_SOURCE, window);
  const clickFold = () => {
    const toggle = { dataset: { group: 'own' } };
    for (const listener of els.sidebar.listeners.click) listener({ target: { closest: () => toggle } });
  };
  return { rowEls, slides, clickFold };
}

describe('Notebook fold slide', () => {
  it('slides every folding page up by the run, and adds nothing to the list', () => {
    const page = loadNotebook(['a', 'b', 'c'], ['a', 'b', 'c']);
    page.clickFold();
    const [slide] = page.slides;
    assert.deepEqual(slide.moves, { a: 3 * ROW_HEIGHT, b: 3 * ROW_HEIGHT, c: 3 * ROW_HEIGHT });
    assert.equal(slide.childCount, 3);
  });

  it('pages below the open page tuck under it, and the open page stays put', () => {
    const page = loadNotebook(['open', 'b', 'c'], ['b', 'c']);
    page.clickFold();
    const [slide] = page.slides;
    assert.deepEqual(slide.moves, { b: 2 * ROW_HEIGHT, c: 2 * ROW_HEIGHT });
    assert.deepEqual(slide.tucked, ['b', 'c']);
  });

  it('a run above the open page carries the open page up with it', () => {
    const page = loadNotebook(['a', 'open', 'c'], ['a', 'c']);
    page.clickFold();
    const [slide] = page.slides;
    assert.deepEqual(slide.moves, { a: ROW_HEIGHT, open: ROW_HEIGHT, c: 2 * ROW_HEIGHT });
  });

  it('the pages stop tucking once the slide is done', () => {
    const page = loadNotebook(['a', 'b'], ['a', 'b']);
    page.clickFold();
    page.slides[0].done();
    assert.equal(page.rowEls.some(row => row.classList.contains(TUCKING)), false);
  });
});
