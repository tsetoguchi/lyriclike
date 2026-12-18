// The desktop keyboard path: a skip link first, the lookup box before the
// panel's X, and three shortcuts that never fire under a dialog.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function load({ platform = 'Win32', wide = true, dialog = false, list = false } = {}) {
  const calls = [];
  const els = {};
  const el = (id, title) => {
    const attrs = title ? { title } : {};
    els[id] = {
      id,
      attrs,
      listeners: {},
      setAttribute(name, value) { attrs[name] = value; },
      getAttribute(name) { return name in attrs ? attrs[name] : null; },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      focus() { calls.push('focus ' + id); },
      select() { calls.push('select ' + id); },
    };
  };
  el('rail-open-btn', 'Show sidebar');
  el('sidebar-close-btn', 'Hide sidebar');
  el('rhymes-close-btn', 'Close rhymes');
  el('rhymes-chip');
  el('rhyme-lookup');
  el('skip-to-lyrics');
  el('lyrics');
  el('shortcuts-open');
  let docKey = null;
  let sidebarOpen = true;
  let rhymesOpen = true;
  let listOpen = list;
  const root = {
    navigator: { platform },
    matchMedia: () => ({ matches: wide }),
    Sidebar: {
      isOpen: () => sidebarOpen,
      show() { sidebarOpen = true; calls.push('sidebar show'); },
      hide() { sidebarOpen = false; calls.push('sidebar hide'); },
    },
    ShortcutsList: {
      isOpen: () => listOpen,
      toggle() { listOpen = !listOpen; calls.push(listOpen ? 'list open' : 'list close'); },
    },
    RhymesPanel: {
      isOpen: () => rhymesOpen,
      open() { rhymesOpen = true; calls.push('rhymes open'); },
      close() { rhymesOpen = false; calls.push('rhymes close'); },
    },
    document: {
      activeElement: null,
      getElementById: (id) => els[id] || null,
      querySelectorAll: () => [
        { checkVisibility: () => false },
        { checkVisibility: () => dialog },
      ],
      addEventListener(type, fn) { if (type === 'keydown') docKey = fn; },
    },
  };
  vm.runInNewContext(read('keyboard-shortcuts.js'), root);
  const press = (key, mods = {}) => {
    const event = {
      key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false,
      prevented: false, preventDefault() { this.prevented = true; }, ...mods,
    };
    docKey(event);
    return event;
  };
  const setActive = (id) => { root.document.activeElement = els[id]; };
  return { calls, els, press, setActive, closeRhymes: () => { rhymesOpen = false; } };
}

