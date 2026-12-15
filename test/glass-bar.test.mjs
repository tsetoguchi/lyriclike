// The glass bar test (glass-bar.js): Apple's own toolbar stands in for the
// phone bar's two pills whenever today's bar would be on screen and
// uncovered, hides whenever it wouldn't, carries the switches and the theme,
// turns its taps into clicks on the page's own buttons, and gives the page's
// bar back when told to stop or when a native call fails.
//
//   node --test test/glass-bar.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const GlassBar = require('../glass-bar.js');

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const WIDTH = 390;
const HEIGHT = 844;
const NATIVE_HEIGHT = 80;
const NAV_HIDING = ['ducked', 'off-screen', 'keyboard-up', 'has-bar-slot'];
const BODY_HIDING = ['quiet-bar', 'is-tab-swiping', 'sidebar-open', 'sidebar-dragging'];
const MAIN_HIDING = ['is-side-panel-swiping', 'is-side-panel-settling', 'is-preview-swiping', 'is-preview-settling'];

function classList(...names) {
  const set = new Set(names);
  return {
    contains: (name) => set.has(name),
    add: (name) => set.add(name),
    remove: (name) => set.delete(name),
    toggle: (name, on) => (on ? set.add(name) : set.delete(name)),
    set,
  };
}

function makeElement({ id = '', parent = null, isLyrics = false, rect = null } = {}) {
  const attributes = {};
  const element = {
    id, parent, isLyrics, clicks: 0,
    classList: classList(),
    getAttribute: (name) => (name in attributes ? attributes[name] : null),
    setAttribute: (name, value) => { attributes[name] = String(value); },
    removeAttribute: (name) => { delete attributes[name]; },
    click: () => { element.clicks += 1; },
    getBoundingClientRect: () => rect || { left: 0, top: 0, width: 0, height: 0 },
    closest: (selector) => {
      assert.equal(selector, '.lyrics-panel');
      for (let node = element; node; node = node.parent) {
        if (node.isLyrics) return node;
      }
      return null;
    },
  };
  return element;
}

