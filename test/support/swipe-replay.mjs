// Replays recorded touches (test/fixtures/swipe-feel, made with
// tools/touch-log) through the page's own swipe scripts, the ones that
// decide: swipe.js, spring.js, sidebar-swipe.js, tab-swipe.js and
// preview-swipe.js, all at once in one made-up page, as the phone has them.
// Each recording starts on a screen; the touches play at their recorded
// times, the spring runs to rest, and the screen it ends on is read back.
//
// Used by test/gestures/swipe-replay.test.mjs and tools/swipe-tune.mjs, which can
// swap any tokens.css number to see what it would change.

import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { readMotionMs, readMotionNumber } from './motion.mjs';

const ROOT = new URL('../../', import.meta.url);
const SCRIPTS = ['spring.js', 'swipe.js', 'sidebar-swipe.js', 'tab-swipe.js', 'preview-swipe.js'];
export const FIXTURE_DIR = new URL('test/fixtures/swipe-feel/', ROOT);
const FRAME_MS = 1000 / 60;
// Long enough for any spring or settle to finish.
const MAX_FRAMES = 600;

// Where a swipe can go from each screen, and what the move is called.
export const GESTURES = [
  { name: 'sidebar open', from: 'lyrics', to: 'sidebar' },
  { name: 'rhymes open', from: 'lyrics', to: 'rhymes' },
  { name: 'rhymes back', from: 'rhymes', to: 'lyrics' },
  { name: 'sidebar shut', from: 'sidebar', to: 'lyrics' },
  { name: 'list back', from: 'list', to: 'lyrics' },
  { name: 'version back', from: 'version', to: 'list' },
];

export function loadSources(root = ROOT) {
  return SCRIPTS.map(name => readFileSync(new URL(name, root), 'utf8'));
}

export function loadRecordings(dir = FIXTURE_DIR) {
  return readdirSync(dir).filter(name => name.endsWith('.json')).sort()
    .map(name => ({ file: name, ...JSON.parse(readFileSync(new URL(name, dir), 'utf8')) }));
}

// A recording is "meant" when the person meant to go somewhere, and an
// "accident" when the touch should have left the screen as it was: a scroll,
// a tap, a reach, a twitch, or a swipe started and taken back.
export function labelOf(recording) {
  if (recording.kind) return recording.kind;
  return recording.meant === recording.start ? 'accident' : 'meant';
}

// The rows of the count a recording belongs to: a meant one only to the move
// it meant; an accident to every move that could fire from its screen.
export function gesturesOf(recording) {
  if (labelOf(recording) === 'meant') {
    return GESTURES.filter(g => g.from === recording.start && g.to === recording.meant);
  }
  return GESTURES.filter(g => g.from === recording.start);
}

class FakeClassList {
  constructor(names = []) {
    this.names = new Set(names);
  }

  add(...names) {
    for (const name of names) this.names.add(name);
  }

  remove(...names) {
    for (const name of names) this.names.delete(name);
  }

  contains(name) {
    return this.names.has(name);
  }

  [Symbol.iterator]() {
    return this.names[Symbol.iterator]();
  }
}

class FakeStyle {
  setProperty(name, value) {
    this[name] = value;
  }

  removeProperty(name) {
    delete this[name];
  }
}

// An element with just what the swipe scripts read: classes, style, size,
// its parent, and closest() for a plain .class or #id.
function makeElement({ id = '', classes = [], width = 0, parent = null } = {}) {
  const el = {
    id, style: new FakeStyle(), classList: new FakeClassList(classes), offsetWidth: width,
    scrollWidth: 0, clientWidth: 0, parentElement: parent,
    contains(node) {
      for (let at = node; at; at = at.parentElement) if (at === el) return true;
      return false;
    },
    matches(selector) {
      return selector.startsWith('#') ? el.id === selector.slice(1) : el.classList.contains(selector.slice(1));
    },
    closest(selector) {
      for (let at = el; at; at = at.parentElement) if (at.matches(selector)) return at;
      return null;
    },
  };
  return el;
}

