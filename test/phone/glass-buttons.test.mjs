// Apple's glass buttons (glass-buttons.js): Apple draws each button marked
// data-native-glass where the page's copy is, with its words, icon and fades;
// buttons in the pinned head stay where the head rests; a copy shows only
// while its spot is uncovered and no screen is sliding; the page's own
// buttons come back for the tour and when a native call fails; taps click
// the page's button and a held press sends one event.
//
//   node --test test/phone/glass-buttons.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const GlassButtons = require('../../glass-buttons.js');

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_STYLE = {
  display: 'inline-flex', visibility: 'visible', opacity: '1', color: 'rgb(211, 218, 228)',
  fontWeight: '400', fontSize: '15px', content: 'normal', columnGap: '4px',
  paddingLeft: '20px', paddingRight: '12px', borderLeftWidth: '0px', borderRightWidth: '0px',
  transitionProperty: 'all', transitionTimingFunction: 'ease', stroke: 'none',
};
const TOKENS = { '--duration-wobble': '1.4s', '--duration-fast': '0.15s', '--duration-hold': '350ms', '--touch-slop': '10px' };

function classList(...names) {
  const set = new Set(names);
  return {
    contains: (name) => set.has(name),
    add: (name) => set.add(name),
    remove: (name) => set.delete(name),
    toggle: (name, on = !set.has(name)) => (on ? set.add(name) : set.delete(name)),
    set,
  };
}

// A small element: attributes, a box, a computed style and its children.
function el({ id = '', tag = 'div', ns = '', attrs = {}, rect = null, style = {}, before = null, children = [] } = {}) {
  const attributes = { ...attrs };
  const element = {
    nodeType: 1, id, localName: tag, namespaceURI: ns, parentElement: null, childNodes: [], isConnected: true,
    classList: classList(), clicks: 0, events: [], hidden: false, animations: [],
    style: { ...DEFAULT_STYLE, ...style }, before, rect,
    getAttribute: (name) => (name in attributes ? attributes[name] : null),
    setAttribute: (name, value) => { attributes[name] = String(value); },
    removeAttribute: (name) => { delete attributes[name]; },
    hasAttribute: (name) => name in attributes,
    click: () => { element.clicks += 1; },
    dispatchEvent: (event) => { element.events.push(event); return true; },
    getBoundingClientRect: () => element.rect || { left: 0, top: 0, width: 0, height: 0 },
    getClientRects: () => (element.rect && element.style.display !== 'none' ? [element.rect] : []),
    getAnimations: () => element.animations,
    contains: (other) => {
      for (let node = other; node; node = node.parentElement) if (node === element) return true;
      return false;
    },
    closest: (selector) => {
      const match = /^\[([\w-]+)\]$/.exec(selector);
      for (let node = element; node; node = node.parentElement) {
        if (match ? node.hasAttribute(match[1]) : selector.split(', ').some((s) => matches(node, s))) return node;
      }
      return null;
    },
  };
  for (const child of children) {
    if (typeof child === 'string') element.childNodes.push({ nodeType: 3, data: child, parentElement: element });
    else {
      child.parentElement = element;
      element.childNodes.push(child);
    }
  }
  return element;
}

function matches(node, selector) {
  if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
  const attribute = /^\[([\w-]+)\]$/.exec(selector);
  return Boolean(attribute) && node.hasAttribute(attribute[1]);
}

function all(node, out = []) {
  out.push(node);
  for (const child of node.childNodes) if (child.nodeType === 1) all(child, out);
  return out;
}

const view = {
  getComputedStyle: (element, pseudo) => {
    if (pseudo === '::before') return { display: 'inline', content: 'none', ...DEFAULT_STYLE, ...(element.before || {}) };
    if (pseudo === '::after') return { ...DEFAULT_STYLE, content: 'none' };
    return { ...element.style, getPropertyValue: (name) => TOKENS[name] || '' };
  },
};

