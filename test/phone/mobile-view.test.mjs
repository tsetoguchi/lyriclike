// mobile-view.js holds the one question of whether the page shows its phone
// layout, asked the way styles.css asks it, so scripts and styles agree.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SCRIPTS = readdirSync(new URL('../../', import.meta.url)).filter(name => name.endsWith('.js'));
const QUERY = read('mobile-view.js').match(/MOBILE_VIEW_MEDIA = '([^']+)'/)[1];
const USES = /\b(isMobileView|MOBILE_VIEW_QUERY)\b/;

describe('mobile-view.js', () => {
  it('asks the same question as the phone layout in styles.css', () => {
    const width = QUERY.match(/max-width:\s*(\d+)px/)[1];
    assert.match(read('styles.css'), new RegExp(`@media \\(max-width: ${width}px\\)`));
  });

  it('is the only script that names the phone width', () => {
    const width = QUERY.match(/(\d+)px/)[1];
    const own = SCRIPTS.filter(name => name !== 'mobile-view.js'
      && new RegExp(`max-width:\\s*${width}px|\\b${width}\\b`).test(read(name)));
    assert.deepEqual(own, []);
  });

  it('loads before any script on the page that asks it', () => {
    const html = read('index.html');
    const at = html.indexOf('src="mobile-view.js"');
    assert.ok(at >= 0, 'mobile-view.js is on the page');
    const early = SCRIPTS.filter(name => name !== 'mobile-view.js' && USES.test(read(name)))
      .filter(name => html.indexOf(`src="${name}"`) >= 0 && html.indexOf(`src="${name}"`) < at);
    assert.deepEqual(early, []);
  });

  it('asks the browser afresh each time, not a kept answer', () => {
    // Inside a resize event Safari still gives a kept query's old answer.
    const state = { isPhone: false };
    const context = vm.createContext({});
    context.window = { matchMedia: () => ({ matches: state.isPhone }) };
    vm.runInContext(read('mobile-view.js'), context);
    assert.equal(vm.runInContext('isMobileView()', context), false);
    state.isPhone = true;
    assert.equal(vm.runInContext('isMobileView()', context), true);
  });
});
