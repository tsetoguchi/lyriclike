// A Notebook fold slides a cover in under the rows, which makes the list
// taller than its box. A list that fits must hide its scroll bar for the
// slide (is-clipped), or on a computer every row narrows, then snaps back.
// A list that already scrolls keeps its bar.
//
//   node --test "test/editor/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const LIST_SOURCE = readFileSync(new URL('../../notebook-list.js', import.meta.url), 'utf8');
const ROW_HEIGHT = 32;
const ROWS = 4;
const CLIPPED = 'is-clipped';

function fakeElement() {
  const classes = new Set();
  const listeners = {};
  return {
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
      toggle(name, force = !classes.has(name)) { if (force) classes.add(name); else classes.delete(name); },
      add(...names) { for (const name of names) classes.add(name); },
      remove(...names) { for (const name of names) classes.delete(name); },
      contains: name => classes.has(name),
    },
    addEventListener(type, listener) { (listeners[type] ||= []).push(listener); },
    appendChild(child) { this.children.push(child); child.remove = () => this.children.splice(this.children.indexOf(child), 1); },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    setAttribute() {},
    focus() {},
  };
}

function loadNotebook({ scrollHeight, clientHeight }) {
  const els = {};
  const document = fakeElement();
  document.readyState = 'interactive';
  document.getElementById = id => (els[id] ||= fakeElement());
  document.createElement = () => fakeElement();
  const list = document.getElementById('lyrics-list-items');
  const rows = Array.from({ length: ROWS }, () => fakeElement());
  list.children.push(...rows);
  list.querySelectorAll = () => rows;
  list.scrollHeight = scrollHeight;
  list.clientHeight = clientHeight;
  const slides = [];
  const window = {
    document,
    localStorage: { getItem: () => null, setItem() {} },
    escapeHtml: text => text,
    currentUser: null,
    isMotionReduced: () => false,
    readMotionMs: () => 0,
    slideFold({ done }) {
      const slide = { isClippedWhileSliding: list.classList.contains(CLIPPED), done };
      slides.push(slide);
      return () => done();
    },
  };
  window.window = window;
  vm.createContext(window);
  vm.runInContext(LIST_SOURCE, window);
  const clickFold = () => {
    const toggle = { dataset: { group: 'own' } };
    const event = { target: { closest: () => toggle } };
    for (const listener of els.sidebar.listeners.click) listener(event);
  };
  return { list, slides, clickFold };
}

describe('Notebook fold and the scroll bar', () => {
  it('a list that fits hides its scroll bar for the slide, and gets it back after', () => {
    const page = loadNotebook({ scrollHeight: ROW_HEIGHT * ROWS, clientHeight: ROW_HEIGHT * ROWS });
    page.clickFold();
    assert.equal(page.slides.length, 1);
    assert.equal(page.slides[0].isClippedWhileSliding, true);
    page.slides[0].done();
    assert.equal(page.list.classList.contains(CLIPPED), false);
  });

  it('a list that already scrolls keeps its scroll bar', () => {
    const page = loadNotebook({ scrollHeight: ROW_HEIGHT * ROWS, clientHeight: ROW_HEIGHT });
    page.clickFold();
    assert.equal(page.slides.length, 1);
    assert.equal(page.slides[0].isClippedWhileSliding, false);
  });
});
