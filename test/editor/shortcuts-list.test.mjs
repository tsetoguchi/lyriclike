// The list of keyboard shortcuts: the shared popup parts, opened and closed
// the way dialog.js does, with focus going back where it was.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function makeEl(id) {
  const classes = new Set();
  return {
    id,
    hidden: id === 'shortcuts-overlay',
    isConnected: true,
    textContent: 'Ctrl',
    listeners: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    inMenu: false,
    closest(sel) { return sel.split(',').map((one) => one.trim()).includes('.account-menu') && this.inMenu ? {} : null; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    focus() { calls.push('focus ' + id); },
  };
}

let calls;

function load({ platform = 'Win32' } = {}) {
  calls = [];
  const timers = [];
  const els = {};
  for (const id of ['shortcuts-overlay', 'shortcuts-panel', 'shortcuts-close', 'shortcuts-open',
    'account-shortcuts-btn', 'account-settings-btn', 'lyrics']) {
    els[id] = makeEl(id);
  }
  els['account-shortcuts-btn'].inMenu = true;
  const mods = [makeEl('mod-1'), makeEl('mod-2')];
  els['shortcuts-overlay'].querySelectorAll = () => mods;
  const root = {
    navigator: { platform },
    readMotionMs: (token) => { calls.push('read ' + token); return 200; },
    closeAccountMenu: () => calls.push('close menu'),
    setTimeout: (fn) => timers.push(fn),
    document: {
      activeElement: els.lyrics,
      getElementById: (id) => els[id] || null,
      querySelectorAll: (sel) => (sel === '[data-shortcuts-open]'
        ? [els['shortcuts-open'], els['account-shortcuts-btn']] : []),
    },
  };
  vm.runInNewContext(read('shortcuts-list.js'), root);
  const runTimers = () => { while (timers.length) timers.shift()(); };
  return { root, els, mods, runTimers, list: root.ShortcutsList };
}

describe('shortcuts list', () => {
  it('opens like dialog.js: unhidden and "open" together, focus on the panel', () => {
    const t = load();
    const link = t.els['shortcuts-open'];
    link.listeners.click({ currentTarget: link });
    assert.equal(t.els['shortcuts-overlay'].hidden, false);
    assert.equal(t.list.isOpen(), true);
    t.runTimers();
    assert.deepEqual(calls, ['focus shortcuts-panel']);
  });

  it('closes after the fade token and puts focus back where it was', () => {
    const t = load();
    t.list.open();
    t.runTimers();
    calls.length = 0;
    t.list.close();
    assert.equal(t.list.isOpen(), false);
    assert.equal(t.els['shortcuts-overlay'].hidden, false, 'still fading');
    assert.deepEqual(calls, ['read --duration-base', 'focus lyrics']);
    t.runTimers();
    assert.equal(t.els['shortcuts-overlay'].hidden, true);
  });

  it('the Settings menu row closes the menu, and focus goes back to its button', () => {
    const t = load();
    const row = t.els['account-shortcuts-btn'];
    row.listeners.click({ currentTarget: row });
    assert.equal(t.list.isOpen(), true);
    t.list.close();
    assert.deepEqual(calls, ['close menu', 'read --duration-base', 'focus account-settings-btn']);
  });

  it('opened from the foot link, focus goes back to the link', () => {
    const t = load();
    const link = t.els['shortcuts-open'];
    link.listeners.click({ currentTarget: link });
    t.list.close();
    assert.deepEqual(calls, ['read --duration-base', 'focus shortcuts-open']);
  });

  it('Esc, the X and the dim each close it', () => {
    for (const how of ['esc', 'x', 'dim']) {
      const t = load();
      t.list.open();
      const overlay = t.els['shortcuts-overlay'];
      if (how === 'esc') overlay.listeners.keydown({ key: 'Escape', preventDefault() {} });
      if (how === 'x') t.els['shortcuts-close'].listeners.click();
      if (how === 'dim') overlay.listeners.click({ target: overlay });
      assert.equal(t.list.isOpen(), false, how);
    }
  });

  it('a click inside the panel leaves it open', () => {
    const t = load();
    t.list.open();
    t.els['shortcuts-overlay'].listeners.click({ target: t.els['shortcuts-panel'] });
    assert.equal(t.list.isOpen(), true);
  });

  it('toggle opens and closes', () => {
    const t = load();
    t.list.toggle();
    assert.equal(t.list.isOpen(), true);
    t.list.toggle();
    assert.equal(t.list.isOpen(), false);
  });

  it('shows ⌘ on a Mac and Ctrl elsewhere', () => {
    assert.deepEqual(load({ platform: 'MacIntel' }).mods.map((k) => k.textContent), ['⌘', '⌘']);
    assert.deepEqual(load().mods.map((k) => k.textContent), ['Ctrl', 'Ctrl']);
  });
});

describe('shortcuts list in the page', () => {
  const html = read('index.html');
  const popup = html.slice(html.indexOf('id="shortcuts-overlay"'), html.indexOf('id="page-menu-overlay"'));

  it('is built from the shared popup parts', () => {
    assert.match(popup, /class="modal-overlay" hidden/);
    assert.match(popup, /class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title"/);
    assert.match(popup, /class="icon-btn modal-close" aria-label="Close"/);
    assert.match(popup, /class="modal-header"/);
  });

  it('lists every shortcut keyboard-shortcuts.js has', () => {
    const keys = [...read('keyboard-shortcuts.js').matchAll(/keys: isMac \? 'Meta\+(.+?)'/g)].map((m) => m[1]);
    const shown = [...popup.matchAll(/<kbd data-mod>Ctrl<\/kbd><kbd>(.+?)<\/kbd>/g)].map((m) => m[1]);
    assert.deepEqual(shown.sort(), keys.map((k) => k.replace('\\\\', '\\')).sort());
  });

  it('keeps the Shortcuts link out of the slot a script refills', () => {
    const foot = html.match(/<p class="sidebar-links">.*<\/p>/)[0];
    const slot = foot.match(/<span id="sidebar-foot-slot">.*?<\/span>/)[0];
    assert.doesNotMatch(slot, /shortcuts-open/);
    assert.match(foot, /id="shortcuts-open"/);
  });

  it('spaces the foot links with a gap, never dots', () => {
    const foot = html.match(/<p class="sidebar-links">.*<\/p>/)[0];
    assert.doesNotMatch(foot, /·/);
    const css = read('styles.css');
    assert.match(css, /\.sidebar-links \{\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  column-gap: var\(--space-3\);\n  row-gap: var\(--space-1\);/);
    assert.doesNotMatch(css, /\.sidebar-feedback-text::after/);
  });

  it('has a Settings menu row, which phones hide like the foot link', () => {
    assert.match(html, /id="account-shortcuts-btn" class="account-menu-item account-menu-shortcuts"[^>]*\n\s*data-shortcuts-open/);
    assert.match(read('styles.css'), /\.shortcuts-link-wrap,\n  \.account-menu-shortcuts \{\n    display: none;/);
  });

  it('loads after motion.js, which it reads the fade from', () => {
    assert.ok(html.indexOf('src="motion.js"') < html.indexOf('src="shortcuts-list.js"'));
  });
});