// A phone page: the lyrics panel (the zone) with the chip in it, the head
// (pinned) inside the scroller with Share and Log in, and a popup that is
// closed until a test opens it.
function makePage() {
  const html = el({ tag: 'html' });
  html.classList = classList();
  const body = el({ tag: 'body' });
  const main = el({ attrs: {} });
  main.classList = classList('main', 'show-lyrics');
  const chipWord = el({ tag: 'span', style: { color: 'rgb(233, 180, 95)', fontWeight: '600' }, children: ['love'] });
  const chipNote = el({ tag: 'span', style: { display: 'none' }, children: ['Tap a word'] });
  const chipText = el({ tag: 'span', before: { content: '"Rhymes for"' }, children: [chipWord, chipNote] });
  const chevron = el({ tag: 'svg', ns: SVG_NS, rect: { left: 220, top: 712, width: 20, height: 20 } });
  const chip = el({
    id: 'rhymes-chip', tag: 'button', attrs: { 'data-native-glass': '', 'data-native-glass-hold': '' },
    rect: { left: 120, top: 700, width: 150, height: 44 },
    children: [chipText, el({ tag: 'span', children: [chevron] })],
  });
  const shareIcon = el({ tag: 'svg', ns: SVG_NS, rect: { left: 290, top: 26, width: 16, height: 16 } });
  const share = el({
    id: 'share-btn-phone', tag: 'button', attrs: { 'data-native-glass': '' },
    rect: { left: 276, top: 12, width: 44, height: 44 }, style: { paddingLeft: '8px', paddingRight: '8px' },
    children: [shareIcon, el({ tag: 'span', style: { display: 'none' }, children: ['Share'] })],
  });
  const logIn = el({
    id: 'sign-in-btn-phone', tag: 'button', attrs: { 'data-native-glass': 'prominent' },
    rect: { left: 300, top: 12, width: 70, height: 44 }, style: { color: 'rgb(20, 25, 34)' }, children: ['Log in'],
  });
  logIn.style.display = 'none';
  const head = el({ id: 'page-head', attrs: { 'data-native-glass-pin': '' }, rect: { left: 0, top: 0, width: 390, height: 120 }, children: [share, logIn] });
  const scroller = el({ rect: { left: 0, top: 0, width: 390, height: 844 }, children: [head] });
  scroller.classList = classList('lyrics-area');
  const panel = el({ attrs: { 'data-native-glass-zone': '' }, children: [scroller, chip] });
  panel.classList = classList('lyrics-panel');
  main.childNodes.push(panel);
  panel.parentElement = main;
  const popup = el({});
  const tour = el({ id: 'coach-tour' });
  tour.hidden = true;
  for (const child of [main, popup, tour]) {
    child.parentElement = body;
    body.childNodes.push(child);
  }
  body.parentElement = html;
  html.childNodes.push(body);

  const frames = [];
  const watchers = [];
  const sent = [];
  let cleared = 0;
  let failNext = false;
  let cover = null;
  const handlers = {};
  const document = {
    documentElement: html, body, hidden: false,
    getElementById: (id) => all(html).find((node) => node.id === id) || null,
    querySelector: (selector) => all(html).find((node) => matches(node, selector)) || null,
    querySelectorAll: (selector) => all(html).filter((node) => selector.split(', ').some((s) => matches(node, s)) && node.isConnected),
    elementFromPoint: () => cover || chip,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  const window = {
    ...view,
    document,
    isMobileView: () => true,
    requestAnimationFrame: (callback) => { frames.push(callback); return frames.length; },
    cancelAnimationFrame: () => { frames.length = 0; },
    setInterval: () => 1,
    clearInterval: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    MutationObserver: class {
      constructor(callback) { watchers.push(callback); }
      observe() {}
      disconnect() {}
    },
    XMLSerializer: class { serializeToString(node) { return `<svg width="${node.rect.width}" color="${node.style.color}">`; } },
    readMotionMs: (token) => Number.parseFloat(TOKENS[token]) * (TOKENS[token].endsWith('ms') ? 1 : 1000),
    readMotionNumber: (token) => Number.parseFloat(TOKENS[token]),
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init.detail; } },
  };
  // elementFromPoint finds Share where it rests when the head scrolls: the
  // fake answers the chip, inside the panel, unless a test covers the spot.
  const glassButtons = {
    available: async () => true,
    set: async (state) => {
      if (failNext) throw new Error('native failed');
      sent.push(state);
    },
    clear: async () => { cleared += 1; },
    onTap: (handler) => { handlers.tap = handler; },
    onHold: (handler) => { handlers.hold = handler; },
    onFlick: (handler) => { handlers.flick = handler; },
  };
  const controller = GlassButtons.createController({
    document, window, glassButtons,
    drawIcon: async (picture) => `png:${picture.width}`,
    readColor: (css) => css.match(/\d+/g).slice(0, 3).map(Number).concat(1),
  });
  return {
    html, body, main, head, scroller, chip, chipWord, share, logIn, popup, tour, sent, handlers, controller,
    cover: (node) => { cover = node; },
    failNext: () => { failNext = true; },
    cleared: () => cleared,
    // Runs the frames a look asked for, and lets icon drawings and native
    // calls finish between them.
    async settle() {
      for (let round = 0; round < 8; round += 1) {
        await new Promise((resolve) => setImmediate(resolve));
        const due = frames.splice(0);
        for (const callback of due) callback();
      }
    },
    // One look, as a watched change asks for: exactly one frame runs.
    async oneLook() {
      watchers[watchers.length - 1]([{ target: body }]);
      await new Promise((resolve) => setImmediate(resolve));
      const due = frames.splice(0);
      for (const callback of due) callback();
      await new Promise((resolve) => setImmediate(resolve));
    },
    framesWaiting: () => frames.length,
    last: () => sent[sent.length - 1],
    spec: (id) => sent[sent.length - 1].buttons.find((button) => button.id === id),
  };
}

// The fake SVG copy: cloneNode and the serializer are all iconPicture needs.
function withSvgCopies(page) {
  for (const node of all(page.html)) {
    if (node.namespaceURI !== SVG_NS) continue;
    node.cloneNode = () => ({ ...node, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [] });
    node.querySelectorAll = () => [];
    node.childElementCount = 0;
  }
  return page;
}