describe('keyboard shortcuts', () => {
  it('Ctrl+\\ hides and shows the sidebar', () => {
    const t = load();
    assert.equal(t.press('\\', { ctrlKey: true }).prevented, true);
    t.press('\\', { ctrlKey: true });
    assert.deepEqual(t.calls, ['sidebar hide', 'sidebar show']);
  });

  it('Ctrl+. closes and opens the rhymes panel', () => {
    const t = load();
    t.press('.', { ctrlKey: true });
    t.press('.', { ctrlKey: true });
    assert.deepEqual(t.calls, ['rhymes close', 'rhymes open']);
  });

  it('Ctrl+. reopened mid-line leaves the caret in the lyrics', () => {
    const t = load();
    t.closeRhymes();
    t.setActive('lyrics');
    t.press('.', { ctrlKey: true });
    assert.deepEqual(t.calls, ['rhymes open', 'focus lyrics']);
  });

  it('Ctrl+Space opens a closed panel and puts the caret in the lookup box', () => {
    const t = load();
    t.closeRhymes();
    assert.equal(t.press('k', { ctrlKey: true }).prevented, false);
    assert.equal(t.press(' ', { ctrlKey: true }).prevented, true);
    assert.deepEqual(t.calls, ['rhymes open', 'focus rhyme-lookup', 'select rhyme-lookup']);
  });

  it('uses ⌘ on a Mac and leaves Ctrl alone there', () => {
    const t = load({ platform: 'MacIntel' });
    assert.equal(t.press('.', { ctrlKey: true }).prevented, false);
    assert.equal(t.press('.', { metaKey: true }).prevented, true);
    assert.equal(t.els['rail-open-btn'].attrs['aria-keyshortcuts'], 'Meta+\\');
  });

  it('keeps Ctrl+Space for lookup on a Mac, since ⌘+Space is Spotlight', () => {
    const t = load({ platform: 'MacIntel' });
    assert.equal(t.press(' ', { metaKey: true }).prevented, false);
    assert.equal(t.press(' ', { ctrlKey: true }).prevented, true);
    assert.equal(t.els['rhyme-lookup'].attrs['aria-keyshortcuts'], 'Control+Space');
  });

  it('leaves Shift and Alt combinations to the browser', () => {
    const t = load();
    assert.equal(t.press(' ', { ctrlKey: true, shiftKey: true }).prevented, false);
    assert.equal(t.press('.', { ctrlKey: true, altKey: true }).prevented, false);
    assert.deepEqual(t.calls, []);
  });

  it('does nothing while a dialog is open', () => {
    const t = load({ dialog: true });
    assert.equal(t.press('\\', { ctrlKey: true }).prevented, false);
    assert.deepEqual(t.calls, []);
  });

  it('Ctrl+/ opens the list of shortcuts', () => {
    const t = load();
    assert.equal(t.press('/', { ctrlKey: true }).prevented, true);
    assert.deepEqual(t.calls, ['list open']);
  });

  it('Ctrl+/ closes the list again, though the list is a dialog', () => {
    const t = load({ dialog: true, list: true });
    assert.equal(t.press('/', { ctrlKey: true }).prevented, true);
    assert.deepEqual(t.calls, ['list close']);
  });

  it('Ctrl+/ does not open the list over another dialog', () => {
    const t = load({ dialog: true });
    assert.equal(t.press('/', { ctrlKey: true }).prevented, false);
    assert.deepEqual(t.calls, []);
  });

  it('the Shortcuts link tells screen readers its key', () => {
    const t = load({ platform: 'MacIntel' });
    assert.equal(t.els['shortcuts-open'].attrs['aria-keyshortcuts'], 'Meta+/');
  });

  it('leaves the phone rhymes screen to its own switch', () => {
    const t = load({ wide: false });
    assert.equal(t.press('.', { ctrlKey: true }).prevented, false);
  });

  it('names the shortcut in the tooltip and for screen readers', () => {
    const t = load();
    assert.equal(t.els['rail-open-btn'].attrs.title, 'Show sidebar (Ctrl+\\)');
    assert.equal(t.els['rhymes-close-btn'].attrs['aria-keyshortcuts'], 'Control+.');
    assert.equal(t.els['rhymes-chip'].attrs.title, undefined);
  });

  it('the skip link puts the caret in the lyrics', () => {
    const t = load();
    const event = { prevented: false, preventDefault() { this.prevented = true; } };
    t.els['skip-to-lyrics'].listeners.click(event);
    assert.equal(event.prevented, true);
    assert.deepEqual(t.calls, ['focus lyrics']);
  });
});

describe('keyboard order in the page', () => {
  const html = read('index.html');

  it('the skip link is the first thing a Tab reaches', () => {
    const body = html.slice(html.indexOf('<body>'));
    const firstFocusable = body.match(/<(a|button|input|textarea)\b[^>]*>/);
    assert.match(firstFocusable[0], /id="skip-to-lyrics"/);
  });

  it('the lookup box comes before the panel X', () => {
    assert.ok(html.indexOf('id="rhyme-lookup"') < html.indexOf('id="rhymes-close-btn"'));
  });

  it('the script is served fresh like the others', () => {
    assert.match(read('_headers'), /\/keyboard-shortcuts\.js\n  Cache-Control: no-cache/);
    assert.match(read('_headers'), /\/shortcuts-list\.js\n  Cache-Control: no-cache/);
  });
});
