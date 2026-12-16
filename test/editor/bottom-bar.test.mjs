// bottom-bar.js: an extension's buttons take the phone bar's place, and
// the bar says so the moment they come or go. app.js measures the bar's
// height then, in the same step. Measured only by its ResizeObserver, a
// frame late, the rhymes chip above the bar rode up 54px after a screen
// change, while that screen was still sliding in.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../bottom-bar.js', import.meta.url), 'utf8');
const APP_SOURCE = readFileSync(new URL('../../app.js', import.meta.url), 'utf8');

function makeElement() {
  const element = {
    className: '',
    children: [],
    classList: { add() {}, remove() {} },
    replaceChildren(...nodes) {
      element.children = nodes;
    },
    append(node) {
      element.children.push(node);
      node.parent = element;
    },
    remove() {
      element.parent.children = element.parent.children.filter(node => node !== element);
    },
    querySelector(selector) {
      return element.children.find(node => `.${node.className}` === selector) || null;
    },
  };
  return element;
}

function loadBar() {
  const said = [];
  const nav = makeElement();
  const context = vm.createContext({
    document: {
      getElementById: () => nav,
      createElement: () => makeElement(),
      addEventListener() {},
      dispatchEvent: event => said.push(event.type),
    },
    Element: Object,
    Event: class { constructor(type) { this.type = type; } },
  });
  // The script hands its object to `this`, the window in a page.
  vm.runInContext(SOURCE.replace(/\}\)\(this\);\s*$/, '})(globalThis);'), context);
  return { bar: context.BottomBar, said };
}

describe('the bar says when its buttons change', () => {
  it('says so as an extension\'s buttons come and go, and not when nothing goes', () => {
    const { bar, said } = loadBar();
    assert.equal(bar.open({}), true);
    assert.deepEqual(said, ['bottom-bar-change']);
    bar.close();
    assert.deepEqual(said, ['bottom-bar-change', 'bottom-bar-change']);
    bar.close();
    assert.deepEqual(said, ['bottom-bar-change', 'bottom-bar-change']);
  });

  it('is measured again in the same step', () => {
    assert.match(APP_SOURCE, /document\.addEventListener\('bottom-bar-change', placeOnNewBarHeight\);/);
  });

  // Measuring lays the page out, and the chip, shown again as a panel
  // shuts, took the old height there; the new one then slid it 14px.
  it('puts the chip on the new height with no slide', () => {
    const place = APP_SOURCE.match(/function placeOnNewBarHeight\(\) \{[\s\S]*?\n\}/)[0];
    assert.match(place, /style\.transition = 'none';\s*publishBottomNavHeight\(\);\s*getComputedStyle\(chip\)\.translate;\s*chip\.style\.transition = '';/);
  });
});
