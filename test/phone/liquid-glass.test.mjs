// The phone's liquid glass buttons: the solid look that Reduce Transparency
// and Increase Contrast fall back to still reads, iOS's setting reaches the
// page, and the app ships the plugin that reports it. How the clear glass
// reads over real words depends on what is behind it, so that is measured in
// a browser, not here.
//
//   node --test test/phone/liquid-glass.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const shell = require('../../native-shell.js');

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tokens = read('tokens.css');
const styles = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const darkBlock = tokens.slice(tokens.indexOf(':root {'), tokens.indexOf(':root[data-theme="light"]'));
const lightStart = tokens.indexOf(':root[data-theme="light"]');
const lightBlock = tokens.slice(lightStart, tokens.indexOf('\n}', lightStart));

// A token's value in one theme block, following var() to other tokens there
// and then in the dark block, as the cascade does on :root.
function token(block, name) {
  const match = block.match(new RegExp('--' + name + ':\\s*([^;]+);'))
    || darkBlock.match(new RegExp('--' + name + ':\\s*([^;]+);'));
  assert.ok(match, 'missing --' + name);
  const value = match[1].trim();
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  return ref ? token(block, ref[1]) : value;
}

// [r, g, b, alpha], each 0..1.
function parseColor(value) {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255).concat(1);
  const rgb = value.match(/^rgb\((\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+))?\)$/);
  if (rgb) return [1, 2, 3].map((i) => Number(rgb[i]) / 255).concat(rgb[4] === undefined ? 1 : Number(rgb[4]));
  const ok = value.match(/^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/);
  assert.ok(ok, 'cannot read colour ' + value);
  return oklchToRgb(Number(ok[1]) / 100, Number(ok[2]), Number(ok[3]), ok[4] === undefined ? 1 : Number(ok[4]));
}

function oklchToRgb(L, C, h, alpha) {
  const a = C * Math.cos(h * Math.PI / 180);
  const b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
  const encode = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  return linear.map((c) => Math.min(1, Math.max(0, encode(Math.max(0, c))))).concat(alpha);
}

function over(top, bottom) {
  const alpha = top[3];
  return [0, 1, 2].map((i) => top[i] * alpha + bottom[i] * (1 - alpha)).concat(1);
}

function luminance([r, g, b]) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const WORDS = 4.5;
const ICONS = 3;

