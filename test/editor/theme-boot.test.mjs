// theme-boot.js: a theme change lands on every element in the same frame.
// Hover fades on background and color would otherwise play on a theme change
// too, so the rhyme group headers and chips trailed the rest of the page.
//
//   node --test test/editor/theme-boot.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../theme-boot.js', import.meta.url), 'utf8');
const SWAP_CLASS = 'is-theme-swapping';

// A root element that logs, in order, each class change, theme change and
// layout read, so a test can see what was on while the colors flipped.
function fakeRoot(log) {
  const classes = new Set();
  const attributes = new Map();
  return {
    classList: {
      add: name => { classes.add(name); log.push(`add ${name}`); },
      remove: name => { classes.delete(name); log.push(`remove ${name}`); },
      contains: name => classes.has(name),
    },
    getAttribute: name => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute: (name, value) => {
      attributes.set(name, value);
      if (name === 'data-theme') log.push(`theme ${value} (swapping: ${classes.has(SWAP_CLASS)})`);
      else log.push(`${name} ${value}`);
    },
    removeAttribute: name => {
      attributes.delete(name);
      log.push(`theme dark (swapping: ${classes.has(SWAP_CLASS)})`);
    },
    get offsetWidth() {
      log.push('layout');
      return 0;
    },
  };
}

function loadThemeBoot({ signedIn = true, saved = 'dark' } = {}) {
  const log = [];
  const root = fakeRoot(log);
  const store = new Map([['signed_in_hint', signedIn ? '1' : null], ['theme', saved]]);
  const window = {
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    Capacitor: { Plugins: { StatusBar: { setStyle: ({ style }) => log.push(`status bar ${style}`) } } },
  };
  const context = {
    window,
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    },
    document: {
      documentElement: root,
      body: {},
      querySelector: () => null,
      addEventListener() {},
    },
  };
  context.window.document = context.document;
  vm.runInNewContext(SOURCE, context);
  log.length = 0;
  return { AppTheme: window.AppTheme, log, root };
}

describe('theme-boot', () => {
  it('flips the colors with the fades off, then applies them before turning fades back on', () => {
    const { AppTheme, log, root } = loadThemeBoot({ saved: 'dark' });
    AppTheme.set('light');
    assert.deepEqual(log, [
      `add ${SWAP_CLASS}`,
      'theme light (swapping: true)',
      'layout',
      `remove ${SWAP_CLASS}`,
      'data-native-theme light',
      'status bar LIGHT',
    ]);
    assert.equal(root.classList.contains(SWAP_CLASS), false);
  });

  it('does the same going back to dark', () => {
    const { AppTheme, log } = loadThemeBoot({ saved: 'light' });
    AppTheme.set('dark');
    assert.deepEqual(log, [
      `add ${SWAP_CLASS}`,
      'theme dark (swapping: true)',
      'layout',
      `remove ${SWAP_CLASS}`,
      'data-native-theme dark',
      'status bar DARK',
    ]);
  });

  // theme-switch.js's reveal: the page turns under the picture of the old
  // one, and Apple's parts (glass bar, glass buttons, clock) wait for the
  // reveal to cross the screen, then all turn at once.
  it('holds Apple\'s parts on the old theme until the reveal settles them', () => {
    const { AppTheme, log, root } = loadThemeBoot({ saved: 'dark' });
    AppTheme.setPage('light');
    assert.equal(root.getAttribute('data-theme'), 'light');
    assert.equal(root.getAttribute('data-native-theme'), 'dark');
    assert.equal(log.some(entry => entry.startsWith('status bar')), false);
    log.length = 0;
    AppTheme.settleNative();
    assert.deepEqual(log, ['data-native-theme light', 'status bar LIGHT']);
  });

  it('settles Apple\'s parts on the theme the page shows', () => {
    const { AppTheme, root } = loadThemeBoot({ signedIn: false, saved: 'dark' });
    AppTheme.setPage('light');
    AppTheme.settleNative();
    assert.equal(root.getAttribute('data-native-theme'), 'light');
  });

  it('saves the choice a reveal makes', () => {
    const { AppTheme } = loadThemeBoot({ saved: 'dark' });
    AppTheme.setPage('light');
    assert.equal(AppTheme.current(), 'light');
  });

  it('leaves the page alone when the theme does not change', () => {
    const { AppTheme, log } = loadThemeBoot({ saved: 'light' });
    AppTheme.set('light');
    assert.equal(log.some(entry => entry === 'layout' || entry.startsWith('add')), false);
  });
});

describe('theme swap stylesheet', () => {
  const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');

  it('turns transitions off while the theme swaps', () => {
    assert.match(css, /:root\.is-theme-swapping \*[^{]*\{\s*transition: none !important;\s*\}/);
  });

  it('lets the reveal cover the old theme instead of blending with it', () => {
    const rule = css.match(/:root\.is-theme-revealing::view-transition-old\(root\),\s*:root\.is-theme-revealing::view-transition-new\(root\) \{[^}]*\}/);
    assert.ok(rule, 'no rule for the reveal');
    assert.match(rule[0], /animation: none;/);
    assert.match(rule[0], /mix-blend-mode: normal;/);
  });

  // The circle moves by transforms only (theme-switch.js), so the stylesheet
  // gives the new picture its own round window and no clip-path.
  it('gives the circle a round window of its own and no clip-path', () => {
    assert.match(css, /:root\.is-theme-circle \{\s*view-transition-name: theme-before;\s*\}/);
    assert.match(css, /:root\.is-theme-circle\.is-theme-after \{\s*view-transition-name: theme-after;\s*\}/);
    const pair = css.match(/:root\.is-theme-circle::view-transition-image-pair\(theme-after\) \{[^}]*\}/);
    assert.ok(pair, 'no window rule');
    assert.match(pair[0], /border-radius: 50%;/);
    assert.match(pair[0], /overflow: hidden;/);
    assert.doesNotMatch(readFileSync(new URL('../../theme-switch.js', import.meta.url), 'utf8'), /clipPath/);
  });

  it('keeps the light mode switch sliding while the theme swaps', () => {
    const rule = css.match(/([^{}]*)\{\s*transition: none !important;\s*\}/g)
      .find(block => block.includes('is-theme-swapping'));
    assert.ok(rule.includes(':not(.account-menu-switch)'), rule);
  });
});
