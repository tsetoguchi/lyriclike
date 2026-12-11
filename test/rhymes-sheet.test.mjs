// rhymes-sheet.js: the phone's rhymes sheet rises to half height, a drag up
// or a tap on its grip takes it to full, and a drag down takes it back to
// half, then away. The list keeps its own scroll, and a drag up on the chip
// raises the sheet.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../rhymes-sheet.js', import.meta.url), 'utf8');

class FakeClassList {
  constructor(names = []) {
    this.names = new Set(names);
  }

  contains(name) {
    return this.names.has(name);
  }

  toggle(name, on) {
    if (on) this.names.add(name);
    else this.names.delete(name);
  }
}

function makeElement(children = []) {
  const element = { children, listeners: {}, attributes: {}, scrollTop: 0 };
  element.contains = node => node === element || children.some(child => child.contains(node));
  element.addEventListener = (type, handler) => {
    element.listeners[type] = handler;
  };
  element.setAttribute = (name, value) => {
    element.attributes[name] = value;
  };
  return element;
}

// sheet: 'down', 'half' or 'full' to start from.
function startSheet({ sheet = 'down', isPhone = true, listScrollTop = 0 } = {}) {
  const names = [];
  if (sheet !== 'down') names.push('show-rhymes');
  if (sheet === 'full') names.push('rhymes-full');
  const mainEl = { classList: new FakeClassList(names) };
  const listEl = makeElement();
  listEl.scrollTop = listScrollTop;
  const gripEl = makeElement();
  const panelEl = makeElement([gripEl, listEl]);
  const chipEl = makeElement();
  const handlers = {};
  const switched = [];
  const window = {
    matchMedia: () => ({ matches: isPhone }),
    switchMobileTab: (tab, via) => {
      switched.push([tab, via]);
      mainEl.classList.toggle('show-rhymes', tab === 'rhymes');
      if (tab !== 'rhymes') mainEl.classList.toggle('rhymes-full', false);
    },
  };
  const ids = { 'rhymes-panel': panelEl, 'rhymes-chip': chipEl, 'rhymes-grabber': gripEl, 'rhyme-results': listEl };
  const document = {
    querySelector: () => mainEl,
    getElementById: id => ids[id] || null,
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
  vm.runInNewContext(SOURCE, { window, document });
  const height = () => {
    if (!mainEl.classList.contains('show-rhymes')) return 'down';
    return mainEl.classList.contains('rhymes-full') ? 'full' : 'half';
  };
  return { window, handlers, switched, height, chipEl, gripEl, listEl, panelEl };
}

function dragOn(sheet, target, { dx = 0, dy }) {
  const at = (x, y) => ({ clientX: x, clientY: y });
  sheet.handlers.touchstart({ touches: [at(200, 600)], target });
  sheet.handlers.touchend({ changedTouches: [at(200 + dx, 600 + dy)] });
}

describe('sheetAfterDrag', () => {
  const after = options => startSheet().window.RhymesSheet.sheetAfterDrag({ dx: 0, listAtTop: true, ...options });

  it('grows from half to full on a drag up, and comes back down a step at a time', () => {
    assert.equal(after({ sheet: 'half', on: 'grip', dy: -120 }), 'full');
    assert.equal(after({ sheet: 'full', on: 'grip', dy: 120 }), 'half');
    assert.equal(after({ sheet: 'half', on: 'grip', dy: 120 }), 'down');
  });

  it('leaves a short or sideways drag alone', () => {
    assert.equal(after({ sheet: 'half', on: 'grip', dy: -20 }), null);
    assert.equal(after({ sheet: 'half', on: 'grip', dx: -200, dy: -60 }), null);
  });

  it('lets the list scroll down its rhymes until it is back at its top', () => {
    assert.equal(after({ sheet: 'full', on: 'list', dy: 120, listAtTop: false }), null);
    assert.equal(after({ sheet: 'full', on: 'list', dy: 120, listAtTop: true }), 'half');
  });

  it('raises the sheet from a drag up on the chip, a long one to full', () => {
    assert.equal(after({ sheet: 'down', on: 'chip', dy: -100 }), 'half');
    assert.equal(after({ sheet: 'down', on: 'chip', dy: -320 }), 'full');
    assert.equal(after({ sheet: 'down', on: 'chip', dy: 100 }), null);
  });
});

describe('dragging the sheet', () => {
  it('opens from the chip and says a drag did it', () => {
    const sheet = startSheet();
    dragOn(sheet, sheet.chipEl, { dy: -340 });
    assert.equal(sheet.height(), 'full');
    assert.deepEqual(sheet.switched, [['rhymes', 'drag']]);
  });

  it('closes from a drag down on the half sheet', () => {
    const sheet = startSheet({ sheet: 'half' });
    dragOn(sheet, sheet.gripEl, { dy: 200 });
    assert.equal(sheet.height(), 'down');
    assert.deepEqual(sheet.switched, [['lyrics', 'drag']]);
  });

  it('moves between the two heights from a tap on the grip', () => {
    const sheet = startSheet({ sheet: 'half' });
    sheet.gripEl.listeners.click();
    assert.equal(sheet.height(), 'full');
    sheet.gripEl.listeners.click();
    assert.equal(sheet.height(), 'half');
  });

  it('does nothing off phones', () => {
    const sheet = startSheet({ sheet: 'half', isPhone: false });
    dragOn(sheet, sheet.gripEl, { dy: 200 });
    assert.equal(sheet.height(), 'half');
  });
});
