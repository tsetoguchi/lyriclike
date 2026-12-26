// In a phone's browser the page itself scrolls while the lyrics show, so the
// browser shrinks its address bar (page-scroll.js).
//
//   node --test "test/phone/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8');
const { wantsPageScroll, hasRoom } = createRequire(import.meta.url)('../../page-scroll.js');
const PHONE = { isApp: false, isMobile: true, isSideways: false, isTyping: false, isEditorHidden: false, mainClasses: ['main', 'show-lyrics'] };

describe('when the page scrolls', () => {
  it('does with the lyrics showing in a phone browser', () => {
    assert.equal(wantsPageScroll(PHONE), true);
  });

  it('does not in the app, on a computer, sideways, while typing or with the editor hidden', () => {
    for (const change of [{ isApp: true }, { isMobile: false }, { isSideways: true }, { isTyping: true }, { isEditorHidden: true }]) {
      assert.equal(wantsPageScroll({ ...PHONE, ...change }), false, JSON.stringify(change));
    }
  });

  it('does not while another screen is over the lyrics', () => {
    assert.equal(wantsPageScroll({ ...PHONE, mainClasses: ['main', 'show-rhymes'] }), false);
    for (const name of ['is-tab-swiping', 'has-side-panel', 'is-previewing']) {
      assert.equal(wantsPageScroll({ ...PHONE, mainClasses: [...PHONE.mainClasses, name] }), false, name);
    }
  });
});

describe('a drag on a menu over the page', () => {
  const list = { scrollHeight: 900, clientHeight: 300 };

  it('scrolls a list with rows left that way', () => {
    assert.equal(hasRoom({ ...list, dy: -10, scrollTop: 0 }), true);
    assert.equal(hasRoom({ ...list, dy: 10, scrollTop: 50 }), true);
  });

  it('has nothing to scroll past either end', () => {
    assert.equal(hasRoom({ ...list, dy: 10, scrollTop: 0 }), false);
    assert.equal(hasRoom({ ...list, dy: -10, scrollTop: 600 }), false);
  });
});

describe('the rest of the site', () => {
  it('loads it after app.js, whose functions it calls', () => {
    const html = read('index.html');
    assert.ok(html.indexOf('src="page-scroll.js"') > html.indexOf('src="app.js"'));
  });

  it('never sends a scrolling page back to its top', () => {
    assert.match(read('app.js'), /if \(!isMobileView\(\) \|\| pageScrolls\(\)\) \{\s*setAppHeight\(appContent, ''\);\s*return;/);
  });

  it('leaves the caret alone when only the address bar changes size', () => {
    assert.match(read('app.js'), /if \(isBrowserBar\) return;/);
  });
});