// A phone page: the lyrics panel with an editor line in it, the bar with its
// two pills under it, and the five buttons. `elementFromPoint` lands on the
// editor unless a test says otherwise.
function makePage() {
  const html = makeElement();
  const styles = new Map();
  html.style = {
    setProperty: (name, value) => styles.set(name, value),
    removeProperty: (name) => styles.delete(name),
    getPropertyValue: (name) => styles.get(name) || '',
  };
  const body = makeElement({ parent: html });
  const main = makeElement({ parent: body });
  const lyricsPanel = makeElement({ parent: main, isLyrics: true });
  const editorLine = makeElement({ parent: lyricsPanel });
  const outsider = makeElement({ parent: body });
  // The bar rests at 750 in its positioned parent; `slide` moves its boxes
  // (not its layout) down, as the duck's translate does.
  let slide = 0;
  const appContent = makeElement({ parent: body, rect: { left: 0, top: 0, width: WIDTH, height: HEIGHT } });
  const nav = makeElement({ id: 'bottom-nav', parent: body });
  nav.offsetParent = appContent;
  nav.offsetTop = 750;
  nav.getBoundingClientRect = () => ({ left: 0, top: 750 + slide, width: WIDTH, height: 94 });
  const switches = makeElement({ id: 'bar-switches', parent: nav });
  switches.getBoundingClientRect = () => ({ left: 16, top: 780 + slide, width: 150, height: 44 });
  const places = makeElement({ id: 'bar-places', parent: nav });
  places.getBoundingClientRect = () => ({ left: 270, top: 780 + slide, width: 104, height: 44 });
  const tour = makeElement({ id: 'coach-tour', parent: body });
  tour.hidden = true;
  const buttons = {};
  for (const [id, parent] of [
    ['syllable-toggle', switches], ['rhyme-scheme-toggle', switches], ['internal-rhyme-toggle', switches],
    ['notebook-btn', places], ['create-btn', places],
  ]) {
    buttons[id] = makeElement({ id, parent });
  }
  for (const id of ['syllable-toggle', 'rhyme-scheme-toggle', 'internal-rhyme-toggle']) {
    buttons[id].setAttribute('aria-pressed', 'false');
  }
  const byId = {
    'bottom-nav': nav, 'bar-switches': switches, 'bar-places': places, 'coach-tour': tour, ...buttons,
  };

  const frames = [];
  const listeners = { document: [], window: [] };
  const observers = [];
  const looked = [];
  let cover = () => editorLine;

  const window = {
    innerWidth: WIDTH,
    innerHeight: HEIGHT,
    isMobileView: () => true,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    cancelAnimationFrame: () => { frames.length = 0; },
    addEventListener: (type, handler) => listeners.window.push([type, handler]),
    removeEventListener: (type, handler) => {
      listeners.window = listeners.window.filter(([t, h]) => !(t === type && h === handler));
    },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; this.on = false; observers.push(this); }
      observe(target, options) { this.target = target; this.options = options; this.on = true; }
      disconnect() { this.on = false; }
    },
  };
  const document = {
    documentElement: html,
    body,
    defaultView: window,
    getElementById: (id) => byId[id] || null,
    querySelector: (selector) => (selector === '.main' ? main : null),
    elementFromPoint: (x, y) => {
      looked.push([x, y]);
      // Nothing is found off the screen, as in a browser.
      return x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? null : cover(x, y);
    },
    addEventListener: (type, handler, capture) => listeners.document.push([type, handler, capture]),
    removeEventListener: (type, handler) => {
      listeners.document = listeners.document.filter(([t, h]) => !(t === type && h === handler));
    },
  };

  const page = {
    window, document, html, body, main, nav, tour, lyricsPanel, editorLine, outsider, buttons, styles,
    frames, observers, looked,
    setCover: (fn) => { cover = fn; },
    setSlide: (px) => { slide = px; },
    // Tells the page's observer about changed nodes, as the browser would.
    mutate: (targets) => {
      const records = targets.map((target) => ({ type: 'attributes', target, attributeName: 'class' }));
      for (const observer of observers) if (observer.on) observer.callback(records);
    },
    setClass: (element, name, on = true) => {
      element.classList.toggle(name, on);
      page.mutate([element]);
    },
    fire: (type, target) => {
      for (const [t, handler] of listeners.document) if (t === type) handler({ type, target });
    },
    isWatching: () => observers.some((o) => o.on) || listeners.document.length > 0 || listeners.window.length > 0,
    // Runs the waiting frame, then lets the native calls settle.
    flush: async () => {
      while (frames.length) frames.shift()();
      await settle();
    },
  };
  return page;
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

// Stands in for NativeShell.glassBar: records each call, and can fail one.
function fakeGlassBar({ fail = {} } = {}) {
  const bar = { calls: [], tap: null };
  const answer = (name, value) => {
    bar.calls.push([name, ...(value === undefined ? [] : [value])]);
    if (fail[name]) return Promise.reject(new Error(`${name} failed`));
    return Promise.resolve(name === 'show' ? { height: NATIVE_HEIGHT } : undefined);
  };
  bar.available = async () => true;
  bar.show = (state) => answer('show', state);
  bar.update = (state) => answer('update', state);
  bar.hide = () => answer('hide');
  bar.onTap = (handler) => { bar.tap = handler; };
  bar.names = () => bar.calls.map(([name]) => name);
  return bar;
}

const ALL_OFF = { syllables: false, 'rhyme-scheme': false, 'internal-rhymes': false };

async function started(options) {
  const page = makePage();
  const glassBar = fakeGlassBar(options);
  const controller = GlassBar.createController({ document: page.document, window: page.window, glassBar });
  await controller.start();
  await settle();
  return { page, glassBar, controller };
}