describe('reading the page', () => {
  it('splits computed lists at their top-level commas only', () => {
    assert.deepEqual(GlassButtons.splitList('translate 0.28s cubic-bezier(0.4, 0, 0.2, 1), scale 0.1s'),
      ['translate 0.28s cubic-bezier(0.4, 0, 0.2, 1)', 'scale 0.1s']);
  });

  it('reads a transition\'s timing as the last entry naming the property or all', () => {
    const style = { transitionProperty: 'all, translate', transitionTimingFunction: 'ease, cubic-bezier(0.4, 0, 0.2, 1)' };
    assert.equal(GlassButtons.transitionEasing(style, 'translate'), 'cubic-bezier(0.4, 0, 0.2, 1)');
    assert.equal(GlassButtons.transitionEasing(style, 'opacity'), 'ease');
    assert.equal(GlassButtons.transitionEasing({ transitionProperty: 'scale', transitionTimingFunction: 'ease' }, 'translate'), '');
  });

  it('multiplies the opacity of the button and every box around it', () => {
    const inner = el({ style: { opacity: '0.5' } });
    el({ style: { opacity: '0.5' }, children: [inner] });
    assert.equal(GlassButtons.effectiveOpacity(inner, view), 0.25);
  });

  it('reads the chip as its words in order, the word in amber, and a trailing icon', () => {
    const page = makePage();
    const content = GlassButtons.readContent(page.chip, view);
    assert.deepEqual(content.parts.map((part) => part.text), ['Rhymes for', 'love']);
    assert.equal(content.parts[1].color, 'rgb(233, 180, 95)');
    assert.equal(content.parts[1].weight, 600);
    assert.equal(content.iconTrails, true);
  });

  it('leaves out generated words whose box is hidden, as the empty chip hides "Rhymes for"', () => {
    const page = makePage();
    page.chip.childNodes[0].before = { content: '"Rhymes for"', display: 'none' };
    assert.deepEqual(GlassButtons.readContent(page.chip, view).parts.map((part) => part.text), ['love']);
  });

  it('reads Share as an icon alone, its hidden word left out', () => {
    const content = GlassButtons.readContent(makePage().share, view);
    assert.deepEqual(content.parts, []);
    assert.equal(content.iconTrails, false);
    assert.ok(content.icon);
  });

  it('pins a button in the head where the head rests, however far it has scrolled', () => {
    const page = makePage();
    assert.equal(GlassButtons.pinShift(page.share), 0);
    page.head.rect = { ...page.head.rect, top: -300 };
    assert.equal(GlassButtons.pinShift(page.share), 300);
    page.head.rect = { ...page.head.rect, top: 40 };
    assert.equal(GlassButtons.pinShift(page.share), -40, 'pulled down at the top, it stays at rest');
    assert.equal(GlassButtons.pinShift(page.chip), 0, 'the chip is not pinned');
  });

  it('takes the visible part of the page moving (the keyboard) out of the frame', () => {
    const frame = GlassButtons.readFrame({ left: 10, top: 500, width: 44, height: 44 }, 0, { visualViewport: { offsetLeft: 0, offsetTop: 120 } });
    assert.deepEqual(frame, { x: 10, y: 380, width: 44, height: 44 });
  });
});

