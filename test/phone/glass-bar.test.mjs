// Apple's glass bar (glass-bar.js): Apple's own toolbar stands in for the
// phone bar's two pills whenever today's bar would be on screen and
// uncovered, hides whenever it wouldn't, carries the switches and the theme,
// turns its taps into clicks on the page's own buttons, and gives the page's
// bar back when told to stop or when a native call fails.
//
//   node --test test/phone/glass-bar.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const GlassBar = require('../../glass-bar.js');

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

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
    documentListeners: () => listeners.document,
    fireWindow: (type) => {
      for (const [t, handler] of listeners.window) if (t === type) handler({ type });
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
    assert.deepEqual(glassBar.calls, [['show', { on: ALL_OFF, dark: true, amber: false }]]);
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
    assert.deepEqual(glassBar.calls.at(-1), ['update', { on: { ...ALL_OFF, syllables: true }, dark: true, amber: false }]);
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
    assert.deepEqual(glassBar.calls.at(-1), ['update', { on: { ...ALL_OFF, 'internal-rhymes': true }, dark: true, amber: false }]);
  });

  it('sends the theme when it changes', async () => {
    const { page, glassBar } = await started();
    page.html.setAttribute('data-native-theme', 'light');
    page.mutate([page.html]);
    await page.flush();
    assert.deepEqual(glassBar.calls.at(-1), ['update', { on: ALL_OFF, dark: false, amber: false }]);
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
      if (name === 'update') page.html.setAttribute('data-native-theme', 'light');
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
    page.html.setAttribute('data-native-theme', 'light');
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

describe('the native bar\'s on look', () => {
  it('tints a switch that is on with the brand amber, not the system blue', () => {
    const swift = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Plugin.swift');
    const accent = read('tokens.css').match(/^\s*--accent:\s*#([0-9a-f]{6})/im);
    assert.ok(accent, '--accent missing');
    const [r, g, b] = accent[1].match(/../g).map((hex) => parseInt(hex, 16));
    assert.match(swift, new RegExp(`AMBER = UIColor\\(red: ${r} / 255, green: ${g} / 255, blue: ${b} / 255, alpha: 1\\)`));
    assert.match(swift, /item\.tintColor = amberOn \? ON_TINT : GRAY_ON\n/);
    assert.match(swift, /item\.isSelected = isOn/);
  });

  // A tint that changes as a switch turns on makes Apple fade the fill in
  // from the system blue: a blue flash on every tap.
  it('never changes a switch\'s tint when it turns on or off', () => {
    const swift = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Plugin.swift');
    const applyOn = swift.match(/private func applyOn\([\s\S]*?\n    \}\n/);
    assert.ok(applyOn, 'applyOn missing');
    assert.doesNotMatch(applyOn[0], /tintColor/);
    assert.match(swift, /withTintColor\(ink, renderingMode: \.alwaysOriginal\)/);
    assert.match(swift, /ON_TINT = UIColor \{ \$0\.userInterfaceStyle == \.dark \? AMBER_DARK_ASK : AMBER \}/);
  });

  it('draws the on icon in the ink that sits on amber, in both themes', () => {
    const swift = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Plugin.swift');
    const ink = read('tokens.css').match(/^\s*--on-accent:\s*#([0-9a-f]{6})/im);
    assert.ok(ink, '--on-accent missing');
    const [r, g, b] = ink[1].match(/../g).map((hex) => parseInt(hex, 16));
    assert.match(swift, new RegExp(`AMBER_INK = UIColor\\(red: ${r} / 255, green: ${g} / 255, blue: ${b} / 255, alpha: 1\\)`));
    assert.match(swift, /withTintColor\(AMBER_INK, renderingMode: \.alwaysOriginal\)/);
  });

  // switch-look.js: amber is off for now, so an on switch is Apple's gray
  // with the icon in ink, and the page's own pill matches it.
  it('draws an on switch gray with an ink icon while the amber look is off', () => {
    const swift = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Plugin.swift');
    assert.match(swift, /let image = isOn && amberOn \? entry\.on : offImage/);
    assert.match(swift, /let amber = call\.getBool\("amber"\) \?\? true/);
    const tokens = read('tokens.css');
    assert.match(tokens, /^\s*--glass-on-ink: var\(--ink\);/m);
    assert.match(tokens, /:root\.amber-switches:not\(\[data-theme="light"\]\) \{\s*--glass-on-ink: var\(--accent\);/);
  });

  it('keeps amber switched off, with one line to bring it back', () => {
    assert.match(read('switch-look.js'), /^\s*const AMBER_ON = false;/m);
    assert.match(read('index.html'), /<script src="switch-look\.js"><\/script>/);
  });
});

// quiet-start.js's plan: the chip, then the bar's buttons, 150ms apart.
const PLAN = {
  steps: [
    { id: 'rhymes-chip', delay: 0 },
    { id: 'internal-rhyme-toggle', delay: 150 },
    { id: 'rhyme-scheme-toggle', delay: 300 },
    { id: 'notebook-btn', delay: 450 },
    { id: 'syllable-toggle', delay: 600 },
    { id: 'create-btn', delay: 750 },
  ],
  duration: 250,
};

describe('the quiet first visit\'s pop on Apple\'s bar', () => {
  // A hand-set clock for the plan's delays.
  async function withClock(run) {
    const realNow = Date.now;
    let now = 1000;
    Date.now = () => now;
    try {
      await run({ advance: (ms) => { now += ms; } });
    } finally {
      Date.now = realNow;
    }
  }

  async function quietStart() {
    const ready = await started();
    ready.page.setClass(ready.page.body, 'quiet-bar');
    await ready.page.flush();
    ready.glassBar.calls.length = 0;
    return ready;
  }

  const sendPlan = (page, detail = PLAN) => {
    for (const [type, handler] of page.documentListeners()) if (type === 'quiet-pop') handler({ type, detail });
  };
  const settlePop = (page) => {
    for (const [type, handler] of page.documentListeners()) if (type === 'quiet-pop-settle') handler({ type });
  };

  it('shows with the plan for its own buttons, in Apple\'s names', async () => {
    await withClock(async () => {
      const { page, glassBar } = await quietStart();
      sendPlan(page);
      page.setClass(page.body, 'quiet-bar', false);
      await page.flush();
      const [[name, state]] = glassBar.calls;
      assert.equal(name, 'show');
      assert.deepEqual(state.pop, {
        steps: [
          { id: 'internal-rhymes', delay: 150 },
          { id: 'rhyme-scheme', delay: 300 },
          { id: 'notebook', delay: 450 },
          { id: 'syllables', delay: 600 },
          { id: 'create', delay: 750 },
        ],
        duration: 250,
      });
    });
  });

  it('counts the delays from when the plan came', async () => {
    await withClock(async ({ advance }) => {
      const { page, glassBar } = await quietStart();
      sendPlan(page);
      advance(200);
      page.setClass(page.body, 'quiet-bar', false);
      await page.flush();
      assert.deepEqual(glassBar.calls[0][1].pop.steps.map((step) => step.delay), [0, 100, 250, 400, 550]);
    });
  });

  it('a plan whose ripple is over is dropped, and the bar just shows', async () => {
    await withClock(async ({ advance }) => {
      const { page, glassBar } = await quietStart();
      sendPlan(page);
      advance(1000);
      page.setClass(page.body, 'quiet-bar', false);
      await page.flush();
      assert.equal(glassBar.calls[0][0], 'show');
      assert.equal(glassBar.calls[0][1].pop, undefined);
    });
  });

  it('only the first show plays it', async () => {
    await withClock(async () => {
      const { page, glassBar } = await quietStart();
      sendPlan(page);
      page.setClass(page.body, 'quiet-bar', false);
      await page.flush();
      page.setClass(page.nav, 'ducked');
      await page.flush();
      page.setClass(page.nav, 'ducked', false);
      await page.flush();
      const shows = glassBar.calls.filter(([name]) => name === 'show');
      assert.equal(shows.length, 2);
      assert.equal(shows[1][1].pop, undefined);
    });
  });

  it('typing or tapping mid-pop puts Apple\'s items in at once', async () => {
    await withClock(async () => {
      const { page, glassBar } = await quietStart();
      sendPlan(page);
      page.setClass(page.body, 'quiet-bar', false);
      await page.flush();
      settlePop(page);
      await settle();
      assert.deepEqual(glassBar.calls.at(-1), ['update', { on: ALL_OFF, dark: true, amber: false, settle: true }]);
    });
  });

  it('a settle with no pop playing sends nothing', async () => {
    const { page, glassBar } = await started();
    glassBar.calls.length = 0;
    settlePop(page);
    await settle();
    assert.deepEqual(glassBar.calls, []);
  });
});

describe('starting the glass bar', () => {
  async function startedWhere(available) {
    const calls = [];
    const controller = { start: async () => { calls.push('start'); } };
    await GlassBar.startWhereAvailable({ glassBar: { available: async () => available }, controller });
    return calls;
  }

  it('starts where Apple\'s bar can show', async () => {
    assert.deepEqual(await startedWhere(true), ['start']);
  });

  it('leaves the page\'s own bar where it can\'t', async () => {
    assert.deepEqual(await startedWhere(false), []);
  });

  it('with no shell the script does nothing', () => {
    const asked = [];
    const context = {
      document: { getElementById: (id) => { asked.push(id); return null; } },
    };
    vm.runInNewContext(read('glass-bar.js'), context);
    assert.deepEqual(asked, []);
  });

  it('there is no Settings switch for it any more', () => {
    assert.doesNotMatch(read('index.html'), /glass-bar-toggle-btn|Apple glass bar/);
  });
});

describe('a turn of the phone', () => {
  // During a turn the browser's resize comes while the app still has its old
  // height, so the look finds the bar's spot empty. app.js refits the app a
  // moment later and says so; without a second look then, the bar stayed gone.
  it('looks again when the app is refitted, and brings the bar back', async () => {
    const { page, glassBar } = await started();
    await page.flush();
    assert.equal(glassBar.names().at(-1), 'show');
    page.setCover(() => page.outsider);
    page.fireWindow('resize');
    await page.flush();
    assert.equal(glassBar.names().at(-1), 'hide');
    page.setCover(() => page.editorLine);
    page.fireWindow('app-fitted');
    await page.flush();
    assert.equal(glassBar.names().at(-1), 'show');
  });
});