// The phone's page, as far as the swipes see it: the sidebar and its scrim
// outside .main; inside it the lyrics (with the rhymes chip and the textarea),
// the rhymes, and the side panel. An old version's preview shows in the
// lyrics panel.
function makePage({ width, sidebarWidth, start }) {
  const body = makeElement({ classes: [] });
  const sidebar = makeElement({ id: 'sidebar', width: sidebarWidth, parent: body });
  const sidebarRow = makeElement({ classes: ['lyrics-list-items'], parent: sidebar });
  const scrim = makeElement({ id: 'sidebar-scrim', parent: body });
  const main = makeElement({ classes: ['main'], width, parent: body });
  const dim = makeElement({ classes: ['swipe-dim'], parent: main });
  const lyricsPanel = makeElement({ classes: ['lyrics-panel'], width, parent: main });
  const chip = makeElement({ id: 'rhymes-chip', classes: ['rhymes-chip'], parent: lyricsPanel });
  const textarea = makeElement({ id: 'lyrics', parent: lyricsPanel });
  textarea.selectionStart = 0;
  textarea.selectionEnd = 0;
  const preview = makeElement({ id: 'page-preview', classes: ['page-preview'], parent: lyricsPanel });
  const rhymesPanel = makeElement({ classes: ['rhymes-panel'], width, parent: main });
  const rhymeWord = makeElement({ classes: ['rhyme-word'], parent: rhymesPanel });
  const sidePanel = makeElement({ classes: ['side-panel'], width, parent: main });
  const historyRow = makeElement({ classes: ['history-row'], parent: sidePanel });
  const bottomNav = makeElement({ classes: ['bottom-nav'], parent: body });
  const byId = { sidebar, 'sidebar-scrim': scrim, lyrics: textarea, 'page-preview': preview, 'rhymes-chip': chip };
  const bySelector = {
    '.main': main, '.swipe-dim': dim, '.lyrics-panel': lyricsPanel, '.rhymes-panel': rhymesPanel,
    '.rhymes-chip': chip, '.bottom-nav': bottomNav, '.side-panel': sidePanel,
  };
  // Where a finger lands on each screen. A recording that named the rhymes
  // chip starts on it.
  const targetFor = recording => {
    if (start === 'sidebar') return sidebarRow;
    if (start === 'rhymes') return rhymeWord;
    if (start === 'list') return historyRow;
    if (start === 'version') return preview;
    return /rhymes-chip/.test(recording.target || '') ? chip : textarea;
  };
  return { body, main, sidebar, scrim, byId, bySelector, targetFor };
}

