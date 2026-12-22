// Replays every recorded touch (test/fixtures/swipe-feel, made on the owner's
// iPhone with tools/touch-log) through the swipe scripts that decide, and
// checks each ends where it should: a meant swipe on the screen it meant, an
// accident (a scroll, a tap, a reach, a swipe taken back) where it started.
// The counts for each move print with the results.
//
//   node --test test/gestures/swipe-replay.test.mjs
//   node tools/swipe-tune.mjs        to try other numbers first

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  countByGesture, formatCounts, loadRecordings, replay, replayAll,
} from '../support/swipe-replay.mjs';

// Accidents that still open with today's numbers, each with why it is left.
const STILL_OPENS = {};

const results = replayAll(loadRecordings());

describe('every recorded touch', () => {
  it('prints the counts for each move', t => {
    t.diagnostic(`\n${formatCounts(countByGesture(results))}`);
    assert.ok(results.length > 0);
  });

  for (const { recording, label, screen } of results) {
    if (label === 'meant') {
      it(`${recording.file}: meant ${recording.start} -> ${recording.meant}, and goes`, () => {
        assert.equal(screen, recording.meant);
      });
    } else if (STILL_OPENS[recording.file]) {
      it(`${recording.file}: an accident that still opens (${STILL_OPENS[recording.file]})`, () => {
        assert.notEqual(screen, recording.start, 'it no longer opens: take it off STILL_OPENS');
      });
    } else {
      it(`${recording.file}: an accident on the ${recording.start}, and it stays`, () => {
        assert.equal(screen, recording.start);
      });
    }
  }
});

// A made-up touch: from (x, y), moving by (dx, dy) in `steps` even moves
// over `ms`. firstMove, if given, is where the first move lands instead, so
// the slant at the slop can differ from the rest.
function touch({ start, x, y = 500, dx, dy = 0, ms, steps = 10, firstMove = null }) {
  const moves = [];
  for (let i = 1; i <= steps; i++) {
    const share = i / steps;
    moves.push({ x: x + dx * share, y: y + dy * share, t: ms * share });
  }
  if (firstMove) moves[0] = { x: x + firstMove.dx, y: y + firstMove.dy, t: moves[0].t };
  const last = moves.at(-1);
  return {
    file: 'made-up', start, startX: x, startY: y, moves, end: { ...last },
    viewport: { width: 430, height: 775 }, sidebarWidth: 320,
  };
}

const endsOn = (recording, tokens = {}) => replay(recording, { tokens }).screen;

describe('each number does what tokens.css says', () => {
  it('--swipe-sideways: a drag that starts at a slant is not the sidebar\'s, nor the Back swipe\'s', () => {
    // 12 across and 10 down as it passes the slop: 1.2 times.
    const sidebar = touch({ start: 'lyrics', x: 180, dx: 150, ms: 120, firstMove: { dx: 12, dy: 10 } });
    assert.equal(endsOn(sidebar, { '--swipe-sideways': 1 }), 'sidebar');
    assert.equal(endsOn(sidebar, { '--swipe-sideways': 1.5 }), 'lyrics');
    const back = touch({ start: 'version', x: 120, dx: 250, ms: 200, firstMove: { dx: 12, dy: 10 } });
    assert.equal(endsOn(back, { '--swipe-sideways': 1 }), 'list');
    assert.equal(endsOn(back, { '--swipe-sideways': 1.5 }), 'version');
  });

  it('--duration-hold: a finger held still on the lyrics first is moving the cursor', () => {
    // Held still, then 200px across in 200ms, either way.
    const heldThen = (dx, holdMs, x = 215) => {
      const recording = touch({ start: 'lyrics', x, dx, ms: 200 });
      for (const at of [...recording.moves, recording.end]) at.t += holdMs;
      return recording;
    };
    for (const [dx, opens] of [[-200, 'rhymes'], [200, 'sidebar']]) {
      assert.equal(endsOn(heldThen(dx, 100)), opens);
      assert.equal(endsOn(heldThen(dx, 500)), 'lyrics');
      assert.equal(replay(heldThen(dx, 500)).isTaken, false, 'the phone keeps the touch');
      assert.equal(endsOn(heldThen(dx, 500), { '--duration-hold': 1000 }), opens);
    }
    // The edge strip is always the sidebar's.
    assert.equal(endsOn(heldThen(250, 500, 5)), 'sidebar');
    // The rhymes hold no cursor, so a rested finger still swipes back.
    const back = heldThen(250, 500, 100);
    back.start = 'rhymes';
    assert.equal(endsOn(back), 'lyrics');
  });

  it('--swipe-throw-travel: a fast let-go short of it is no throw', () => {
    // 60px in 50ms: thrown, but a seventh of the width.
    const flick = touch({ start: 'lyrics', x: 360, dx: -60, ms: 50 });
    assert.equal(endsOn(flick, { '--swipe-throw-travel': 0 }), 'rhymes');
    assert.equal(endsOn(flick, { '--swipe-throw-travel': 80 }), 'lyrics');
    const back = touch({ start: 'version', x: 120, dx: 60, ms: 50 });
    assert.equal(endsOn(back, { '--swipe-throw-travel': 0 }), 'list');
    assert.equal(endsOn(back, { '--swipe-throw-travel': 80 }), 'version');
  });

  it('--sidebar-middle-travel: off the edge strip the sidebar needs it; from the edge it does not', () => {
    const middle = touch({ start: 'lyrics', x: 180, dx: 120, ms: 100 });
    assert.equal(endsOn(middle, { '--sidebar-middle-travel': 0 }), 'sidebar');
    assert.equal(endsOn(middle, { '--sidebar-middle-travel': 150 }), 'lyrics');
    const edge = touch({ start: 'lyrics', x: 10, dx: 120, ms: 100 });
    assert.equal(endsOn(edge, { '--sidebar-middle-travel': 150 }), 'sidebar');
  });

  it('as set: a 30px twitch opens nothing, a short real flick still does', () => {
    assert.equal(endsOn(touch({ start: 'lyrics', x: 360, dx: -30, ms: 25 })), 'lyrics');
    assert.equal(endsOn(touch({ start: 'lyrics', x: 200, dx: 30, ms: 25 })), 'lyrics');
    assert.equal(endsOn(touch({ start: 'version', x: 120, dx: 30, ms: 25 })), 'version');
    assert.equal(endsOn(touch({ start: 'lyrics', x: 360, dx: -85, ms: 90 })), 'rhymes');
    assert.equal(endsOn(touch({ start: 'version', x: 120, dx: 85, ms: 90 })), 'list');
  });
});