describe('drawing the buttons', () => {
  it('marks the page and sends each shown button with its frame, words and icon', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    assert.ok(page.html.classList.contains(GlassButtons.NATIVE_CLASS));
    const chip = page.spec('rhymes-chip');
    assert.deepEqual([chip.x, chip.y, chip.width, chip.height], [120, 700, 150, 44]);
    assert.equal(chip.alpha, 1);
    assert.deepEqual(chip.parts.map((part) => part.text), ['Rhymes for', 'love']);
    assert.deepEqual(chip.parts[1].color, [233, 180, 95, 1]);
    assert.equal(chip.image.trails, true);
    assert.deepEqual(chip.hold, { seconds: 0.35, slop: 10 });
    assert.equal(page.spec('share-btn-phone').prominent, false);
    assert.equal(page.spec('sign-in-btn-phone'), undefined, 'Log in is hidden, so it is not sent');
    const images = Object.assign({}, ...page.sent.map((state) => state.images));
    assert.equal(images[chip.image.key].data, 'png:20');
  });

  it('hides the page copy of each button once Apple has drawn it', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    assert.ok(page.chip.hasAttribute(GlassButtons.DRAWN_MARK));
    assert.ok(page.share.hasAttribute(GlassButtons.DRAWN_MARK));
  });

  it('sends Log in as amber glass when it shows', async () => {
    const page = withSvgCopies(makePage());
    page.logIn.style.display = 'inline-flex';
    await page.controller.start();
    await page.settle();
    const logIn = page.spec('sign-in-btn-phone');
    assert.equal(logIn.prominent, true);
    assert.deepEqual(logIn.parts.map((part) => part.text), ['Log in']);
    assert.equal(logIn.image, null);
  });

  it('keeps Share at the top while the head scrolls away', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.head.rect = { ...page.head.rect, top: -400 };
    page.share.rect = { ...page.share.rect, top: -388 };
    await page.oneLook();
    const share = page.spec('share-btn-phone');
    assert.equal(share.y, 12);
    assert.equal(share.alpha, 1);
  });

  it('fades a copy out, where it stood, while something covers its spot', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.cover(page.popup);
    await page.oneLook();
    assert.equal(page.spec('rhymes-chip').alpha, 0);
    assert.equal(page.spec('rhymes-chip').x, 120);
    assert.equal(page.spec('rhymes-chip').fade, 0.15);
  });

  it('fades every copy out while a screen slides, as on a tab swipe', async () => {
    const page = withSvgCopies(makePage());
    page.body.classList.add('is-tab-swiping');
    await page.controller.start();
    await page.settle();
    assert.ok(page.last().buttons.every((button) => button.alpha === 0));
  });

  it('fades every copy out while a view transition slides a screen, and back after', async () => {
    const page = withSvgCopies(makePage());
    let sliding = false;
    page.html.matches = (selector) => selector === ':active-view-transition' && sliding;
    await page.controller.start();
    await page.settle();
    sliding = true;
    await page.oneLook();
    assert.equal(page.spec('rhymes-chip').alpha, 0);
    sliding = false;
    await page.settle();
    assert.equal(page.spec('rhymes-chip').alpha, 1, 'the looks went on until the slide ended');
  });

  it('stops looking once the sidebar rests open', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.body.classList.add('sidebar-open');
    await page.oneLook();
    await page.settle();
    assert.equal(page.spec('rhymes-chip').alpha, 0);
    assert.equal(page.framesWaiting(), 0, 'no look is waiting on the next frame');
  });

  it('reads no view transition where WebKit doesn\'t know the selector', async () => {
    const page = withSvgCopies(makePage());
    page.html.matches = () => { throw new SyntaxError('unknown selector'); };
    await page.controller.start();
    await page.settle();
    assert.equal(page.spec('rhymes-chip').alpha, 1);
  });

  it('draws only the tour card\'s buttons while the tour is open, the rest as the page\'s own', async () => {
    const page = withSvgCopies(makePage());
    const next = el({ id: 'coach-next', tag: 'button', attrs: { 'data-native-glass': '' }, rect: { left: 280, top: 400, width: 90, height: 44 }, children: ['Next'] });
    next.parentElement = page.tour;
    page.tour.childNodes.push(next);
    page.tour.hidden = false;
    page.cover(next);
    await page.controller.start();
    await page.settle();
    assert.ok(page.html.classList.contains(GlassButtons.NATIVE_CLASS));
    assert.equal(page.spec('coach-next').alpha, 1);
    assert.deepEqual(page.spec('coach-next').parts.map((part) => part.text), ['Next']);
    assert.equal(page.spec('rhymes-chip'), undefined, 'the chip is the page\'s own, under the dim');
    assert.equal(page.chip.hasAttribute(GlassButtons.DRAWN_MARK), false);

    page.tour.hidden = true;
    page.cover(null);
    await page.oneLook();
    await page.settle();
    assert.equal(page.spec('rhymes-chip').alpha, 1, 'Apple\'s chip comes back once the tour ends');
  });

  // The sidebar with the account's button at its foot: a round letter or
  // photo, then the name, at the start of the row.
  function addSidebar(page) {
    const initial = el({
      id: 'account-initial', tag: 'span', attrs: { 'data-native-glass-avatar': '' },
      rect: { left: 20, top: 760, width: 44, height: 44 },
      style: { backgroundColor: 'rgb(40, 44, 52)', borderTopColor: 'rgb(60, 66, 78)' },
      children: ['R'],
    });
    const account = el({
      id: 'account-settings-btn', tag: 'button', attrs: { 'data-native-glass': '' },
      rect: { left: 16, top: 756, width: 260, height: 52 },
      style: { justifyContent: 'flex-start', paddingLeft: '0px', paddingRight: '4px' },
      children: [initial, el({ tag: 'span', children: ['Rita Owens'] })],
    });
    const sidebar = el({ id: 'sidebar', children: [account] });
    sidebar.parentElement = page.body;
    page.body.childNodes.push(sidebar);
    return { sidebar, account, initial };
  }

  it('draws the open sidebar\'s own buttons once it stops sliding, and fades the rest', async () => {
    const page = withSvgCopies(makePage());
    const { sidebar, account } = addSidebar(page);
    page.cover(account);
    await page.controller.start();
    await page.settle();
    page.body.classList.add('sidebar-open');
    sidebar.animations = [{ playState: 'running' }];
    await page.oneLook();
    assert.equal(page.spec('account-settings-btn').alpha, 0, 'waits while the sidebar slides in');
    assert.equal(page.spec('rhymes-chip').alpha, 0);
    assert.ok(page.framesWaiting() > 0, 'the looks go on through the slide');
    sidebar.animations = [];
    await page.settle();
    assert.equal(page.spec('account-settings-btn').alpha, 1);
    assert.equal(page.spec('rhymes-chip').alpha, 0, 'the chip stays faded under the sidebar');
    assert.equal(page.framesWaiting(), 0, 'no look is waiting once it rests');
  });

  it('sends the account\'s circle and lines its row up at the start', async () => {
    const page = withSvgCopies(makePage());
    const { account } = addSidebar(page);
    page.cover(account);
    page.body.classList.add('sidebar-open');
    await page.controller.start();
    await page.settle();
    const spec = page.spec('account-settings-btn');
    assert.deepEqual(spec.parts.map((part) => part.text), ['Rita Owens'], 'the letter is the circle\'s, not the words\'');
    assert.equal(spec.align, 'leading');
    assert.equal(spec.avatar.letter, 'R');
    assert.equal(spec.avatar.url, '');
    assert.equal(spec.avatar.size, 44);
    assert.deepEqual(spec.avatar.fill, [40, 44, 52, 1]);
    assert.equal(page.spec('rhymes-chip').align, undefined, 'a centred button sends no alignment');
  });

  it('sends the photo\'s address when the circle shows a photo', async () => {
    const page = withSvgCopies(makePage());
    const { account, initial } = addSidebar(page);
    const photo = el({ tag: 'img' });
    photo.src = 'https://photos.example/rita.jpg';
    photo.parentElement = initial;
    initial.childNodes.push(photo);
    page.cover(account);
    page.body.classList.add('sidebar-open');
    await page.controller.start();
    await page.settle();
    assert.equal(page.spec('account-settings-btn').avatar.url, 'https://photos.example/rita.jpg');
  });

  it('draws only the account page\'s X while the page is open over the sidebar', async () => {
    const page = withSvgCopies(makePage());
    const { account } = addSidebar(page);
    const close = el({ id: 'account-page-close', tag: 'button', attrs: { 'data-native-glass': '' }, rect: { left: 330, top: 60, width: 44, height: 44 }, children: ['Close'] });
    const accountPage = el({ id: 'account-menu', children: [close] });
    accountPage.hidden = true;
    accountPage.parentElement = page.body;
    page.body.childNodes.push(accountPage);
    page.body.classList.add('sidebar-open');
    page.cover(account);
    await page.controller.start();
    await page.settle();
    assert.equal(page.spec('account-settings-btn').alpha, 1);

    accountPage.hidden = false;
    page.cover(close);
    await page.oneLook();
    await page.settle();
    assert.equal(page.spec('account-page-close').alpha, 1);
    assert.equal(page.spec('account-settings-btn'), undefined, 'the pill under the page is the page\'s own');
    assert.equal(page.spec('rhymes-chip'), undefined);
  });

  it('keeps the account page\'s X hidden while the page slides up, sidebar shut', async () => {
    const page = withSvgCopies(makePage());
    const close = el({ id: 'account-page-close', tag: 'button', attrs: { 'data-native-glass': '' }, rect: { left: 330, top: 60, width: 44, height: 44 }, children: ['Close'] });
    const accountPage = el({ id: 'account-menu', children: [close] });
    accountPage.parentElement = page.body;
    page.body.childNodes.push(accountPage);
    accountPage.animations = [{ playState: 'running' }];
    page.cover(close);
    await page.controller.start();
    await page.oneLook();
    assert.equal(page.spec('account-page-close').alpha, 0, 'waits for the slide');
    accountPage.animations = [];
    await page.settle();
    assert.equal(page.spec('account-page-close').alpha, 1);
  });

  it('keeps a button that stops showing, faded out, so a hold under the finger goes on', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.chip.style.display = 'none';
    await page.oneLook();
    const chip = page.spec('rhymes-chip');
    assert.equal(chip.alpha, 0);
    assert.equal(chip.x, 120);
  });
});

