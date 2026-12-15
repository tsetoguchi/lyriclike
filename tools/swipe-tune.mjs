// Tries other swipe numbers on the recorded touches (test/fixtures/swipe-feel)
// before any are changed in tokens.css. Each try replays every recording
// through the swipe scripts (test/support/swipe-replay.mjs) with some
// tokens.css numbers swapped, and prints, for each move, how many meant
// swipes opened or missed and how many accidents opened or stayed shut.
//
//   node tools/swipe-tune.mjs
//       today's numbers, then each of the four tries one at a time
//   node tools/swipe-tune.mjs --try --sidebar-sideways=1.5 --try --swipe-throw-travel=40
//       today's numbers, then each named try (join several with commas)
//   node tools/swipe-tune.mjs --sweep --swipe-throw-travel=0,20,40,60,80
//       one number at each value, the rest as today
//   node tools/swipe-tune.mjs --features
//       each recording's slant, travel and speed: what the numbers judge
import {
  countByGesture, formatCounts, labelOf, loadRecordings, replayAll,
} from '../test/support/swipe-replay.mjs';
import { readMotionNumber } from '../test/support/motion.mjs';

const args = process.argv.slice(2);
const recordings = loadRecordings();

// "--a=1,--b=2" as { '--a': 1, '--b': 2 }.
function parseTokens(text) {
  const tokens = {};
  for (const pair of text.split(',')) {
    const [name, value] = pair.split('=');
    tokens[name.trim()] = Number(value);
  }
  return tokens;
}

function show(title, tokens) {
  const rows = countByGesture(replayAll(recordings, { tokens }));
  console.log(`\n== ${title}`);
  console.log(formatCounts(rows));
}

// The four tries the tuning starts from, each alone, at a first guess.
const FOUR_TRIES = [
  ['1. every move asks 1.5x more sideways than down', { '--sidebar-sideways': 1.5, '--back-sideways': 1.5 }],
  ['2. a throw needs 40px of travel', { '--swipe-throw-travel': 40 }],
  ['3a. the sidebar opens from the edge strip only', { '--sidebar-middle-travel': 100000 }],
  ['3b. off the edge strip, the sidebar needs 100px', { '--sidebar-middle-travel': 100 }],
  ['4. opening needs a 0.8 px/ms throw, closing 0.4', { '--swipe-open-flick': 0.8 }],
];

// What each recording's touches look like to the numbers.
function printFeatures() {
  const slop = readMotionNumber('--touch-slop');
  const windowMs = readMotionNumber('--swipe-velocity-window');
  console.log('file                                  label     x0  slant@slop  slant@30px  travel    down    ms  speed@end  speed(avg)');
  for (const recording of recordings) {
    if (recording.skip) continue;
    const points = [...recording.moves, recording.end];
    const from = { x: recording.startX, y: recording.startY };
    const slantAt = point => Math.abs(point.x - from.x) / Math.max(0.01, Math.abs(point.y - from.y));
    const pastSlop = points.find(p => Math.abs(p.x - from.x) >= slop || Math.abs(p.y - from.y) >= slop) || recording.end;
    const past30 = points.find(p => Math.hypot(p.x - from.x, p.y - from.y) >= 30) || recording.end;
    const recent = points.filter(p => p.t >= recording.end.t - windowMs);
    const speed = recent.length > 1 ? fitSpeed(recent) : 0;
    const travel = recording.end.x - from.x;
    console.log([
      recording.file.padEnd(37), labelOf(recording).padEnd(8), from.x.toFixed(0).padStart(4),
      slantAt(pastSlop).toFixed(1).padStart(11), slantAt(past30).toFixed(1).padStart(11),
      travel.toFixed(0).padStart(7), (recording.end.y - from.y).toFixed(0).padStart(7),
      recording.end.t.toFixed(0).padStart(5), speed.toFixed(2).padStart(10), (travel / recording.end.t).toFixed(2).padStart(11),
    ].join(' '));
  }
}

// The straight line through the points' x over time, as spring.js fits it.
function fitSpeed(points) {
  const meanT = points.reduce((sum, p) => sum + p.t, 0) / points.length;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  let spread = 0;
  let together = 0;
  for (const p of points) {
    spread += (p.t - meanT) ** 2;
    together += (p.t - meanT) * (p.x - meanX);
  }
  return spread > 0 ? together / spread : 0;
}

if (args.includes('--features')) {
  printFeatures();
} else if (args.includes('--sweep')) {
  const [name, values] = args[args.indexOf('--sweep') + 1].split('=');
  for (const value of values.split(',')) show(`${name} ${value}`, { [name]: Number(value) });
} else {
  show('today', {});
  const tries = args.flatMap((arg, i) => (arg === '--try' ? [args[i + 1]] : []));
  if (tries.length) for (const text of tries) show(text, parseTokens(text));
  else for (const [title, tokens] of FOUR_TRIES) show(title, tokens);
}
