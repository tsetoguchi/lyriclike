// spring.js: the one release spring both phone swipes use, so the rhymes
// (tab-swipe.js) feel the same as the sidebar (sidebar-swipe.js).
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const SWIPES = ['sidebar-swipe.js', 'tab-swipe.js'];

describe('one spring for both swipes', () => {
  it('both swipes spring and read the finger\'s speed through spring.js', () => {
    for (const path of SWIPES) {
      const source = read(path);
      assert.match(source, /window\.Spring\.start\(/, `${path} springs with spring.js`);
      assert.match(source, /releaseVelocity\(/, `${path} reads the speed with spring.js`);
    }
  });

  it('neither keeps a spring of its own', () => {
    const own = /SPRING_(RESPONSE_MS|STIFFNESS)|DECELERATION_RATE|function (springAt|springPath|releaseVelocity)\b/;
    assert.deepEqual(SWIPES.filter(path => own.test(read(path))), []);
  });

  it('loads spring.js before either swipe', () => {
    const html = read('index.html');
    const spring = html.indexOf('src="spring.js"');
    assert.ok(spring >= 0);
    for (const path of SWIPES) assert.ok(spring < html.indexOf(`src="${path}"`), `before ${path}`);
  });
});