describe('icons Apple has let go', () => {
  it('sends an icon again once a look used another, as a theme switch and back does', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    const chevron = page.chip.childNodes[1].childNodes[0];
    const darkKey = page.spec('rhymes-chip').image.key;
    chevron.style.color = 'rgb(40, 40, 40)';
    await page.settle();
    await page.oneLook();
    await page.settle();
    assert.notEqual(page.spec('rhymes-chip').image.key, darkKey);
    chevron.style.color = DEFAULT_STYLE.color;
    await page.oneLook();
    await page.settle();
    assert.equal(page.spec('rhymes-chip').image.key, darkKey);
    assert.ok(page.last().images[darkKey], 'the dark icon comes again with the button that uses it');
  });
});

describe('a look that finds a move', () => {
  it('finishes the page copy\'s own move and sends Apple the rest of it', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.chip.style.transitionProperty = 'translate, scale';
    page.chip.style.transitionTimingFunction = 'cubic-bezier(0.4, 0, 0.2, 1), ease';
    page.chip.animations = [{
      transitionProperty: 'translate', playState: 'running',
      effect: { getComputedTiming: () => ({ endTime: 280, localTime: 0 }) },
      finish: () => {
        page.chip.rect = { ...page.chip.rect, top: 760 };
        page.chip.animations = [];
      },
    }];
    await page.oneLook();
    const chip = page.spec('rhymes-chip');
    assert.equal(chip.y, 760);
    assert.deepEqual(chip.move, { duration: 0.28, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
    assert.equal(chip.alpha, 1);
  });

  it('fades a copy out while it keeps moving, and back once it holds still', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    for (const left of [130, 140]) {
      page.chip.rect = { ...page.chip.rect, left };
      await page.oneLook();
    }
    assert.equal(page.spec('rhymes-chip').alpha, 0);
    await page.oneLook();
    await page.oneLook();
    assert.equal(page.spec('rhymes-chip').alpha, 1);
    assert.equal(page.spec('rhymes-chip').x, 140);
  });
});