describe('solid glass (Reduce Transparency, Increase Contrast)', () => {
  for (const [theme, block] of [['dark', darkBlock], ['light', lightBlock]]) {
    const solid = parseColor(token(block, 'glass-solid'));
    const onPill = over(parseColor(token(block, 'glass-on')), solid);

    it(`the chip's words read on it (${theme})`, () => {
      const ratio = contrast(parseColor(token(block, 'glass-quiet-ink')), solid);
      assert.ok(ratio >= WORDS, `${ratio.toFixed(2)}:1`);
    });

    // By day the chip keeps the brand amber over contrast (1.8:1), by choice.
    it(`the picked word in the chip is the brand amber (${theme})`, () => {
      assert.equal(token(block, 'chip-word'), '#e9b45f');
    });

    if (theme === 'dark') {
      it(`the picked word in the chip reads on it (${theme})`, () => {
        const ratio = contrast(parseColor(token(block, 'chip-word')), solid);
        assert.ok(ratio >= WORDS, `${ratio.toFixed(2)}:1`);
      });
    }

    it(`an off switch's icon reads on it (${theme})`, () => {
      const ratio = contrast(parseColor(token(block, 'glass-off-ink')), solid);
      assert.ok(ratio >= ICONS, `${ratio.toFixed(2)}:1`);
    });

    it(`Restore's dark words read on amber glass over the page (${theme})`, () => {
      const glass = over(parseColor(token(block, 'glass-prominent')), parseColor(token(block, 'desk')));
      const ratio = contrast(parseColor(token(block, 'on-accent')), glass);
      assert.ok(ratio >= WORDS, `${ratio.toFixed(2)}:1`);
    });

    it(`an on switch's icon reads on its lighter pill (${theme})`, () => {
      const ratio = contrast(parseColor(token(block, 'glass-on-ink')), onPill);
      assert.ok(ratio >= ICONS, `${ratio.toFixed(2)}:1`);
    });

    // A press lays its light over the glass, and over an on switch's pill.
    it(`a pressed icon still reads under the press light (${theme})`, () => {
      const light = parseColor(token(block, 'glass-press-light'));
      for (const ink of ['glass-off-ink', 'glass-quiet-ink', 'ink']) {
        const ratio = contrast(parseColor(token(block, ink)), over(light, solid));
        assert.ok(ratio >= ICONS, `${ink}: ${ratio.toFixed(2)}:1`);
      }
      const ratio = contrast(parseColor(token(block, 'glass-on-ink')), over(light, onPill));
      assert.ok(ratio >= ICONS, `an on switch: ${ratio.toFixed(2)}:1`);
    });
  }

  it('the setting, Increase Contrast and the app\'s mark all drop the blur and the see-through tint', () => {
    const media = tokens.match(/@media \(prefers-reduced-transparency: reduce\), \(prefers-contrast: more\) \{([\s\S]*?)\n\}/);
    assert.ok(media, 'missing the media query block');
    const marked = tokens.slice(tokens.indexOf(':root.reduce-transparency'));
    for (const body of [media[1], marked]) {
      assert.match(body, /--glass-tint: var\(--glass-solid\);/);
      assert.match(body, /--glass-tint-text: var\(--glass-solid\);/);
      assert.match(body, /--glass-blur: none;/);
      assert.match(body, /--glass-blur-text: none;/);
      assert.match(body, /--glass-sheen: none;/);
      assert.match(body, /--glass-prominent: var\(--accent\);/);
      assert.match(body, /--glass-panel-solid: 100%;/);
      assert.match(body, /--glass-panel-blur: none;/);
    }
    // After the light theme, so its glass doesn't win on a light page.
    assert.ok(tokens.indexOf(':root.reduce-transparency') > lightStart);
  });

  // A blur written out by hand would stay on when the setting asks for none.
  it('every blur in the app comes from a glass token', () => {
    const blurs = [...styles.matchAll(/backdrop-filter:\s*([^;]+);/g)].map(([, value]) => value);
    assert.ok(blurs.length > 0);
    for (const blur of blurs) assert.match(blur, /^(var\(--glass-[a-z-]*blur[a-z-]*\)|none( !important)?)$/);
  });
});

