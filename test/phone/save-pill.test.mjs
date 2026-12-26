// On a phone the title row has no room for the save status, so a save that
// failed said nothing at all. "Not saved. Try again" now takes the corner
// pill's place, as one glass button that fades and presses like the others.
//
//   node --test test/phone/save-pill.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const STORAGE = read('storage.js');
const HTML = read('index.html');
const CSS = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const UP_CLASS = 'is-up';

function functionSource(name) {
  const start = STORAGE.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `storage.js has no ${name}()`);
  return STORAGE.slice(start, STORAGE.indexOf('\n}\n', start) + 3);
}

function topLevel(name) {
  return STORAGE.match(new RegExp(`^(?:const|let) ${name} = .*;$`, 'm'))[0].replace(/^const|^let/, 'var');
}

function fakeElement() {
  const classes = new Set();
  return {
    style: {}, offsetWidth: 171,
    children: [], listeners: {}, className: '', textContent: '', disabled: false,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
    },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute() {}, focus() {},
    fades: [],
    animate(frames, timing) { this.fades.push({ from: frames[0].opacity, ...timing }); },
    addEventListener(type, fn) { this.listeners[type] = fn; },
  };
}

// storage.js's own status functions, with the real pill beside them.
function loadPill({ isNative = false, isMotionReduced = false } = {}) {
  const elements = new Map();
  const taps = [];
  const byId = id => {
    if (!elements.has(id)) elements.set(id, fakeElement());
    return elements.get(id);
  };
  const page = {
    document: {
      getElementById: byId, createElement: fakeElement,
      documentElement: { classList: { contains: name => isNative && name === 'glass-buttons-native' } },
    },
    readMotionMs: () => 150, readMotionEase: token => token, isMotionReduced: () => isMotionReduced,
    AppHaptics: { tap: () => taps.push('tap') },
    clearTimeout() {}, setTimeout: () => 0,
  };
  page.window = page;
  vm.runInNewContext(read('save-pill.js'), page);
  const constants = ['SAVE_FAILED_STATUS', 'RETRY_SAVE_LABEL', 'SAVE_PROBLEM_CLASS', 'savedNoteTimer'];
  const functions = ['setSaveIndicator', 'drawSaveStatus', 'showSaveProblem', 'saveRetryButton'];
  vm.runInNewContext([...constants.map(topLevel), ...functions.map(functionSource)].join('\n'), page);
  const button = byId('save-pill-btn');
  return {
    page, button, taps,
    isUp: () => byId('save-pill').classList.contains(UP_CLASS),
    words: () => button.children.map(child => child.textContent).join(' '),
  };
}

