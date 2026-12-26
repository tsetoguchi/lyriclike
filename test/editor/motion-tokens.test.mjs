// Motion timing: every transition and animation takes its length and its
// curve from tokens.css, scripts read the same tokens (through motion.js)
// rather than copying their numbers, and the tokens stay inside the ranges
// apps use (Material 3's motion scale, Apple's default iOS timing). The
// folds stay inside the 200-300ms an expand takes, and fold away quicker.
//
//   node --test test/editor/motion-tokens.test.mjs

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { readMotionMs } from '../support/motion.mjs';

const COMMENT = /\/\*[\s\S]*?\*\//g;
const ROOT = new URL('../..', import.meta.url);
const read = path => readFileSync(new URL(path, ROOT), 'utf8');
const STYLE_FILES = ['styles.css', 'tokens.css', 'rhymes/rhymes.css', 'tools/rhymes/page.css'];

// The page's own scripts: what runs in the browser, not the server or tools.
const PAGE_SCRIPTS = execFileSync('git', ['ls-files', '*.js'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter(path => path && !path.includes('/'));

const EASING_WORD = /(?<![\w-])(ease-in-out|ease-in|ease-out|ease|linear|cubic-bezier\(|steps\()/;
const RAW_TIME = /(?<![\w.-])\d*\.?\d+m?s\b/g;

// Each transition or animation in the style files, one per comma-separated
// item, as { where, item, longhand }.
function motionItems() {
  const items = [];
  for (const file of STYLE_FILES) {
    // An @supports test asks what the browser can read; it times nothing.
    const css = read(file).replace(COMMENT, '').replace(/@supports[^{]*\{/g, '{');
    const declaration = /(?<![\w-])(transition|animation)(-[\w-]+)?\s*:([^;}]*)/g;
    for (const match of css.matchAll(declaration)) {
      const where = `${file}: ${match[0].replace(/\s+/g, ' ').trim()}`;
      for (const item of match[3].split(/,(?![^(]*\))/)) {
        items.push({ where, item: item.trim(), longhand: match[2] });
      }
    }
  }
  return items;
}

// Off-switches, which time nothing anyone sees.
function isOffSwitch({ item, longhand }) {
  if (/^(none|inherit|initial|unset)\b/.test(item)) return true;
  if (/^0s\b/.test(item) && longhand === '-delay') return true;
  return item === '0.01ms !important'; // reduce-motion turns every transition off
}

describe('motion tokens in CSS', () => {
  it('takes every length from a token', () => {
    const raw = motionItems()
      .filter(entry => !isOffSwitch(entry))
      .filter(({ item }) => (item.match(RAW_TIME) || []).some(time => time !== '0s'))
      .map(({ where }) => where);
    assert.deepEqual(raw, []);
  });

  it('takes every curve from a token', () => {
    const words = motionItems()
      .filter(({ item }) => EASING_WORD.test(item))
      .map(({ where }) => where);
    assert.deepEqual(words, []);
  });

  it('names a curve token for everything that moves', () => {
    const bare = motionItems()
      .filter(entry => !isOffSwitch(entry) && !entry.longhand)
      .filter(({ item }) => !/^visibility\b/.test(item)) // flips, never eases
      .filter(({ item }) => !item.includes('var(--delay-')) // a hold, not a move
      .filter(({ item }) => !item.includes('var(--ease-') && !item.includes('var(--fold-ease)'))
      .map(({ where }) => where);
    assert.deepEqual(bare, []);
  });
});

describe('motion tokens in scripts', () => {
  it('names no curve of its own', () => {
    const curve = /['"`](ease-in-out|ease-in|ease-out|ease|linear)['"`]|cubic-bezier\(/;
    assert.deepEqual(PAGE_SCRIPTS.filter(path => curve.test(read(path))), []);
  });

  it('reads tokens through motion.js, not by hand', () => {
    const byHand = /getPropertyValue\(\s*['"`]--(duration|ease|stagger|delay)-/;
    const found = PAGE_SCRIPTS.filter(path => path !== 'motion.js' && byHand.test(read(path)));
    assert.deepEqual(found, []);
  });

  // How a touch feels (how far a finger may wander, how long it holds, how
  // fast a flick is, the spring) lives in tokens.css, so it is tuned in one
  // place. The spring's own bookkeeping (when to call it resting, the frame
  // step) stays in spring.js: no one tunes it.
  it('names no touch or spring number of its own', () => {
    const TOUCH_SCRIPTS = [
      'spring.js', 'sidebar-swipe.js', 'tab-swipe.js', 'sheet-drag.js', 'preview-swipe.js', 'page-swipe.js', 'page-bounce.js',
      'press-state.js', 'switch-name-hold.js', 'page-menu.js', 'rhymes-close.js', 'quiet-start.js',
    ];
    const feel = /const [A-Z_]*(HOLD|SLOP|EDGE(?!_GAP)|FLICK|SHARE|GIVE|SHIFT|RATIO|BAND|RESPONSE|STIFFNESS|WINDOW|PAUSE|TOLERANCE)[A-Z_]* = [\d.(]/;
    const found = TOUCH_SCRIPTS.filter(path => feel.test(read(path)));
    assert.deepEqual(found, []);
  });

  it('loads motion.js before any script that reads it', () => {
    const html = read('index.html');
    const readers = PAGE_SCRIPTS
      .filter(path => path !== 'motion.js' && /readMotion(Ms|Ease|Number)\(/.test(read(path)))
      .map(path => html.indexOf(`src="${path}"`))
      .filter(at => at >= 0);
    const motion = html.indexOf('src="motion.js"');
    assert.ok(motion >= 0 && motion < Math.min(...readers), 'motion.js must load first');
  });
});

describe('motion token ranges', () => {
  // A popup that grows from 88% over 400ms reads as a zoom, not an opening.
  it('opens popups quickly from just under full size', () => {
    const ms = readMotionMs('--duration-pop');
    assert.ok(ms >= 150 && ms <= 250, `--duration-pop is ${ms}ms`);
    const tokens = readFileSync(new URL('tokens.css', ROOT), 'utf8').replace(/\r\n/g, '\n');
    const scale = Number(tokens.match(/--pop-from-scale:\s*([\d.]+);/)[1]);
    assert.ok(scale >= 0.94 && scale < 1, `popups grow from ${scale}`);
    const styles = readFileSync(new URL('styles.css', ROOT), 'utf8').replace(/\r\n/g, '\n');
    assert.doesNotMatch(styles, /scale\(0\.8\d\)/);
    assert.doesNotMatch(styles, /modal-blow-up var\(--duration-flash\)/);
  });

  it('moves the tour light at the slow step', () => {
    const styles = readFileSync(new URL('styles.css', ROOT), 'utf8').replace(/\r\n/g, '\n');
    const rule = styles.slice(styles.indexOf('.coach-spot,\n.coach-card {'));
    assert.match(rule.slice(0, 300), /left var\(--duration-slow\)/);
  });

  it('keeps each length inside the range apps use', () => {
    const ranges = {
      '--duration-fast': [100, 200],
      '--duration-base': [150, 250],
      '--duration-hover': [100, 200],
      '--duration-slow': [200, 350],
      '--duration-flash': [300, 500],
      '--duration-glide': [300, 500],
    };
    for (const [name, [low, high]] of Object.entries(ranges)) {
      const ms = readMotionMs(name);
      assert.ok(ms >= low && ms <= high, `${name} is ${ms}ms, outside ${low}-${high}ms`);
    }
  });

  // A rhyme group (rollGroup() in app.js) slides with motion.js's slideFold,
  // opening on the slow step and folding on the base step. The Notebook
  // (rollListGroup() in notebook-list.js) fades with cascadeFade at the same
  // lengths, so each fold closes one step quicker than it opens.
  const STEPS = ['--duration-fast', '--duration-base', '--duration-slow'];
  const FOLDS = {
    rhyme: { open: '--duration-fold-open', close: '--duration-fold-close' },
    notebook: { open: '--duration-list-fold-open', close: '--duration-list-fold-close' },
  };
  const stepOf = token => STEPS.findIndex(step => readMotionMs(step) === readMotionMs(token));

  it('unrolls each fold within 300ms and folds it one step quicker', () => {
    for (const [name, { open, close }] of Object.entries(FOLDS)) {
      assert.ok(readMotionMs(open) <= 300, `${name} unroll takes ${readMotionMs(open)}ms`);
      assert.ok(stepOf(open) >= 0 && stepOf(close) >= 0, `${name} fold lengths sit on the step scale`);
      assert.equal(stepOf(close), stepOf(open) - 1, `${name} folds one step quicker than it opens`);
    }
  });

  // The light/dark fade (theme-switch.js) changes the whole screen, so it
  // takes a glide's 300-500ms: long enough to read as a dissolve, short
  // enough not to wait on.
  it('fades a theme change at a glide\'s length', () => {
    const fade = readMotionMs('--duration-theme-fade');
    assert.ok(fade >= 300 && fade <= 500, `--duration-theme-fade is ${fade}ms`);
    const script = readFileSync(new URL('theme-switch.js', ROOT), 'utf8');
    assert.match(script, /readMotionEase\('--ease-theme-fade'\)/);
  });

  it('runs the Notebook fold at a rhyme group\'s lengths', () => {
    assert.equal(stepOf(FOLDS.notebook.open), stepOf(FOLDS.rhyme.open));
    assert.equal(stepOf(FOLDS.notebook.close), stepOf(FOLDS.rhyme.close));
  });

  it('slides a rhyme group on the fold curve and lengths', () => {
    const motion = readFileSync(new URL('motion.js', ROOT), 'utf8');
    assert.match(motion, /readMotionEase\('--ease-fold'\)/);
    assert.match(motion, /isOpening \? '--duration-fold-open' : '--duration-fold-close'/);
    assert.match(readFileSync(new URL('app.js', ROOT), 'utf8'), /slideFold\(\{/);
  });

  // notebook-fold-fade.test.mjs checks that the whole wave fits the length.
  it('fades the Notebook within its fold lengths', () => {
    const motion = readFileSync(new URL('motion.js', ROOT), 'utf8');
    assert.match(motion, /isOpening \? '--duration-list-fold-open' : '--duration-list-fold-close'/);
    assert.match(motion, /readMotionMs\('--stagger-list-fold'\)/);
    assert.match(readFileSync(new URL('notebook-list.js', ROOT), 'utf8'), /cascadeFade\(\{/);
    const step = readMotionMs('--stagger-list-fold');
    assert.ok(step > 0 && step < readMotionMs('--duration-list-fold-close'), `stagger is ${step}ms`);
  });

  it('turns each chevron at its own fold\'s pace', () => {
    const styles = readFileSync(new URL('styles.css', ROOT), 'utf8');
    assert.match(styles, /\.list-group-chevron \{[^}]*var\(--duration-list-fold-open\)/);
    assert.match(styles, /\.list-group-chevron \{[^}]*var\(--duration-list-fold-close\)/);
    assert.match(styles, /\.rhyme-group-header \.chevron \{[^}]*var\(--duration-fold-close\)/);
    assert.match(styles, /\.rhyme-group\.open \.chevron \{[^}]*var\(--duration-fold-open\)/);
  });

  // The owner asked for Show all to move like the rest: it opens the rest of
  // a group on the same slide as a group opening, by how much it grew.
  it('Show all slides open like a group does', () => {
    const app = readFileSync(new URL('app.js', ROOT), 'utf8');
    const start = app.indexOf('function showAllWords(');
    assert.ok(start > 0, 'missing showAllWords');
    const body = app.slice(start, app.indexOf('\n}\n', start));
    assert.match(body, /isMotionReduced\(\)/);
    assert.match(body, /playGroupRoll\(group, grown, true\)/);
    assert.match(app, /showAllWords\(showMoreBtn, /);
  });

  // Folding Ending only, the last group, read to its end: the list gets
  // shorter than where it is scrolled. The browser pulled the scroll back in
  // one jump after the slide, so the scroll follows the slide instead.
  it('folding a group at the end of the list scrolls back with the slide', () => {
    const app = readFileSync(new URL('app.js', ROOT), 'utf8');
    const slice = name => {
      const start = app.indexOf(`function ${name}(`);
      assert.ok(start > 0, `missing ${name}`);
      const end = app.slice(start).search(/\r?\n\}\r?\n/);
      return app.slice(start, start + end) + '\n}\n';
    };
    const overshootOf = new Function('resultsEl', `${slice('foldOvershoot')} return foldOvershoot;`);
    // 300px list in a 200px window, scrolled to its end; a 60px fold closes.
    const atEnd = overshootOf({ scrollHeight: 300, clientHeight: 200, scrollTop: 100 });
    assert.equal(atEnd(60), 60);
    // Scrolled to the top, nothing has to move.
    assert.equal(overshootOf({ scrollHeight: 300, clientHeight: 200, scrollTop: 0 })(60), 0);
    // Only the part past the new end moves.
    assert.equal(overshootOf({ scrollHeight: 300, clientHeight: 200, scrollTop: 70 })(60), 30);
    const roll = slice('playGroupRoll');
    assert.match(roll, /isOpening \? 0 : foldOvershoot\(height\)/);
    assert.match(roll, /followFoldScroll\(cover, height, overshoot\)/);
  });

  // Ending only has no group below it, so the only thing that slid was the
  // hidden cover and its rows seemed to vanish. Its rows slide under its own
  // header instead, under the groups above.
  it('the last group slides its own rows', () => {
    const app = readFileSync(new URL('app.js', ROOT), 'utf8');
    assert.match(app, /playGroupRoll\(group, height, isOpening, !group\.nextElementSibling\)/);
    assert.match(app, /for \(const row of fold\.children\) items\.push\(\{ el: row, distance: height \}\)/);
    const styles = readFileSync(new URL('styles.css', ROOT), 'utf8');
    assert.match(styles, /#rhyme-results\.is-sliding > \.rhyme-group\.is-drawer \{\s*z-index: 1;/);
  });

  // On a real iPhone the sliding rows were drawn over the Ending only title,
  // which z-index alone did not stop. The still box around the rows clips
  // them, so they show nowhere above its top edge, the title's bottom.
  it('the last group clips its rows at the bottom of its title', () => {
    const styles = readFileSync(new URL('styles.css', ROOT), 'utf8');
    assert.match(styles, /\.rhyme-group\.is-drawer > \.rhyme-group-fold \{\s*clip-path: inset\(0\);/);
  });
});