describe('wantsNativeBar', () => {
  const clear = () => ({
    isMobile: true, nav: classList(), body: classList(), main: classList(), uncovered: true,
  });

  it('wants it on a phone with nothing in the way', () => {
    assert.equal(GlassBar.wantsNativeBar(clear()), true);
  });

  it('not off the phone layout', () => {
    assert.equal(GlassBar.wantsNativeBar({ ...clear(), isMobile: false }), false);
  });

  it('not when something covers the bar', () => {
    assert.equal(GlassBar.wantsNativeBar({ ...clear(), uncovered: false }), false);
  });

  for (const [where, names] of [['nav', NAV_HIDING], ['body', BODY_HIDING], ['main', MAIN_HIDING]]) {
    for (const name of names) {
      it(`not while ${where} has ${name}`, () => {
        assert.equal(GlassBar.wantsNativeBar({ ...clear(), [where]: classList(name) }), false);
      });
    }
  }

  it('asks about cover only once the classes all pass', () => {
    let asked = 0;
    const uncovered = () => { asked += 1; return true; };
    assert.equal(GlassBar.wantsNativeBar({ ...clear(), nav: classList('ducked'), uncovered }), false);
    assert.equal(asked, 0);
    assert.equal(GlassBar.wantsNativeBar({ ...clear(), uncovered }), true);
    assert.equal(asked, 1);
  });
});

describe('readSwitches', () => {
  it('reads each switch from aria-pressed', () => {
    const page = makePage();
    page.buttons['rhyme-scheme-toggle'].setAttribute('aria-pressed', 'true');
    assert.deepEqual(GlassBar.readSwitches(page.document), { ...ALL_OFF, 'rhyme-scheme': true });
  });
});

describe('isUncovered', () => {
  it('is uncovered when both pill centres land in the lyrics', () => {
    const page = makePage();
    assert.equal(GlassBar.isUncovered(page.document, 0), true);
    assert.deepEqual(page.looked, [[91, 802], [322, 802]]);
  });

  it('also looks just under the native bar top, once its height is known', () => {
    const page = makePage();
    GlassBar.isUncovered(page.document, NATIVE_HEIGHT);
    const edge = HEIGHT - NATIVE_HEIGHT + 4;
    assert.deepEqual(page.looked.slice(2), [[WIDTH * 0.1, edge], [WIDTH * 0.5, edge], [WIDTH * 0.9, edge]]);
  });
});