function touchEvent(x, y, timeStamp, target, type) {
  const touch = { clientX: x, clientY: y };
  return {
    touches: type === 'touchend' ? [] : [touch], changedTouches: [touch], timeStamp, target,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
}

// Plays one recording and returns the screen it ends on, and whether the
// page stopped the touches scrolling (a swipe took them).
//   sources: the scripts' text (loadSources), so a tool can try others.
//   tokens: tokens.css numbers to use instead, by name.
export function replay(recording, { sources = loadSources(), tokens = {} } = {}) {
  const { viewport } = recording;
  const width = viewport ? viewport.width : 430;
  const sidebarWidth = recording.sidebarWidth || 320;
  const start = recording.start;
  const page = makePage({ width, sidebarWidth, start });
  const state = {
    sidebarOpen: start === 'sidebar',
    tab: start === 'rhymes' ? 'rhymes' : 'lyrics',
    sidePanelOpen: start === 'list' || start === 'version',
    previewOpen: start === 'version',
  };
  if (state.tab === 'rhymes') page.main.classList.add('show-rhymes');
  if (state.sidePanelOpen) page.main.classList.add('has-side-panel');

  const clock = { now: 0, frames: [], timers: [] };
  const handlers = { touchstart: [], touchmove: [], touchend: [], touchcancel: [] };
  const number = token => (token in tokens ? tokens[token] : readMotionNumber(token));
  const ms = token => (token in tokens ? tokens[token] : readMotionMs(token));
  const context = {
    document: {
      body: page.body,
      getElementById: id => page.byId[id] || null,
      querySelector: selector => page.bySelector[selector] || null,
      addEventListener: (type, handler) => {
        if (handlers[type]) handlers[type].push(handler);
      },
    },
    getComputedStyle: () => ({ overflowX: 'visible' }),
    requestAnimationFrame: callback => {
      clock.frames.push(callback);
      return clock.frames.length;
    },
    cancelAnimationFrame: id => {
      clock.frames[id - 1] = null;
    },
    setTimeout: (run, delay) => {
      clock.timers.push({ due: clock.now + (delay || 0), run });
      return clock.timers.length;
    },
    clearTimeout: id => {
      if (id) clock.timers[id - 1] = null;
    },
    queueMicrotask: run => context.setTimeout(run, 0),
    performance: { now: () => clock.now },
    readMotionNumber: number,
    readMotionMs: ms,
    isMotionReduced: () => false,
    isMobileView: () => true,
    isSidewaysView: () => false,
    isHubShowing: () => false,
    isCoachTourOpen: () => false,
    Sidebar: {
      isOpen: () => state.sidebarOpen,
      isDocked: () => false,
      show: () => {
        state.sidebarOpen = true;
      },
      hide: () => {
        state.sidebarOpen = false;
      },
    },
    switchMobileTab: tab => {
      state.tab = tab;
      if (tab === 'rhymes') page.main.classList.add('show-rhymes');
      else page.main.classList.remove('show-rhymes');
    },
    PagePreview: {
      isOpen: () => state.previewOpen,
      close: () => {
        state.previewOpen = false;
      },
    },
    SidePanel: {
      isOpen: () => state.sidePanelOpen,
      close: () => {
        state.sidePanelOpen = false;
        page.main.classList.remove('has-side-panel');
      },
    },
  };
  context.window = context;
  vm.createContext(context);
  for (const source of sources) vm.runInContext(source, context);

  const target = page.targetFor(recording);
  const fire = (type, x, y, t) => {
    clock.now = t;
    const event = touchEvent(x, y, t, target, type);
    for (const handler of handlers[type]) handler(event);
    return event.defaultPrevented;
  };
  let isTaken = fire('touchstart', recording.startX, recording.startY, 0);
  for (const move of recording.moves) isTaken = fire('touchmove', move.x, move.y, move.t) || isTaken;
  fire('touchend', recording.end.x, recording.end.y, recording.end.t);

  for (let i = 0; i < MAX_FRAMES; i++) {
    const frames = clock.frames.filter(Boolean);
    const timers = clock.timers.filter(Boolean);
    if (!frames.length && !timers.length) break;
    clock.now += FRAME_MS;
    clock.frames = [];
    for (const callback of frames) callback(clock.now);
    for (const [index, timer] of clock.timers.entries()) {
      if (timer && timer.due <= clock.now) {
        clock.timers[index] = null;
        timer.run();
      }
    }
  }
  return { screen: screenOf(state), isTaken };
}

function screenOf(state) {
  if (state.sidebarOpen) return 'sidebar';
  if (state.previewOpen) return 'version';
  if (state.sidePanelOpen) return 'list';
  return state.tab;
}

// Every recording (skipped takes left out) replayed, with its label and
// where it ended.
export function replayAll(recordings, options) {
  return recordings.filter(recording => !recording.skip).map(recording => {
    const { screen, isTaken } = replay(recording, options);
    return { recording, label: labelOf(recording), screen, isTaken };
  });
}

// The four counts for each move: meant and opened, meant and missed,
// accident and opened, accident and stayed shut. An accident "opened" a move
// when it ended where that move goes.
export function countByGesture(results) {
  return GESTURES.map(gesture => {
    const row = { gesture: gesture.name, meantOpened: [], meantMissed: [], accidentOpened: [], accidentShut: [] };
    for (const result of results) {
      if (!gesturesOf(result.recording).includes(gesture)) continue;
      const isOpened = result.screen === gesture.to;
      const file = result.recording.file;
      if (result.label === 'meant') (isOpened ? row.meantOpened : row.meantMissed).push(file);
      else (isOpened ? row.accidentOpened : row.accidentShut).push(file);
    }
    return row;
  });
}

// The counts as a small table, with the names of the ones that went wrong.
export function formatCounts(rows) {
  const lines = ['move           meant+opened  meant+missed  accident+opened  accident+shut'];
  for (const row of rows) {
    const cells = [row.meantOpened, row.meantMissed, row.accidentOpened, row.accidentShut].map(list => list.length);
    if (cells.every(count => count === 0)) {
      lines.push(`${row.gesture.padEnd(15)}(no recordings yet)`);
      continue;
    }
    lines.push(`${row.gesture.padEnd(15)}${String(cells[0]).padStart(12)}${String(cells[1]).padStart(14)}`
      + `${String(cells[2]).padStart(17)}${String(cells[3]).padStart(15)}`);
    if (row.meantMissed.length) lines.push(`  missed: ${row.meantMissed.join(', ')}`);
    if (row.accidentOpened.length) lines.push(`  opened by accident: ${row.accidentOpened.join(', ')}`);
  }
  return lines.join('\n');
}
