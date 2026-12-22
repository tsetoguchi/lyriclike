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

  it('gives a phone on its side the phone layout in every phone rule', () => {
    // An iPhone on its side is wider than 768px. Each phone rule names the
    // sideways case too, and each wide rule leaves it out, so no rule of the
    // desktop layout reaches a sideways phone.
    const sideways = read('mobile-view.js').match(/SIDEWAYS_VIEW_MEDIA = '([^']+)'/)[1];
    const queries = [...read('styles.css').matchAll(/@media ([^{]+)\{/g)].map(m => m[1].trim());
    const phone = queries.filter(q => q.includes('(max-width: 768px)'));
    const wide = queries.filter(q => q.includes('(min-width: 769px)'));
    assert.ok(phone.length > 20 && wide.length > 5);
    for (const q of phone) assert.ok(q.includes(sideways), `phone rule misses the sideways case: ${q}`);
    for (const q of wide) {
      assert.ok(q.includes('(min-height: 501px)') && q.includes('(pointer: fine)'),
        `wide rule reaches a sideways phone: ${q}`);
    }
  });

  it('lets a finger move the cursor and select words in text fields', () => {
    // The page turns selection off on touch screens. A field that inherits
    // that can be typed in, but iOS won't place the cursor or select a word
    // in it, so renaming a page meant clearing the whole name.
    const styles = read('styles.css');
    const block = styles.slice(styles.indexOf('@media (hover: none) and (pointer: coarse) {'));
    const giveBack = block.match(/([^{}]+)\{\s*-webkit-user-select: text;/);
    assert.ok(giveBack, 'the touch block gives selection back to something');
    for (const sel of ['input', 'textarea']) {
      assert.ok(giveBack[1].split(',').map(s => s.trim()).includes(sel), `${sel} gets selection back`);
    }
  });

  it('opens the rhymes beside the lyrics on a phone on its side', () => {
    const styles = read('styles.css');
    const at = styles.indexOf('@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse) {');
    assert.ok(at >= 0, 'the sideways block is in styles.css');
    const block = styles.slice(at);
    assert.match(block, /\.main\.show-rhymes \.lyrics-panel \{[^}]*display: flex/);
    assert.match(block, /\.main\.show-rhymes \.resize-handle \{[^}]*touch-action: none/);
  });

  it('keeps the phone apps upright, so the sideways layout shows only in a browser', () => {
    const plist = read('mobile/ios/App/App/Info.plist');
    const allowed = plist.match(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/)[1];
    assert.deepEqual(allowed.match(/UIInterfaceOrientation\w+/g), ['UIInterfaceOrientationPortrait']);
    assert.match(read('mobile/android/app/src/main/AndroidManifest.xml'), /android:screenOrientation="portrait"/);
  });

  it('fills a sideways screen with the sidebar, in two columns', () => {
    const styles = read('styles.css');
    const block = styles.slice(styles.indexOf('@media (orientation: landscape) and (max-height: 500px) and (pointer: coarse) {'));
    assert.match(block, /#sidebar \{[^}]*width: 100vw;[^}]*display: grid;/);
    // The pages run the whole height of the right column.
    assert.match(block, /grid-template-areas:\s*"top label"\s*"nav list"/);
    assert.match(block, /#lyrics-list-items \{ grid-area: list; \}/);
    // The tour puts the sidebar away before it starts, so a sidebar that
    // covers the page never hides what the tour points at.
    assert.match(read('storage.js'), /function handleTutorialClick\(\) \{\s*Sidebar\.close\(\);/);
  });

  it('lets a finger drag the panel edge, and refits the app after a turn', () => {
    const app = read('app.js');
    assert.match(app, /resizeHandleEl\.addEventListener\('pointerdown', handleResizeStart\)/);
    assert.doesNotMatch(app, /resizeHandleEl\.addEventListener\('mousedown'/);
    // iOS reports the old height in its resize during a turn, and sends no
    // second one; the app stayed at the sideways height when turned upright.
    assert.match(app, /matchMedia\('\(orientation: portrait\)'\)\.addEventListener\('change', handleTurn\)/);
    assert.match(app, /function refitWhileTurning\(\) \{\r?\n  fitAppToVisualViewport\(\);/);
    // Sideways the writing nearly always reaches the bar, so ducking on
    // scroll hid it for good and left only the rhymes chip.
    assert.match(app, /function handleEditorScrollForNav\(\) \{\r?\n  if \(isSidewaysView\(\)\) \{\r?\n    setBottomNavDucked\(false\);/);
  });
});