describe('taps and holds from Apple', () => {
  it('clicks the page\'s own button for a tap', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.handlers.tap('share-btn-phone');
    assert.equal(page.share.clicks, 1);
    page.handlers.tap('not-a-button');
  });

  it('sends a held press to the button as one event', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.handlers.hold('rhymes-chip', 'start');
    page.handlers.hold('rhymes-chip', 'end');
    assert.deepEqual(page.chip.events.map((event) => [event.type, event.detail.phase]),
      [[GlassButtons.HOLD_EVENT, 'start'], [GlassButtons.HOLD_EVENT, 'end']]);
  });

  it('tells Apple how far a flick down has to go, and passes one on', async () => {
    const page = withSvgCopies(makePage());
    page.chip.setAttribute('data-native-glass-flick', '');
    await page.controller.start();
    await page.settle();
    assert.deepEqual(page.spec('rhymes-chip').flick, { travel: 40, drop: 24 });
    assert.equal(page.spec('share-btn-phone').flick, undefined);
    page.handlers.flick('rhymes-chip');
    page.handlers.flick('not-a-button');
    assert.deepEqual(page.chip.events.map((event) => event.type), ['native-glass-flick']);
  });

  it('still ends a hold on the chip when the tour opens under the finger', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.handlers.hold('rhymes-chip', 'start');
    page.tour.hidden = false;
    await page.oneLook();
    await page.settle();
    assert.equal(page.spec('rhymes-chip'), undefined, 'Apple no longer draws the chip');
    page.handlers.hold('rhymes-chip', 'end');
    assert.deepEqual(page.chip.events.map((event) => event.detail.phase), ['start', 'end']);
  });

  it('starts no hold on a button Apple no longer draws', async () => {
    const page = withSvgCopies(makePage());
    await page.controller.start();
    await page.settle();
    page.tour.hidden = false;
    await page.oneLook();
    await page.settle();
    page.handlers.hold('rhymes-chip', 'start');
    assert.deepEqual(page.chip.events, []);
  });

  it('gives the page its buttons back, and asks Apple to clear, when a native call fails', async () => {
    const page = withSvgCopies(makePage());
    page.failNext();
    await page.controller.start();
    await page.settle();
    assert.equal(page.html.classList.contains(GlassButtons.NATIVE_CLASS), false);
    assert.equal(page.chip.hasAttribute(GlassButtons.DRAWN_MARK), false);
    assert.equal(page.cleared(), 1);
    page.handlers.tap('share-btn-phone');
    assert.equal(page.share.clicks, 0, 'a stopped controller clicks nothing');
  });

  it('starts only where Apple\'s glass is', async () => {
    let started = 0;
    const controller = { start: async () => { started += 1; } };
    await GlassButtons.startWhereAvailable({ glassButtons: { available: async () => false }, controller });
    await GlassButtons.startWhereAvailable({ glassButtons: { available: async () => true }, controller });
    assert.equal(started, 1);
  });
});

// The rhymes sort: a button naming the page's menu, whose choices are
// hidden menu rows, Closest chosen.
function addSort(page) {
  const option = (order, words, checked) => el({
    tag: 'button', attrs: { role: 'menuitemradio', 'data-order': order, 'aria-checked': String(checked) }, children: [words],
  });
  const closest = option('closest', 'Closest', true);
  const random = option('random', 'Random', false);
  const menu = el({ id: 'rhyme-sort-menu', attrs: { role: 'menu' }, style: { display: 'none' }, children: [closest, random, el({ tag: 'hr' })] });
  const sort = el({
    id: 'rhyme-sort-btn', tag: 'button', attrs: { 'data-native-glass': '', 'data-native-glass-menu': 'rhyme-sort-menu' },
    rect: { left: 300, top: 60, width: 80, height: 44 }, children: ['Closest'],
  });
  const panel = page.chip.parentElement;
  for (const node of [sort, menu]) {
    node.parentElement = panel;
    panel.childNodes.push(node);
  }
  return { sort, closest, random };
}

describe('a button with a menu', () => {
  it('sends the menu\'s choices in order, the chosen one checked', async () => {
    const page = withSvgCopies(makePage());
    addSort(page);
    await page.controller.start();
    await page.settle();
    const menu = page.spec('rhyme-sort-btn').menu;
    assert.deepEqual(menu.map(({ title, checked }) => ({ title, checked })),
      [{ title: 'Closest', checked: true }, { title: 'Random', checked: false }]);
    assert.equal(page.spec('rhymes-chip').menu, undefined, 'a button with no menu sends none');
  });

  it('clicks the page\'s own choice for a pick, never the button', async () => {
    const page = withSvgCopies(makePage());
    const { sort, random } = addSort(page);
    await page.controller.start();
    await page.settle();
    const pick = page.spec('rhyme-sort-btn').menu.find((item) => item.title === 'Random');
    page.handlers.tap(pick.id);
    assert.equal(random.clicks, 1);
    assert.equal(sort.clicks, 0);
  });

  it('sends the menu again when the chosen choice changes', async () => {
    const page = withSvgCopies(makePage());
    const { closest, random } = addSort(page);
    await page.controller.start();
    await page.settle();
    closest.setAttribute('aria-checked', 'false');
    random.setAttribute('aria-checked', 'true');
    random.childNodes[0].data = 'Reshuffle';
    await page.oneLook();
    const menu = page.spec('rhyme-sort-btn').menu;
    assert.deepEqual(menu.map((item) => item.checked), [false, true]);
    assert.equal(menu[1].title, 'Reshuffle');
  });

  it('ignores a pick once the buttons have stopped', async () => {
    const page = withSvgCopies(makePage());
    const { random } = addSort(page);
    await page.controller.start();
    await page.settle();
    const pick = page.spec('rhyme-sort-btn').menu[1];
    await page.controller.stop();
    page.handlers.tap(pick.id);
    assert.equal(random.clicks, 0);
  });
});