describe('glass buttons', () => {
  it('every glass button blurs through the tokens, so the solid fallback reaches it', () => {
    const glass = [...styles.matchAll(/(-webkit-)?backdrop-filter:\s*(var\(--glass-blur[^;]*);/g)];
    const plain = glass.filter((m) => !m[1]).map((m) => m[2]);
    const prefixed = glass.filter((m) => m[1]).map((m) => m[2]);
    // The bar's two pills, the chip, Invite, Share and History, the rhymes X,
    // the start screen's two pills.
    assert.ok(plain.length >= 6, String(plain.length));
    assert.deepEqual(prefixed, plain, 'Safari needs the -webkit- copy of each');
  });

  // Amber words on an amber wash were 1.6:1 on a light page; the dark words
  // on amber glass are what the Restore check above measures.
  it('the start screen\'s Create is amber glass with dark words, as Restore is', () => {
    const rule = styles.match(/#hub-create-btn \{([^}]*)\}/);
    assert.ok(rule, 'missing the #hub-create-btn rule');
    assert.match(rule[1], /background: var\(--glass-sheen\), var\(--glass-prominent\);/);
    assert.match(rule[1], /color: var\(--on-accent\);/);
  });

  it('the start screen\'s Notebook is word glass, with the chip\'s words', () => {
    const rule = styles.match(/#hub-notebook-btn \{([^}]*)\}/);
    assert.ok(rule, 'missing the #hub-notebook-btn rule');
    assert.match(rule[1], /background: var\(--glass-sheen\), var\(--glass-tint-text\);/);
    assert.match(rule[1], /color: var\(--glass-quiet-ink\);/);
  });

  // Their edge ring is on ::after because the press light takes ::before.
  it('the start screen\'s pills grow and light up when pressed, like the rest of the glass', () => {
    const html = read('index.html');
    for (const id of ['hub-notebook-btn', 'hub-create-btn']) {
      const tag = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
      assert.ok(tag, `missing #${id}`);
      assert.match(tag[0], /data-glass-press="word"/);
    }
    assert.ok(!/\.hub-pill::before/.test(styles), 'the press light needs ::before');
  });

  // Every button on the phone is glass; rows in menus, the sidebar's pages
  // and rhyme words stay plain on glass panels, and so do the sign-in
  // sheet's buttons, all but its X (the owner asked). A tag missed here
  // leaves a glass button with no press.
  it('every phone popup and corner button takes the glass press', () => {
    const html = read('index.html');
    const tags = [...html.matchAll(/<(?:button|a)\b[^>]*>/g)].map((m) => m[0]);
    const plain = ['auth-apple', 'auth-google', 'auth-submit', 'auth-open-mail', 'invite-share',
      'dialog-confirm', 'account-photo-change', 'settings-close'];
    const byClass = tags
      .filter((tag) => /class="[^"]*\b(modal-confirm|modal-close|google-btn|apple-btn)\b/.test(tag))
      .filter((tag) => !plain.some((id) => tag.includes(`id="${id}"`)));
    assert.ok(byClass.length >= 10, String(byClass.length));
    const byId = ['feedback-cancel',
      'cancel-password-btn', 'sign-in-btn-phone', 'coach-next', 'coach-back']
      .map((id) => tags.find((tag) => tag.includes(`id="${id}"`)));
    for (const tag of [...byClass, ...byId]) {
      assert.ok(tag, 'a listed button is missing');
      assert.match(tag, /data-glass-press="(word|icon|wide)"/, tag);
    }
  });

  it("Invite's Share button is plain, not glass", () => {
    const html = read('index.html');
    const tag = html.match(/<button\b[^>]*id="invite-share"[^>]*>/);
    assert.ok(tag, 'missing #invite-share');
    assert.doesNotMatch(tag[0], /data-glass-press|data-native-glass/, tag[0]);
    // Plain buttons only dim on press, as the sign-in sheet's do.
    assert.match(read('press-state.js'), /'#invite-share'/);
    assert.match(styles, /#invite-share\.is-pressing,[^{]*\{\s*opacity: var\(--press-dim\)/);
  });

  // The owner asked: buttons inside popups are plain. The shared popup
  // carries the page limit and version history offers and every "are you
  // sure"; Share's Leave sits in a popup too.
  it('the shared popup\'s buttons and Share\'s Leave are plain, not glass', () => {
    const html = read('index.html');
    for (const id of ['dialog-cancel', 'dialog-confirm', 'share-leave']) {
      const tag = html.match(new RegExp(`<button\\b[^>]*id="${id}"[^>]*>`));
      assert.ok(tag, `missing #${id}`);
      assert.doesNotMatch(tag[0], /data-glass-press|data-native-glass/, tag[0]);
    }
    const glassRules = styles.split('}').filter((rule) => /--glass-(line|tint|prominent|edge|sheen|blur)/.test(rule));
    for (const rule of glassRules) {
      for (const sel of selectorsOf(rule)) {
        assert.ok(!(sel.includes('.modal-panel') && sel.includes('toggle-btn')), `popup button turned glass: ${sel.trim()}`);
        assert.ok(!/#dialog-|#share-leave|\.tip-btn/.test(sel), `popup button turned glass: ${sel.trim()}`);
      }
    }
    const press = read('press-state.js');
    assert.match(press, /'#dialog-actions \.toggle-btn'/);
    assert.match(press, /'#share-leave'/);
    assert.match(styles, /#dialog-actions \.toggle-btn\.is-pressing,\s*#share-leave\.is-pressing \{\s*opacity: var\(--press-dim\)/);
  });

  it('the sign-in sheet\'s buttons are plain, all but its X', () => {
    const html = read('index.html');
    for (const id of ['auth-apple', 'auth-google', 'auth-submit', 'auth-open-mail']) {
      const tag = html.match(new RegExp(`<(?:button|a)\\b[^>]*id="${id}"[^>]*>`));
      assert.ok(tag, `missing #${id}`);
      assert.doesNotMatch(tag[0], /data-glass-press/, tag[0]);
    }
    assert.match(html, /id="auth-close"[^>]*data-glass-press="icon"/);
    assert.doesNotMatch(styles, /\.modal-panel \.(google|apple)-btn/);
  });

  it('the phone sheets have no line on their top edge', () => {
    for (const sheet of ['.def-popup {', '.sheet-overlay > .modal-panel {']) {
      const at = styles.indexOf(`  ${sheet}`);
      assert.ok(at > 0, `missing phone ${sheet}`);
      const body = styles.slice(at, styles.indexOf('}', at));
      assert.match(body, /border: none;/, sheet);
      assert.doesNotMatch(body, /border-top/, sheet);
    }
  });

  it('the tour\'s Back is a glass capsule like Next, never a box', () => {
    assert.match(styles, /\.coach-back \{\s*border-radius: var\(--radius-pill\);\s*\}/);
  });

  // Glass is for buttons that float over the page. The owner asked for the
  // rhymes sort, Show all and the sidebar's account pill to stay plain.
  it('the rhymes sort, Show all and the account pill are not glass', () => {
    const sort = read('index.html').match(/<button[^>]*id="rhyme-sort-btn"[^>]*>/);
    assert.ok(sort, 'missing #rhyme-sort-btn');
    assert.doesNotMatch(sort[0], /data-glass-press/);
    const more = read('app.js').match(/<button class="show-more-btn"[^>]*>/);
    assert.ok(more, 'missing Show all');
    assert.doesNotMatch(more[0], /data-glass-press/);
    const glassRules = styles.split('}').filter((rule) => /--glass-(line|tint|edge|sheen|blur)/.test(rule));
    for (const rule of glassRules) {
      for (const sel of ['.rhyme-sort-btn', '.show-more-btn', '.sidebar-capsule']) {
        assert.ok(!rule.includes(sel), `${sel} turned glass again`);
      }
    }
  });

  // A rule's own selectors, past any @media or @supports it opens with.
  const selectorsOf = (rule) => {
    const head = rule.slice(0, rule.lastIndexOf('{'));
    return head.slice(head.lastIndexOf('{') + 1).split(',');
  };

  // The owner asked: on the account pages only the back arrow and the X are
  // glass. Every popup button rule skips a box shown as a page.
  it('the account pages\' buttons are plain, all but the back arrow', () => {
    const glassRules = styles.split('}').filter((rule) => /--glass-(line|tint|prominent|edge|sheen|blur)/.test(rule));
    for (const rule of glassRules) {
      for (const sel of selectorsOf(rule)) {
        if (sel.includes('.modal-panel') && sel.includes('toggle-btn')) {
          assert.match(sel, /:not\(\.is-page\) > \.modal-panel/, sel.trim());
        }
      }
    }
    assert.match(styles, /\.is-page \.modal-actions \[data-glass-press\]\.is-pressing \{\s*scale: none;\s*opacity: var\(--press-dim\);/);
    assert.match(styles, /\.account-subpage-back \{[^}]*--glass-tint-text/);
  });

  // The owner asked (12-19): buttons inside a sheet are plain, so Share's
  // Add and Invite's Copy are not glass. They only dim on press.
  it('Share\'s Add and Invite\'s Copy are plain, not glass', () => {
    const html = read('index.html');
    for (const id of ['share-submit', 'invite-copy']) {
      const tag = html.match(new RegExp(`<button\\b[^>]*id="${id}"[^>]*>`));
      assert.ok(tag, `missing #${id}`);
      assert.doesNotMatch(tag[0], /data-glass-press|data-native-glass/, tag[0]);
      assert.match(read('press-state.js'), new RegExp(`'#${id}'`));
      assert.match(styles, new RegExp(`#${id}\\.is-pressing,`));
    }
    const glass = styles.split('}').filter((rule) => /--glass-(sheen|prominent|tint-text|blur-text|line)/.test(rule));
    for (const rule of glass) {
      for (const sel of selectorsOf(rule)) {
        assert.doesNotMatch(sel, /\.field-action|#invite-copy|#share-submit/, sel.trim());
      }
    }
  });

  // The owner asked why these were boxes: on the phone the field with a
  // button inside, and its button, are capsules.
  it('Share\'s and Invite\'s fields and their buttons are capsules on the phone', () => {
    assert.match(styles, /\.modal-field\.field-with-action,\s*\.field-action \{\s*border-radius: var\(--radius-pill\);/);
    const phone = styles.indexOf('.modal-field.field-with-action,\n  .field-action {');
    const block = styles.lastIndexOf('@media (max-width: 768px)', phone);
    assert.ok(block > 0 && !styles.slice(block, phone).includes('\n}\n'), 'the capsules are for the phone only');
  });

  // Send feedback's Send, like every button on the account pages, is plain.
  it('Send on the feedback page is plain', () => {
    const html = read('index.html');
    const overlay = html.indexOf('id="feedback-overlay"');
    const panel = html.indexOf('id="feedback-panel"', overlay);
    assert.ok(overlay > 0 && panel > overlay, 'the feedback panel sits right in its overlay');
    assert.match(html, /id="feedback-send" class="toggle-btn modal-confirm"/);
    assert.doesNotMatch(styles, /#feedback-send[^{]*\{[^}]*--glass/);
  });

  // The owner asked for the sidebar's hide button to stay plain.
  it('the sidebar hide button is not glass', () => {
    const tag = read('index.html').match(/<button id="sidebar-close-btn"[^>]*>/);
    assert.ok(tag, 'missing #sidebar-close-btn');
    assert.doesNotMatch(tag[0], /data-glass-press/);
    const glassRules = styles.split('}').filter((rule) => /--glass-(line|tint|edge|sheen)/.test(rule));
    for (const rule of glassRules) {
      assert.ok(!rule.includes('#sidebar-close-btn'), 'the hide button turned glass again');
    }
  });

  // At the word grow (1.12) a button as wide as its panel would pass the
  // panel's edge.
  it('a panel-wide button grows only as much as a bar button', () => {
    assert.match(styles, /\[data-glass-press="wide"\]\.is-pressing \{\s*scale: var\(--glass-grow-item\);/);
  });

  // color-mix() needs Safari 16.2; the app runs on iOS 15, where a panel
  // must keep its solid colour rather than turn see-through.
  it('glass panels mix through the panel tokens, only where color-mix() works', () => {
    const at = styles.indexOf('@supports (background: color-mix(in srgb, red 50%, transparent))');
    assert.ok(at > 0, 'missing the color-mix() guard');
    const block = styles.slice(at);
    for (const panel of ['.modal-panel', '.page-menu', '.rhyme-sort-menu', '#sidebar']) {
      assert.ok(block.includes(panel), `${panel} is not a glass panel`);
    }
    // The owner asked for a solid account menu.
    assert.ok(!block.includes('.account-menu-popover'), 'the account menu turned glass again');
    const mixes = block.match(/color-mix\(in srgb, var\(--[\w-]+\) var\(--glass-panel-solid\), transparent\)/g) || [];
    assert.ok(mixes.length >= 3, String(mixes.length));
    assert.ok(!/backdrop-filter: blur\(/.test(block), 'a panel blurs past the token, so Reduce Transparency misses it');
  });

  it('glass with words lights only its rim: a wash under words would drop them under 4.5:1', () => {
    const rules = [...styles.matchAll(/([^{};]*)\{([^{}]*)\}/g)];
    for (const light of ['.rhymes-chip::before', '[data-glass-press="word"]::before']) {
      const bodies = rules.filter(([, selector]) => selector.split(',').map((s) => s.trim()).includes(light))
        .map(([, , body]) => body);
      assert.ok(bodies.some((body) => /box-shadow: var\(--glass-press-rim\)/.test(body)), `${light} has no rim`);
      assert.ok(!bodies.some((body) => /background:/.test(body)), `${light} washes its words`);
    }
  });

  it('high contrast shows an on switch in the system highlight alone', () => {
    const at = styles.indexOf('@media (max-width: 768px) and (forced-colors: active)');
    assert.ok(at > 0);
    const block = styles.slice(at, styles.indexOf('\n}', at));
    assert.match(block, /\.bar-switches > \.toggle-btn\.active \{[^}]*background: Highlight;/);
    assert.match(block, /\.bar-switches > \.toggle-btn::before \{\s*display: none;/, 'the on pill would tint the highlight');
  });

  it('keeps the old switch names: the versions screens (paid add-on) still use them', () => {
    assert.match(darkBlock, /--bar-switch-on-fill: var\(--glass-on\);/);
    assert.match(darkBlock, /--bar-switch-on-ink: var\(--glass-on-ink\);/);
  });

  it('the corner pill\'s buttons take no hover wash, so a lifted finger leaves none', () => {
    assert.equal(styles.indexOf('.invite-btn-panel:not([hidden]):hover'), -1);
    assert.match(styles, /\.corner-pill \.toggle-btn:not\(\[hidden\]\) \{[^}]*background: transparent;/);
  });
});

describe('iOS Reduce Transparency reaches the page', () => {
  function fakeRoot() {
    const classes = new Set();
    return { classes, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
  }

  it('marks the page when the setting is on, and follows it when it changes', async () => {
    let listener = null;
    const plugin = {
      reduceTransparency: async () => ({ reduceTransparency: true }),
      addListener: async (event, callback) => {
        assert.equal(event, 'reduceTransparencyChange');
        listener = callback;
        return { remove() {} };
      },
    };
    const root = fakeRoot();
    shell.followReduceTransparency(plugin, root);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(root.classes.has('reduce-transparency'));
    listener({ reduceTransparency: false });
    assert.ok(!root.classes.has('reduce-transparency'));
    listener({ reduceTransparency: true });
    assert.ok(root.classes.has('reduce-transparency'));
  });

  // A switch flipped during launch: the listener must already be there, and
  // the answer to the first ask, read before the flip, must not undo it.
  it('listens before it asks, and a change heard first outranks the ask', async () => {
    const order = [];
    let listener = null;
    let answer = null;
    const plugin = {
      addListener: async (event, callback) => {
        order.push('listen');
        listener = callback;
        return { remove() {} };
      },
      reduceTransparency: () => {
        order.push('ask');
        return new Promise((resolve) => { answer = resolve; });
      },
    };
    const root = fakeRoot();
    shell.followReduceTransparency(plugin, root);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(order, ['listen', 'ask']);
    listener({ reduceTransparency: true });
    answer({ reduceTransparency: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(root.classes.has('reduce-transparency'));
  });

  it('still asks when listening fails', async () => {
    const root = fakeRoot();
    shell.followReduceTransparency({
      addListener: () => Promise.reject(new Error('no')),
      reduceTransparency: async () => ({ reduceTransparency: true }),
    }, root);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(root.classes.has('reduce-transparency'));
  });

  it('keeps the glass on an app build without the plugin, or when the plugin fails', async () => {
    const root = fakeRoot();
    assert.doesNotThrow(() => shell.followReduceTransparency(undefined, root));
    const broken = {
      reduceTransparency: () => { throw new Error('no'); },
      addListener: () => Promise.reject(new Error('no')),
    };
    assert.doesNotThrow(() => shell.followReduceTransparency(broken, root));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(root.classes.size, 0);
  });

  it('the plugin answers to the names the page uses', () => {
    const swift = read('mobile/plugins/reduce-transparency/ios/Sources/ReduceTransparency/Plugin.swift');
    assert.match(swift, /jsName = "ReduceTransparency"/);
    assert.match(swift, /CAPPluginMethod\(name: "reduceTransparency"/);
    assert.match(swift, /"reduceTransparencyChange"/);
    assert.match(swift, /"reduceTransparency"/);
    assert.match(read('native-shell.js'), /Capacitor\.Plugins\.ReduceTransparency/);
  });

  it('the glass bar plugin answers to the names the page calls', () => {
    const deps = JSON.parse(read('mobile/package.json')).dependencies;
    assert.equal(deps['lyriclike-glass-bar'], 'file:plugins/glass-bar');
    const swift = read('mobile/plugins/glass-bar/ios/Sources/GlassBar/Plugin.swift');
    assert.match(swift, /jsName = "GlassBar"/);
    for (const name of ['available', 'show', 'update', 'hide']) {
      assert.match(swift, new RegExp(`CAPPluginMethod\\(name: "${name}"`), name);
    }
    assert.match(swift, /"glassBarTap"/);
    // Real glass needs iOS 26; below it the plugin must say unavailable.
    assert.match(swift, /#available\(iOS 26/);
  });

  it('every local plugin is in the iOS app\'s package list', () => {
    // cap sync writes this list, but the repo keeps a copy; a plugin missing
    // from it never loads in a local Xcode build.
    const deps = JSON.parse(read('mobile/package.json')).dependencies;
    const spm = read('mobile/ios/App/CapApp-SPM/Package.swift');
    const local = Object.values(deps).filter((v) => v.startsWith('file:plugins/'));
    assert.ok(local.length >= 3);
    for (const dep of local) {
      const dir = dep.slice('file:'.length);
      assert.ok(spm.includes(`path: "../../../${dir}"`), `${dir} missing from CapApp-SPM/Package.swift`);
      const pkg = read(`mobile/${dir}/Package.swift`);
      const target = pkg.match(/\.target\(\s*name: "([^"]+)"/);
      // A target named like an Apple framework (Accessibility, UIKit...)
      // clashes with it when the app builds.
      assert.ok(target && !['Accessibility', 'UIKit', 'Foundation', 'StoreKit', 'AuthenticationServices'].includes(target[1]), dir);
    }
  });
});