describe('the glass bar controller', () => {
  it('starts by marking the page and showing the bar', async () => {
    const { page, glassBar } = await started();
    assert.ok(page.html.classList.contains(GlassBar.NATIVE_CLASS));
    assert.deepEqual(glassBar.calls, [['show', { on: ALL_OFF, dark: true }]]);
    assert.equal(page.styles.get('--glass-bar-height'), `${NATIVE_HEIGHT}px`);
  });

  it('a native tap clicks the matching web button', async () => {
    const { page, glassBar } = await started();
    glassBar.tap('rhyme-scheme');
    assert.equal(page.buttons['rhyme-scheme-toggle'].clicks, 1);
    glassBar.tap('create');
    assert.equal(page.buttons['create-btn'].clicks, 1);
    assert.equal(page.buttons['syllable-toggle'].clicks, 0);
  });

  it('hides when the bar ducks, and shows again when it comes back', async () => {
    const { page, glassBar } = await started();
    page.setClass(page.nav, 'ducked');
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
    page.setClass(page.nav, 'ducked', false);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide', 'show']);
  });

  it('hides when something else is at the bar\'s spot', async () => {
    const { page, glassBar } = await started();
    page.setCover(() => page.outsider);
    page.mutate([page.outsider]);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
  });

  it('hides when only the native bar\'s top edge is covered', async () => {
    const { page, glassBar } = await started();
    const edge = HEIGHT - NATIVE_HEIGHT + 4;
    page.setCover((x, y) => (y === edge ? page.outsider : page.editorLine));
    page.mutate([page.outsider]);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
  });

  it('checks again when a transition ends', async () => {
    const { page, glassBar } = await started();
    await page.flush();
    page.setCover(() => page.outsider);
    page.fire('transitionend', page.outsider);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
  });

  it('checks again when a transition is cancelled', async () => {
    const { page, glassBar } = await started();
    await page.flush();
    page.setCover(() => page.outsider);
    page.fire('transitioncancel', page.outsider);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
  });

  it('shows again at once when the bar comes back, while it still slides in', async () => {
    const { page, glassBar } = await started();
    page.setClass(page.nav, 'ducked');
    page.setSlide(94);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
    // The class is off, but the bar is still below the screen, mid-slide.
    page.setClass(page.nav, 'ducked', false);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide', 'show']);
  });

  it('hands the tour the page\'s own pills while it is open', async () => {
    const { page, glassBar } = await started();
    page.tour.hidden = false;
    page.mutate([page.tour]);
    await page.flush();
    assert.equal(page.html.classList.contains(GlassBar.NATIVE_CLASS), false);
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
    page.tour.hidden = true;
    page.mutate([page.tour]);
    await page.flush();
    assert.ok(page.html.classList.contains(GlassBar.NATIVE_CLASS));
    assert.deepEqual(glassBar.names(), ['show', 'hide', 'show']);
  });

  it('ignores changes inside the lyrics area', async () => {
    const { page, glassBar } = await started();
    await page.flush();
    const before = glassBar.calls.length;
    page.looked.length = 0;
    page.setCover(() => page.outsider);
    for (let i = 0; i < 100; i += 1) page.mutate([page.editorLine, page.lyricsPanel]);
    for (let i = 0; i < 20; i += 1) {
      page.fire('transitionend', page.editorLine);
      page.fire('animationend', page.editorLine);
    }
    await page.flush();
    assert.equal(glassBar.calls.length, before);
    assert.deepEqual(page.looked, []);
  });

  it('starts with the bar covered: sends hide once', async () => {
    const page = makePage();
    page.setCover(() => page.outsider);
    const glassBar = fakeGlassBar();
    const controller = GlassBar.createController({ document: page.document, window: page.window, glassBar });
    await controller.start();
    page.mutate([page.outsider]);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['hide']);
  });

  it('sends switch changes, and nothing when nothing changed', async () => {
    const { page, glassBar } = await started();
    const syllables = page.buttons['syllable-toggle'];
    syllables.setAttribute('aria-pressed', 'true');
    page.mutate([syllables]);
    await page.flush();
    assert.deepEqual(glassBar.calls.at(-1), ['update', { on: { ...ALL_OFF, syllables: true }, dark: true }]);
    page.mutate([syllables]);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'update']);
  });

  it('sends a switch change made inside the lyrics area', async () => {
    const { page, glassBar } = await started();
    const rhymes = page.buttons['internal-rhyme-toggle'];
    rhymes.parent = page.lyricsPanel;
    rhymes.setAttribute('aria-pressed', 'true');
    page.mutate([rhymes]);
    await page.flush();
    assert.deepEqual(glassBar.calls.at(-1), ['update', { on: { ...ALL_OFF, 'internal-rhymes': true }, dark: true }]);
  });

  it('sends the theme when it changes', async () => {
    const { page, glassBar } = await started();
    page.html.setAttribute('data-theme', 'light');
    page.mutate([page.html]);
    await page.flush();
    assert.deepEqual(glassBar.calls.at(-1), ['update', { on: ALL_OFF, dark: false }]);
  });

  it('gives the extension bar slot the CSS bar', async () => {
    const { page, glassBar } = await started();
    page.setClass(page.nav, 'has-bar-slot');
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
    assert.ok(page.html.classList.contains(GlassBar.NATIVE_CLASS));
  });

  it('falls back to the CSS bar when show fails', async () => {
    const { page } = await started({ fail: { show: true } });
    assert.equal(page.html.classList.contains(GlassBar.NATIVE_CLASS), false);
    assert.equal(page.isWatching(), false);
  });

  for (const name of ['update', 'hide']) {
    it(`falls back when ${name} fails, and a later stop still runs`, async () => {
      const { page, glassBar, controller } = await started({ fail: { [name]: true } });
      if (name === 'update') page.html.setAttribute('data-theme', 'light');
      else page.setCover(() => page.outsider);
      page.mutate([page.html]);
      await page.flush();
      assert.equal(glassBar.names().includes(name), true);
      assert.equal(page.html.classList.contains(GlassBar.NATIVE_CLASS), false);
      assert.equal(page.isWatching(), false);
      const hidesBefore = glassBar.names().filter((n) => n === 'hide').length;
      await controller.stop();
      assert.equal(glassBar.names().filter((n) => n === 'hide').length, hidesBefore + 1);
    });
  }

  it('takes the native bar down when update fails', async () => {
    const { page, glassBar } = await started({ fail: { update: true } });
    page.html.setAttribute('data-theme', 'light');
    page.mutate([page.html]);
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'update', 'hide']);
  });

  it('stop() hides the bar and gives the CSS bar back', async () => {
    const { page, glassBar, controller } = await started();
    await controller.stop();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
    assert.equal(page.html.classList.contains(GlassBar.NATIVE_CLASS), false);
    assert.equal(page.styles.has('--glass-bar-height'), false);
    assert.equal(page.isWatching(), false);
    page.setClass(page.nav, 'ducked');
    await page.flush();
    assert.deepEqual(glassBar.names(), ['show', 'hide']);
  });

  it('stop() then start() shows it again', async () => {
    const { page, glassBar, controller } = await started();
    await controller.stop();
    await controller.start();
    await settle();
    assert.deepEqual(glassBar.names(), ['show', 'hide', 'show']);
    assert.ok(page.html.classList.contains(GlassBar.NATIVE_CLASS));
  });

  it('ignores taps once stopped', async () => {
    const { page, glassBar, controller } = await started();
    await controller.stop();
    glassBar.tap('notebook');
    assert.equal(page.buttons['notebook-btn'].clicks, 0);
  });
});

