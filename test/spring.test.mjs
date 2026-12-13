// spring.js: the one release spring the phone's swipes use, so the rhymes
// (tab-swipe.js) and the meaning sheet (sheet-drag.js) feel the same as the
// sidebar (sidebar-swipe.js). swipe.js: the finger's side they all share.
// preview-swipe.js shares the finger's side but still settles in CSS.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SWIPES = ['sidebar-swipe.js', 'tab-swipe.js', 'sheet-drag.js'];
const FINGER_SWIPES = [...SWIPES, 'preview-swipe.js'];

describe('one spring for every swipe', () => {
  it('each swipe springs with spring.js and reads the finger\'s speed through swipe.js', () => {
    for (const path of SWIPES) {
      const source = read(path);
      assert.match(source, /window\.Spring\.start\(/, `${path} springs with spring.js`);
      assert.match(source, /Swipe\.releaseSpeed\(/, `${path} reads the speed with swipe.js`);
    }
  });

  it('each swipe hears touches and picks a direction through swipe.js', () => {
    // A drag's own touchmove is swipe.js's. sheet-drag.js still hears a
    // touch's start and end itself, for the Share sheet's rise on a tap.
    const copied = /addEventListener\('touchmove'|AppHaptics|--touch-slop/;
    for (const path of FINGER_SWIPES) {
      const source = read(path);
      assert.match(source, /window\.Swipe\.listen\(/, `${path} listens with swipe.js`);
      assert.match(source, /isPastSlop\(/, `${path} uses swipe.js's slop`);
      assert.doesNotMatch(source, copied, `${path} keeps none of swipe.js's own`);
    }
  });

  it('neither keeps a spring of its own', () => {
    const own = /SPRING_(RESPONSE_MS|STIFFNESS)|DECELERATION_RATE|function (springAt|springPath|releaseVelocity)\b/;
    assert.deepEqual(SWIPES.filter(path => own.test(read(path))), []);
  });

  it('loads spring.js, then swipe.js, before any swipe', () => {
    const html = read('index.html');
    const spring = html.indexOf('src="spring.js"');
    const swipe = html.indexOf('src="swipe.js"');
    assert.ok(spring >= 0 && spring < swipe);
    for (const path of FINGER_SWIPES) assert.ok(swipe < html.indexOf(`src="${path}"`), `before ${path}`);
  });
});