describe('a failed save on a phone', () => {
  it('says so, with a way to try again', () => {
    const pill = loadPill();
    assert.equal(pill.isUp(), false);
    pill.page.showSaveProblem(() => {});
    assert.equal(pill.isUp(), true);
    assert.equal(pill.words(), 'Not saved. Try again');
  });

  it('tries again on a tap, with the tap felt', () => {
    const pill = loadPill();
    let tries = 0;
    pill.page.showSaveProblem(() => { tries += 1; });
    pill.button.listeners.click();
    assert.equal(tries, 1);
    assert.deepEqual(pill.taps, ['tap']);
  });

  it('says it is saving while the new try is out, and takes no second tap', () => {
    const pill = loadPill();
    let tries = 0;
    pill.page.showSaveProblem(() => { tries += 1; });
    pill.page.setSaveIndicator('Saving...');
    assert.equal(pill.isUp(), true);
    assert.equal(pill.words(), 'Saving...');
    pill.button.listeners.click();
    assert.equal(tries, 0);
  });

  // The words change, not the glass: a button that snaps narrower and back
  // looks broken beside ones that fade.
  it('keeps its width while it says it is saving', () => {
    const pill = loadPill();
    pill.page.showSaveProblem(() => {});
    pill.page.setSaveIndicator('Saving...');
    assert.equal(pill.button.style.minWidth, '171px');
    pill.page.showSaveProblem(() => {});
    assert.equal(pill.button.style.minWidth, '');
  });

  const wordFades = pill => pill.button.children.flatMap(child => child.fades.map(fade => ({ ...fade })));

  it('fades its new words in, over the shared step', () => {
    const pill = loadPill();
    pill.page.showSaveProblem(() => {});
    assert.deepEqual(wordFades(pill), [], 'the whole button is fading in already');
    pill.page.setSaveIndicator('Saving...');
    assert.deepEqual(wordFades(pill), [{ from: 0, duration: 150, easing: '--ease-standard' }]);
    pill.page.showSaveProblem(() => {});
    assert.equal(wordFades(pill).length, 2);
  });

  // glass-buttons.js reads a see-through word as no word.
  it('leaves that fade to Apple in the app, and plays none with Reduce Motion on', () => {
    for (const options of [{ isNative: true }, { isMotionReduced: true }]) {
      const pill = loadPill(options);
      pill.page.showSaveProblem(() => {});
      pill.page.setSaveIndicator('Saving...');
      assert.deepEqual(wordFades(pill), []);
    }
  });

  it('stays while the writer types on', () => {
    const pill = loadPill();
    pill.page.showSaveProblem(() => {});
    pill.page.setSaveIndicator('Unsaved');
    assert.equal(pill.isUp(), true);
    assert.equal(pill.words(), 'Not saved. Try again');
  });

  for (const status of ['Saved', '', 'Offline', 'Log in to save']) {
    it(`goes once the status is "${status}"`, () => {
      const pill = loadPill();
      pill.page.showSaveProblem(() => {});
      pill.page.setSaveIndicator(status);
      assert.equal(pill.isUp(), false);
    });
  }

  it('never shows for a save that is only on its way', () => {
    const pill = loadPill();
    pill.page.setSaveIndicator('Saving...');
    assert.equal(pill.isUp(), false);
  });

  it('stays away when the page notice already holds the choice', () => {
    const pill = loadPill();
    pill.page.showSaveProblem();
    assert.equal(pill.isUp(), false);
  });

  it('keeps the keyboard where it is on a tap', () => {
    const pill = loadPill();
    let wasStopped = false;
    pill.button.listeners.pointerdown({ preventDefault: () => { wasStopped = true; } });
    assert.equal(wasStopped, true);
  });
});

describe('the pill it shows in', () => {
  const button = HTML.match(/<button[^>]*id="save-pill-btn"[^>]*>/)[0];

  it('is Apple\'s glass in the app and presses like glass with words', () => {
    assert.match(button, /data-native-glass[\s>]/);
    assert.match(button, /data-glass-press="word"/);
  });

  it('is read aloud', () => {
    assert.match(HTML, /<div[^>]*id="save-pill"[^>]*role="status"/);
  });

  it('comes before the corner pill, which fades out for it', () => {
    assert.ok(HTML.indexOf('id="save-pill"') < HTML.indexOf('id="corner-pill"'));
    assert.match(CSS, /\.save-pill\.is-up ~ \.corner-pill \{[^}]*opacity: 0;[^}]*visibility: hidden;/);
  });

  it('fades over the step every floating button fades over', () => {
    const fade = /opacity var\(--duration-fast\) var\(--ease-standard\),\s*visibility var\(--duration-fast\)/;
    for (const selector of ['.save-pill .save-pill-btn', '.save-pill ~ .corner-pill']) {
      const rule = CSS.split('}').find(part => part.split('{')[0].trim().endsWith(selector) && fade.test(part));
      assert.ok(rule, `${selector} does not fade`);
      assert.match(rule, /scale var\(--duration-press-now\) var\(--ease-press-now\)/);
    }
  });

  // Apple's copies fade by themselves; the page's fade under them would
  // play a second one.
  it('leaves the fade to Apple in the app', () => {
    assert.match(CSS, /html\.glass-buttons-native \.save-pill \.save-pill-btn \{\s*filter: opacity\(0\);/,
      'the page\'s copy would flash before Apple\'s fades in');
    assert.match(CSS, /html\.glass-buttons-native \.save-pill \.save-pill-btn,\s*html\.glass-buttons-native \.save-pill ~ \.corner-pill \{\s*transition: none;/);
  });
});
