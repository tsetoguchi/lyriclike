// The phone's status bar in the apps: its clock follows the page's light or
// dark look (theme-boot.js), and a tap on it scrolls the list in front to the
// top (status-bar-tap.js).
//
//   node --test test/phone/status-bar.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { frontList } = require('../../status-bar-tap.js');
const THEME_SOURCE = readFileSync(new URL('../../theme-boot.js', import.meta.url), 'utf8');
const PLIST = readFileSync(new URL('../../mobile/ios/App/App/Info.plist', import.meta.url), 'utf8');

function loadThemeBoot({ statusBar, signedIn = true, saved = null, systemLight = false } = {}) {
  const store = new Map([['signed_in_hint', signedIn ? '1' : null], ['theme', saved]]);
  const listeners = {};
  const window = {
    matchMedia: () => ({ matches: systemLight, addEventListener() {} }),
    Capacitor: statusBar === undefined ? undefined : { Plugins: { StatusBar: statusBar } },
  };
  const root = {
    classList: { add() {}, remove() {}, contains: () => false },
    getAttribute: () => null,
    setAttribute() {},
    removeAttribute() {},
    offsetWidth: 0,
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
      addEventListener: (name, handler) => { listeners[name] = handler; },
    },
  };
  vm.runInNewContext(THEME_SOURCE, context);
  return { AppTheme: window.AppTheme, window, listeners };
}

function recordingStatusBar() {
  const styles = [];
  return { styles, setStyle: ({ style }) => { styles.push(style); return Promise.resolve(); } };
}

describe('status bar style', () => {
  it('gives a light page dark text and a dark page light text', () => {
    const statusBar = recordingStatusBar();
    const { AppTheme } = loadThemeBoot({ statusBar, saved: 'dark' });
    AppTheme.set('light');
    AppTheme.set('dark');
    assert.deepEqual(statusBar.styles, ['DARK', 'LIGHT', 'DARK']);
  });

  it('follows a light phone when no choice is saved', () => {
    const statusBar = recordingStatusBar();
    loadThemeBoot({ statusBar, systemLight: true });
    assert.deepEqual(statusBar.styles, ['LIGHT']);
  });

  it('stays light text while signed out, since the page is always dark then', () => {
    const statusBar = recordingStatusBar();
    loadThemeBoot({ statusBar, signedIn: false, systemLight: true });
    assert.deepEqual(statusBar.styles, ['DARK']);
  });

  it('does nothing on the website, where there is no plugin', () => {
    const { AppTheme } = loadThemeBoot();
    assert.doesNotThrow(() => AppTheme.set('light'));
  });

  it('swallows a refused or throwing call', () => {
    const refusing = { setStyle: () => Promise.reject(new Error('no')) };
    assert.doesNotThrow(() => loadThemeBoot({ statusBar: refusing }));
    const throwing = { setStyle: () => { throw new Error('no'); } };
    assert.doesNotThrow(() => loadThemeBoot({ statusBar: throwing }));
  });

  it('lets the app follow the phone: the plist no longer forces dark', () => {
    assert.doesNotMatch(PLIST, /UIUserInterfaceStyle/);
    // The plugin can only set the style with this on.
    assert.match(PLIST, /<key>UIViewControllerBasedStatusBarAppearance<\/key>\s*<true\/>/);
  });
});

describe('status bar tap', () => {
  const base = { isHubShowing: false, hasSidebarOpen: false, isRhymesTab: false };

  it('scrolls the lyrics by default', () => {
    assert.equal(frontList(base), 'lyrics');
  });

  it('scrolls the rhymes on the Rhymes tab', () => {
    assert.equal(frontList({ ...base, isRhymesTab: true }), 'rhymes');
  });

  it('scrolls the sidebar pages when the sidebar is open, over any tab', () => {
    assert.equal(frontList({ ...base, hasSidebarOpen: true, isRhymesTab: true }), 'sidebar');
  });

  it('scrolls nothing on the start screen', () => {
    assert.equal(frontList({ ...base, isHubShowing: true, hasSidebarOpen: true }), null);
  });
});
