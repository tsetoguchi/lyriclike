// switch-name-hold.js: holding a bar switch shows its name, letting go hides
// it without flipping the switch, and a quick tap is left to app.js.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it, mock } from 'node:test';
import vm from 'node:vm';
import { motionGlobals } from '../support/motion.mjs';

const SOURCE = readFileSync(new URL('../../switch-name-hold.js', import.meta.url), 'utf8');
const HOLD_MS = 350;
const IDS = ['syllable-toggle', 'rhyme-scheme-toggle', 'internal-rhyme-toggle'];

function makeButton(title, offsetLeft) {
  const handlers = {};
  return {
    title, offsetLeft, offsetWidth: 52, handlers,
    addEventListener: (type, handler) => {
      handlers[type] = handler;
    },
  };
}

function startHold({ inBar = true } = {}) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
  const buttons = {
    'syllable-toggle': makeButton('Syllables', 4),
    'rhyme-scheme-toggle': makeButton('Rhyme Scheme', 58),
    'internal-rhyme-toggle': makeButton('Internal Rhymes', 112),
  };
  const nameEl = { hidden: true, textContent: '', style: {} };
  const barEl = { contains: () => inBar };
  const moments = [];
  const record = name => () => moments.push(name);
  const window = {
    AppHaptics: { snap: record('snap'), prepareSnap: record('prepareSnap'), prepareTap: record('prepareTap') },
  };
  const document = {
    getElementById: id => ({ ...buttons, 'bar-switches': barEl, 'switch-name': nameEl })[id],
  };
  vm.runInNewContext(SOURCE, { window, document, setTimeout, clearTimeout, Math, ...motionGlobals });
  return { buttons, nameEl, moments };
}

function pointer(button, x, y, timeStamp = 0, pointerType = 'touch') {
  let isStopped = false;
  return {
    currentTarget: button, clientX: x, clientY: y, timeStamp, pointerType,
    preventDefault: () => {},
    stopImmediatePropagation: () => {
      isStopped = true;
    },
    get isStopped() {
      return isStopped;
    },
  };
}

describe('holding a bar switch', () => {
  it('shows that switch\'s name over it once held, with a snap', () => {
    const hold = startHold();
    const button = hold.buttons['rhyme-scheme-toggle'];
    button.handlers.pointerdown(pointer(button, 80, 800));
    mock.timers.tick(HOLD_MS - 1);
    assert.equal(hold.nameEl.hidden, true);
    mock.timers.tick(1);
    assert.equal(hold.nameEl.hidden, false);
    assert.equal(hold.nameEl.textContent, 'Rhyme Scheme');
    assert.equal(hold.nameEl.style.left, '84px');
    // Both are readied at the touch: the hold's snap and the flip's tap.
    assert.deepEqual(hold.moments, ['prepareSnap', 'prepareTap', 'snap']);
    mock.timers.reset();
  });

  it('hides the name on letting go and eats the click, so the switch stays', () => {
    const hold = startHold();
    const button = hold.buttons['syllable-toggle'];
    button.handlers.pointerdown(pointer(button, 30, 800));
    mock.timers.tick(HOLD_MS);
    button.handlers.pointerup(pointer(button, 30, 800, 1000));
    assert.equal(hold.nameEl.hidden, true);
    const click = pointer(button, 30, 800, 1010);
    button.handlers.click(click);
    assert.equal(click.isStopped, true);
    mock.timers.reset();
  });

  it('leaves a quick tap to the switch', () => {
    const hold = startHold();
    const button = hold.buttons['internal-rhyme-toggle'];
    button.handlers.pointerdown(pointer(button, 130, 800));
    mock.timers.tick(100);
    button.handlers.pointerup(pointer(button, 130, 800, 100));
    const click = pointer(button, 130, 800, 110);
    button.handlers.click(click);
    assert.equal(click.isStopped, false);
    mock.timers.tick(HOLD_MS);
    assert.equal(hold.nameEl.hidden, true);
    assert.deepEqual(hold.moments, ['prepareSnap', 'prepareTap']);
    mock.timers.reset();
  });

  it('drops a press that moves first, a mouse press, and a switch outside the bar', () => {
    const cases = [
      [{}, (b) => [pointer(b, 30, 800), pointer(b, 30, 760)]],
      [{}, (b) => [pointer(b, 30, 800, 0, 'mouse'), pointer(b, 30, 800)]],
      [{ inBar: false }, (b) => [pointer(b, 30, 800), pointer(b, 30, 800)]],
    ];
    for (const [options, events] of cases) {
      const hold = startHold(options);
      const button = hold.buttons['syllable-toggle'];
      const [down, move] = events(button);
      button.handlers.pointerdown(down);
      button.handlers.pointermove(move);
      mock.timers.tick(HOLD_MS);
      assert.equal(hold.nameEl.hidden, true);
      mock.timers.reset();
    }
  });

  it('listens on all three switches', () => {
    const hold = startHold();
    for (const id of IDS) {
      assert.equal(typeof hold.buttons[id].handlers.pointerdown, 'function', id);
      assert.equal(typeof hold.buttons[id].handlers.click, 'function', id);
    }
    mock.timers.reset();
  });
});