describe('the glass bar CSS', () => {
  const styles = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  function rulesFor(selectorPart) {
    const rules = [];
    const pattern = /([^{}]+)\{([^{}]*)\}/g;
    let match;
    while ((match = pattern.exec(styles))) {
      if (match[1].includes(selectorPart)) rules.push({ selector: match[1].trim(), body: match[2] });
    }
    return rules;
  }

  it('hides the two pills but keeps them laid out', () => {
    const rules = rulesFor('html.glass-bar-native .bottom-nav:not(.has-bar-slot) > .bar-switches');
    assert.equal(rules.length, 1);
    assert.match(rules[0].selector, /html\.glass-bar-native \.bottom-nav:not\(\.has-bar-slot\) > \.bar-places/);
    assert.match(rules[0].body, /visibility:\s*hidden/);
    assert.doesNotMatch(rules[0].body, /display:/);
  });

  it('keeps the bar at least as tall as the native one, except for the extension bar slot', () => {
    const sized = rulesFor('glass-bar-native').filter((r) => /min-height:\s*var\(--glass-bar-height/.test(r.body));
    assert.equal(sized.length, 1);
    assert.equal(sized[0].selector, 'html.glass-bar-native .bottom-nav:not(.has-bar-slot)');
  });

  it('leaves the bar\'s fade alone', () => {
    for (const rule of rulesFor('glass-bar-native')) {
      assert.doesNotMatch(rule.body, /background/, rule.selector);
    }
  });
});

describe('the Settings switch for the glass bar', () => {
  function fakeStorage(initial = {}) {
    const items = new Map(Object.entries(initial));
    return {
      getItem: (key) => (items.has(key) ? items.get(key) : null),
      setItem: (key, value) => items.set(key, String(value)),
      items,
    };
  }

  function makeRow() {
    const handlers = {};
    const row = makeElement({ id: 'glass-bar-toggle-btn' });
    row.hidden = true;
    row.setAttribute('aria-checked', 'true');
    row.addEventListener = (type, handler) => { handlers[type] = handler; };
    row.press = () => {
      handlers.pointerdown({ pointerType: 'touch' });
      handlers.click({});
    };
    return row;
  }

  async function installed({ available = true, stored = {} } = {}) {
    const row = makeRow();
    const storage = fakeStorage(stored);
    const calls = [];
    const felt = [];
    const controller = {
      start: async () => { calls.push('start'); },
      stop: async () => { calls.push('stop'); },
    };
    const glassBar = { available: async () => available };
    const haptics = { prepareTap: () => felt.push('prepareTap'), tap: () => felt.push('tap') };
    const document = { getElementById: (id) => (id === 'glass-bar-toggle-btn' ? row : null) };
    await GlassBar.installSettingsRow({ document, storage, glassBar, controller, haptics });
    return { row, storage, calls, felt };
  }

  it('reads the stored choice: on unless it says off', () => {
    assert.equal(GlassBar.STORAGE_KEY, 'glassBarTest');
    assert.equal(GlassBar.isSettingOn(fakeStorage()), true);
    assert.equal(GlassBar.isSettingOn(fakeStorage({ glassBarTest: 'on' })), true);
    assert.equal(GlassBar.isSettingOn(fakeStorage({ glassBarTest: 'off' })), false);
    assert.equal(GlassBar.isSettingOn(null), true);
    assert.equal(GlassBar.isSettingOn({ getItem: () => { throw new Error('blocked'); } }), true);
  });

  it('the row stays hidden when the bar is unavailable', async () => {
    const { row, calls } = await installed({ available: false });
    assert.equal(row.hidden, true);
    assert.deepEqual(calls, []);
  });

  it('the row shows and the bar starts when available and on', async () => {
    const { row, calls } = await installed();
    assert.equal(row.hidden, false);
    assert.equal(row.getAttribute('aria-checked'), 'true');
    assert.deepEqual(calls, ['start']);
  });

  it('the row shows switched off, and the bar waits, when stored off', async () => {
    const { row, calls } = await installed({ stored: { glassBarTest: 'off' } });
    assert.equal(row.hidden, false);
    assert.equal(row.getAttribute('aria-checked'), 'false');
    assert.deepEqual(calls, []);
  });

  it('flipping off stores it and gives the CSS bar back; on again starts it', async () => {
    const { row, storage, calls } = await installed();
    row.press();
    assert.equal(storage.items.get('glassBarTest'), 'off');
    assert.equal(row.getAttribute('aria-checked'), 'false');
    assert.deepEqual(calls, ['start', 'stop']);
    row.press();
    assert.equal(storage.items.get('glassBarTest'), 'on');
    assert.equal(row.getAttribute('aria-checked'), 'true');
    assert.deepEqual(calls, ['start', 'stop', 'start']);
  });

  it('flips with the switches\' light tap, readied at the touch', async () => {
    const { row, felt } = await installed();
    row.press();
    assert.deepEqual(felt, ['prepareTap', 'tap']);
  });

  it('with no shell the script does nothing', () => {
    const asked = [];
    const context = {
      document: { getElementById: (id) => { asked.push(id); return null; } },
    };
    vm.runInNewContext(read('glass-bar.js'), context);
    assert.deepEqual(asked, []);
  });

  it('the Settings menu has the row, hidden until the bar is available', () => {
    const html = read('index.html');
    const row = html.match(/<button id="glass-bar-toggle-btn"[^>]*>/);
    assert.ok(row, 'row missing');
    assert.match(row[0], /role="switch"/);
    assert.match(row[0], /aria-checked="true"/);
    assert.match(row[0], /\shidden[\s>]/);
    assert.ok(html.indexOf('id="glass-bar-toggle-btn"') > html.indexOf('id="theme-toggle-btn"'));
    assert.match(html, /Apple glass bar \(test\)<span class="account-menu-switch" aria-hidden="true"><\/span><\/button>/);
  });
});