describe('the page and the app agree', () => {
  const html = read('index.html');
  const css = read('styles.css');
  const swift = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Plugin.swift');
  const buttons = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Buttons.swift');

  it('marks the floating buttons, the pinned head and the panel they belong to', () => {
    assert.match(html, /id="rhymes-chip"[^>]*data-native-glass data-native-glass-hold/);
    assert.match(html, /id="invite-btn-panel"[^>]*data-native-glass/);
    assert.match(html, /id="share-btn-phone"[^>]*data-native-glass/);
    assert.match(html, /id="sign-in-btn-phone"[^>]*data-native-glass="prominent"/);
    assert.match(html, /id="page-head" data-native-glass-pin/);
    assert.match(html, /class="lyrics-panel" data-native-glass-zone/);
    assert.match(html, /id="rhymes-panel" data-native-glass-zone/);
    assert.match(html, /id="rhymes-close-btn"[^>]*data-native-glass /);
    assert.match(html, /id="rhyme-sort-btn"\s+data-native-glass data-native-glass-menu="rhyme-sort-menu"/);
    assert.match(html, /id="rhyme-sort-menu" role="menu"/);
    assert.match(html, /id="coach-skip"[^>]*data-native-glass>/);
    assert.match(html, /id="coach-back"[^>]*data-native-glass>/);
    assert.match(html, /id="coach-next"[^>]*data-native-glass>/);
    assert.match(css, /html\.glass-buttons-native \.coach-next\[data-native-glass-drawn\] \{\n\s*color: var\(--ink\);/);
    assert.match(html, /<script src="glass-buttons\.js"><\/script>/);
    assert.match(read('extensions.js'), /setAttribute\('data-native-glass', ''\)/);
  });

  // The owner wants the account row plain, as it was: one ring holding the
  // photo, the name and the button beside it, no Apple glass. Only the
  // page's X is Apple's.
  it('leaves the account row plain and marks the account page\'s X', () => {
    assert.doesNotMatch(html, /id="account-settings-btn"[^>]*data-native-glass/);
    assert.doesNotMatch(html, /id="account-initial"[^>]*data-native-glass-avatar/);
    assert.match(html, /id="account-page-close"[^>]*data-native-glass /);
    assert.match(buttons, /enum AvatarPictures/);
    assert.match(buttons, /contentHorizontalAlignment = spec\.leads \? \.leading : \.center/);
  });

  it('makes the phone account menu a whole page in the body, every group on it', () => {
    const auth = read('auth.js');
    assert.match(auth, /^document\.body\.appendChild\(accountMenu\);/m);
    assert.match(css, /#account-menu \{\n\s*position: fixed;\n\s*inset: 0;/);
    assert.match(css, /#account-menu\[hidden\] \{\n\s*opacity: 1;\n\s*transform: translateY\(100%\);/);
    assert.match(read('settings-window.js'), /if \(isPhone\) moveRowsBack\(\);/);
  });

  it('hides a drawn page copy with filter, so its own fades stay readable', () => {
    assert.match(css, /html\.glass-buttons-native \[data-native-glass-drawn\] \{\n\s*filter: opacity\(0\) !important;/);
  });

  it('lets the sort rest in its own box once Apple draws it as a pill', () => {
    assert.match(css, /html\.glass-buttons-native \.rhyme-sort-btn \{\n\s*margin-top: 0;\n\s*margin-right: 0;/);
  });

  it('turns Apple\'s held chip into the page\'s peek', () => {
    assert.match(read('rhymes-close.js'), /chip\.addEventListener\('native-glass-hold', onNativeHold\)/);
  });

  it('has the plugin take the buttons, and clear them when the page reloads', () => {
    assert.match(swift, /CAPPluginMethod\(name: "setButtons"/);
    assert.match(swift, /CAPPluginMethod\(name: "clearButtons"/);
    assert.match(swift, /self\?\.clearButtonLayer\(\)/);
    assert.match(swift, /"glassButtonTap"/);
    assert.match(swift, /"glassButtonHold"/);
    assert.match(swift, /"glassButtonFlick"/);
    assert.match(html, /id="rhymes-chip"[^>]*data-native-glass-flick/);
    assert.match(buttons, /UIPanGestureRecognizer/);
  });

  it('draws Apple\'s glass, keeps copies out of VoiceOver and only ever fades them', () => {
    assert.match(buttons, /\.prominentGlass\(\) : \.glass\(\)/);
    assert.match(buttons, /accessibilityElementsHidden = true/);
    assert.doesNotMatch(buttons, /isHidden = true/);
    assert.match(buttons, /UILongPressGestureRecognizer/);
  });

  it('opens Apple\'s own menu for a button with one, and sends the pick back as a tap', () => {
    assert.match(buttons, /showsMenuAsPrimaryAction = true/);
    assert.match(buttons, /state: item\.checked \? \.on : \.off/);
    assert.match(buttons, /button\.onPick = \{ \[weak self\] choice in self\?\.onTap\?\(choice\) \}/);
  });
});

describe('a group of buttons (the corner pill)', () => {
  // Share moved out of the head into a group in the panel's corner.
  function pageWithGroup() {
    const page = withSvgCopies(makePage());
    page.head.childNodes = page.head.childNodes.filter((node) => node !== page.share);
    const group = el({ id: 'corner-pill', attrs: { 'data-native-glass-group': '' }, rect: { left: 270, top: 12, width: 100, height: 44 } });
    page.share.parentElement = group;
    group.childNodes.push(page.share);
    const panel = page.chip.parentElement;
    group.parentElement = panel;
    panel.childNodes.unshift(group);
    return { page, group };
  }

  it('sends the group as one glass shape, before its buttons, with no words, icon or taps of its own', async () => {
    const { page } = pageWithGroup();
    await page.controller.start();
    await page.settle();
    const ids = page.last().buttons.map((button) => button.id);
    assert.ok(ids.indexOf('corner-pill') < ids.indexOf('share-btn-phone'), 'the glass comes first, so it lies under');
    const plate = page.spec('corner-pill');
    assert.equal(plate.plate, true);
    assert.deepEqual([plate.x, plate.y, plate.width, plate.height], [270, 12, 100, 44]);
    assert.deepEqual(plate.parts, []);
    assert.equal(plate.image, null);
    assert.equal(plate.plain, undefined);
  });

  it('sends the buttons on it plain, and every other button as glass', async () => {
    const { page } = pageWithGroup();
    await page.controller.start();
    await page.settle();
    assert.equal(page.spec('share-btn-phone').plain, true);
    assert.ok(page.spec('share-btn-phone').image, 'its icon still goes');
    assert.equal(page.spec('rhymes-chip').plain, undefined);
    assert.equal(page.spec('rhymes-chip').plate, undefined);
  });
});

describe('words that change on a marked button', () => {
  const buttons = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Buttons.swift');

  it('sends the fade\'s length for a marked button, and nothing for the rest', async () => {
    const page = withSvgCopies(makePage());
    page.share.setAttribute('data-native-glass-word-fade', '');
    await page.controller.start();
    await page.settle();
    assert.equal(page.spec('share-btn-phone').wordFade, 0.15);
    assert.equal(page.spec('rhymes-chip').wordFade, undefined);
  });

  it('is marked on the failed save button', () => {
    assert.match(read('index.html'), /id="save-pill-btn"[^>]*data-native-glass-word-fade/);
  });

  it('fades Apple\'s words, and swaps them at once with Reduce Motion on', () => {
    assert.match(buttons, /func fadeWords\([^)]*\) \{\n\s*guard [^{]*!UIAccessibility\.isReduceMotionEnabled/);
    assert.match(buttons, /fade\.type = \.fade/);
  });
});

describe('the gift shake on a press', () => {
  const html = read('index.html');
  const css = read('styles.css');
  const buttons = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Buttons.swift');

  it('sends the shake\'s length for a marked button, and nothing for the rest', async () => {
    const page = withSvgCopies(makePage());
    page.share.setAttribute('data-native-glass-shake', '');
    await page.controller.start();
    await page.settle();
    assert.equal(page.spec('share-btn-phone').shake, 1.4);
    assert.equal(page.spec('rhymes-chip').shake, undefined);
  });

  it('is marked on Invite', () => {
    assert.match(html, /id="invite-btn-panel"[^>]*data-native-glass-shake/);
  });

  it('starts as the finger lands, and stays still with Reduce Motion on', () => {
    assert.match(buttons, /if isHighlighted \{ shakeIcon\(\) \}/);
    assert.match(buttons, /func shakeIcon\(\) \{\n\s*guard [^{]*!UIAccessibility\.isReduceMotionEnabled/);
  });

  it('swings the same in the app as on the page', () => {
    const frames = /@keyframes gift-shake \{([\s\S]*?)\n\}/.exec(css)[1];
    const page = [...frames.matchAll(/([\d.]+)% \{ transform: rotate\((-?\d+)deg\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    const table = /let GIFT_SHAKE[^=]*= \[([\s\S]*?)\n\]/.exec(buttons)[1];
    const app = [...table.matchAll(/\(([\d.]+), (-?\d+)\)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    assert.equal(page.length, 8);
    assert.deepEqual(app, [[0, 0], ...page, [100, 0]]);
  });
});

describe('the corner pill in the page', () => {
  const html = read('index.html');
  const css = read('styles.css');

  it('holds Share, the page buttons and Invite, marked as one group', () => {
    const pill = /<div class="corner-pill" id="corner-pill" data-native-glass-group>([\s\S]*?)<\/div>/.exec(html);
    assert.ok(pill, 'the corner pill is in the page');
    const order = ['share-btn-phone', 'page-actions-phone', 'invite-btn-panel'].map((id) => pill[1].indexOf(`id="${id}"`));
    assert.ok(order.every((at) => at >= 0), 'all three are in it');
    assert.deepEqual([...order].sort((a, b) => a - b), order, 'in that order');
    assert.match(pill[1], /id="invite-btn-panel"[^>]*aria-label="Invite a friend"/, 'Invite keeps a name without its word');
  });

  it('lets Apple draw the group glass without hiding its buttons', () => {
    assert.match(css, /html\.glass-buttons-native \[data-native-glass-group\]\[data-native-glass-drawn\] \{\s*filter: none !important;/);
  });
});
