// ── Constants ──
const DEBOUNCE_DELAY_MS = 150;
// A tapped line this close to the top or bottom of the writing, as a share
// of what shows, is brought to the middle.
const EDGE_ZONE_TOP = 0.2;
const EDGE_ZONE_BOTTOM = 0.25;
// How long after a tap the keyboard may still be rising on a phone; a resize
// in that time centres the tapped line again in the room that is left.
const KEYBOARD_SETTLE_MS = 1000;
const LOOKUP_FOUND = 'rhymes';
const LOOKUP_NO_RHYMES = 'no_rhymes';
const LOOKUP_NOT_IN_DICTIONARY = 'not_in_dictionary';
const POLL_INTERVAL_MS = 300;
const PASTE_DELAY_MS = 0;
const MIN_WORD_LENGTH = 2;
// A pixel of slack: zoomed pages report fractional heights, and a page scrolled
// to its end can still read as a hair short of it.
const EDITOR_FADE_SLACK_PX = 1;
// How many screens of blank page can be scrolled past the last line.
const EDITOR_OVERSCROLL_PAGES = 3;
// A group opens on its best words and keeps the rest behind "+N more".
const INITIAL_RESULTS_PER_GROUP = 30;
const BURIED_TIER = 'buried';
const BURIED_SECTION_LABEL = 'Names and rare words';
const MAX_GUTTER_LINES = 2000;
const MIN_PANEL_WIDTH = 200;
const MAX_PANEL_WIDTH = 1400;
const SCROLL_THROTTLE_MS = 16;
// The rhyme buckets are filled in slices short enough that typing and
// scrolling never wait on them; the clock is read every batch of words.
const INDEX_SLICE_MS = 8;
const INDEX_BATCH_WORDS = 250;
const RHYME_DATA_ERROR_MESSAGE = 'Failed to load dictionary';
const RHYME_SORT_STORAGE_KEY = 'rhymeSort';
const DEFAULT_RHYME_SORT = 'closest';
// The margin widths the lyrics sheet eases; see --sheet-scheme in styles.css.
const SHEET_WIDTH_PROPERTY_PREFIX = '--sheet-';
const RANDOM_RHYME_SORT = 'random';
const RANDOM_SORT_LABEL = 'Random';
const RESHUFFLE_LABEL = 'Shuffle again';
const RESHUFFLE_ACCESSIBLE_LABEL = 'Random, shuffle again';
const RESORTED_CLASS = 'is-resorted';
const SORT_BUTTON_LABEL = 'Sort rhymes';
const SORT_MENU_MOVE_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End']);
// Browsers keep these files for 30 days (see _headers), so a changed file only
// reaches a returning visitor under a new URL. Bump its version on every edit.
const DATA_URLS = {
  dictionary: 'cmudict.json?v=2',
  englishWords: 'english-words.json?v=3',
  nameWords: 'name-words.json?v=1',
  crudeWords: 'crude-words.json?v=1',
  blocklist: 'blocklist.json?v=2'
};

const RHYME_TYPES = RhymeCore.RHYME_TYPES;

// ── State ──
// Null until cmudict.json has loaded, which is how the code below tells
// whether rhyme data is available yet.
let rhymeIndex = null;
let englishWords = null;
// Word -> position in english-words.json, which is ordered commonest first.
// Null until that list lands; rhyme ranking falls back to word length.
let wordRanks = null;
// The same list in its own order, for the spelling hint. Null until it lands.
let rankedEnglishWords = null;
// Words English only spells capitalized ("wayne", "spain"), which the panel
// lists last. Null until name-words.json lands; nothing is buried as a name
// until then.
let nameWords = null;
// Swear and sex words, listed last like names so no group opens on one.
// Null until crude-words.json lands.
let crudeWords = null;
// English-only filtering is always on. Its button was removed from the UI,
// so this is state rather than a constant only because setEnglishOnly()
// keeps it reachable for a settings page.
let englishOnly = true;
// How each rhyme group is ordered. Set from storage once the DOM refs exist.
let rhymeSort = DEFAULT_RHYME_SORT;
// Part of Random's seed; pressing Random again bumps it for a fresh order.
let rhymeShuffleCount = 0;
// Syllable counts and rhyme letters are what the app is for, so they start on.
// Only a writer who has switched one off this session keeps it off.
let syllablesVisible = sessionStorage.getItem('syllablesVisible') !== '0';
let rhymeSchemeVisible = sessionStorage.getItem('rhymeSchemeVisible') !== '0';
let internalRhymesVisible = sessionStorage.getItem('internalRhymesVisible') === '1';
let blocklist = null;
// The word typed in the panel's lookup box, while it holds one, and its
// timers. Up here because a page switch can empty the box before the
// lookup code further down has run.
let lookedUpWord = '';
let lookupTimer = null;
let lookupCountTimer = null;
let lastCountedLookup = '';
let debounceTimer = null;
let lastTextValue = '';
let lastMeasuredWidth = 0;
let lastEditorSizeKey = null;

// ── DOM references ──
const textareaEl = document.getElementById('lyrics');
const gutterEl = document.getElementById('syllable-gutter');
const toggleBtn = document.getElementById('syllable-toggle');
const statusEl = document.getElementById('status');
const selectedWordEl = document.getElementById('selected-word');
const resultsEl = document.getElementById('rhyme-results');
const resizeHandleEl = document.getElementById('resize-handle');
const rhymesPanelEl = document.getElementById('rhymes-panel');
const sidePanelEl = document.getElementById('side-panel');
const highlightEl = document.getElementById('lyrics-highlight');
const mobileTabsEl = document.getElementById('mobile-tabs');
const mainEl = document.querySelector('.main');
const selectedContextEl = document.getElementById('selected-context');
const lookupFormEl = document.getElementById('rhyme-lookup-form');
const lookupInputEl = document.getElementById('rhyme-lookup');
const wordBarEl = document.querySelector('.selected-word-bar');
const rhymeSchemeGutterEl = document.getElementById('rhyme-scheme-gutter');
const rhymeSchemeToggleEl = document.getElementById('rhyme-scheme-toggle');
const internalRhymeToggleEl = document.getElementById('internal-rhyme-toggle');
const lyricsAreaEl = document.querySelector('.lyrics-area');
const tabRhymeWordEl = document.getElementById('tab-rhyme-word');
const bottomNavEl = document.getElementById('bottom-nav');
const notebookBtn = document.getElementById('notebook-btn');
const createBtn = document.getElementById('create-btn');
// On a phone the bar holds two kinds of thing: switches for what the page
// shows (Syllables, Rhyme Scheme, Internal Rhymes), as icons in one capsule,
// and places to go (Notebook, Create), as plain icons beside it.
const barSwitchesEl = document.getElementById('bar-switches');
const barPlacesEl = document.getElementById('bar-places');
const headerEl = document.querySelector('header');
const headerRightEl = document.querySelector('.header-right');
const headerActionsEl = document.querySelector('.header-actions');
const lyricSwitchesEl = document.getElementById('lyric-switches');
// The bar under the lyrics (desktop) holds Share and the page's own buttons
// too, which sit in the title row on phones. Invite keeps the lyrics' corner.
const lyricBarActionsEl = document.getElementById('lyric-bar-actions');
const panelHeaderEl = document.querySelector('.panel-header');
const presenceHeaderEl = document.getElementById('presence-header');
const barActionEls = ['share-btn', 'page-actions']
  .map(id => document.getElementById(id));
const userAreaEl = document.getElementById('user-area');
const rhymeSortEl = document.getElementById('rhyme-sort');
const rhymeSortBtn = document.getElementById('rhyme-sort-btn');
const rhymeSortMenuEl = document.getElementById('rhyme-sort-menu');
const randomSortOptionEl = rhymeSortMenuEl.querySelector('[data-order="random"]');

// ── Restore session state ──

// A switch flipping plays the light tap the system's own switches play.
function tapSwitch() {
  window.AppHaptics.tap();
}

// Readied as the finger touches, the tap plays the moment the click lands.
// (The bar's switches are readied by switch-name-hold.js.)
function readyTap() {
  window.AppHaptics.prepareTap();
}

// The bar's two places, the sidebar and a new page, tap the same way, so
// every button in the bar answers the finger alike.
for (const placeBtn of [notebookBtn, createBtn]) {
  placeBtn.addEventListener('pointerdown', readyTap);
  placeBtn.addEventListener('click', tapSwitch);
}

// aria-pressed is what tells a screen reader the switch is on; the class is
// only how it looks.
function setToggleState(button, isOn) {
  button.classList.toggle('active', isOn);
  button.setAttribute('aria-pressed', isOn ? 'true' : 'false');
}

setToggleState(toggleBtn, syllablesVisible);
setToggleState(rhymeSchemeToggleEl, rhymeSchemeVisible);
setToggleState(internalRhymeToggleEl, internalRhymesVisible);
gutterEl.classList.toggle('visible', syllablesVisible);
rhymeSchemeGutterEl.classList.toggle('visible', rhymeSchemeVisible);

// ── Dictionary loading ──

// cmudict.json is several megabytes, so it is fetched on the first sign that a
// writer wants rhymes rather than at startup. Every reader of `rhymeIndex`
// already tolerates a null, and onRhymeDataReady() re-renders what was waiting.
let rhymeDataPromise = null;
const RHYME_DATA_RETRY_MS = 10000;

function ensureRhymeData() {
  if (rhymeDataPromise) return rhymeDataPromise;

  // Lookups made before the list lands come back unfiltered, so redo the last
  // one once it is in. It only refines results, so it never gates them.
  loadEnglishWords().then(refreshCurrentResults).catch(function onEnglishWordsError(err) {
    console.error(err);
  });
  // Names only reorder results, so they arrive on the same terms.
  loadNameWords().then(refreshCurrentResults).catch(function onNameWordsError(err) {
    console.error(err);
  });
  loadCrudeWords().then(refreshCurrentResults).catch(function onCrudeWordsError(err) {
    console.error(err);
  });

  // The blocklist gates rhyme results, so it is required alongside the
  // dictionary rather than after it.
  rhymeDataPromise = Promise.all([loadDictionary(), loadBlocklist()])
    .then(onRhymeDataReady)
    .catch(onRhymeDataError);

  return rhymeDataPromise;
}

// Settles once the rhymes are drawn or have failed, or at once when nothing
// has asked for them. The splash (splash.js) waits on it.
function rhymeDataSettled() {
  return rhymeDataPromise || Promise.resolve();
}

function onRhymeDataReady() {
  statusEl.textContent = '';
  updateGutters();
  refreshCurrentResults();
  // Internal marks may have been waiting on the dictionary; the text itself
  // has not changed, so renderHighlight() needs telling it is dirty anyway.
  invalidateInternalRhymeMarks();
  renderHighlight();
  redrawPreview();
}

// Clearing the promise lets the next interaction retry. It is also asked for
// again by itself: the writer has no other way to know the rhymes are missing.
function onRhymeDataError(err) {
  rhymeDataPromise = null;
  statusEl.textContent = RHYME_DATA_ERROR_MESSAGE;
  console.error(err);
  setTimeout(ensureRhymeData, RHYME_DATA_RETRY_MS);
  window.addEventListener('online', ensureRhymeData, { once: true });
}

async function loadDictionary() {
  const resp = await fetch(DATA_URLS.dictionary);
  if (!resp.ok) throw new Error('loadDictionary: failed to fetch cmudict.json');
  rhymeIndex = RhymeCore.createRhymeIndex(await resp.json());
  indexRhymesInSlices();
}

// The gutters read pronunciations, which are there from the start. Rhymes wait
// for the last slice, which then draws whatever word is picked.
function indexRhymesInSlices() {
  const deadline = performance.now() + INDEX_SLICE_MS;
  while (performance.now() < deadline) {
    if (RhymeCore.indexMoreWords(rhymeIndex, INDEX_BATCH_WORDS)) {
      refreshCurrentResults();
      return;
    }
  }
  setTimeout(indexRhymesInSlices, 0);
}

// A search before then would finish the index in one go and freeze the page,
// so callers show the pending message instead.
function canSearchRhymes() {
  return rhymeIndex !== null && RhymeCore.isRhymeIndexComplete(rhymeIndex);
}

// ── Rhyme search ──

function findRhymes(targetWord) {
  if (typeof targetWord !== 'string') return null;
  // Fail closed: without the blocklist, results would render unfiltered.
  if (!blocklist) return null;
  // Fail closed the same way while the index is still loading.
  if (!rhymeIndex) return null;
  const filters = {
    englishWords: englishOnly ? englishWords : null,
    blocklist: blocklist,
    wordRanks: wordRanks
  };
  const results = RhymeCore.findRhymes(rhymeIndex, RhymeCore.normalizeWord(targetWord), filters);
  if (!results) return null;
  // Each group becomes { word, tier } entries, common words first and names
  // and rare words last.
  for (const { key } of RHYME_TYPES) {
    results[key] = RhymeCore.tierRhymeWords(results[key], wordRanks, nameWords, crudeWords);
  }
  return results;
}

// ── Results rendering ──

// Every chip looks the same, so no word is pushed as the one to reach for.
// A real button, so Tab and screen readers reach it like any other.
function buildChipsHtml(key, entries, extraClass = '') {
  return entries.map(function toChip(entry) {
    return `<button type="button" class="rhyme-word color-${key}${extraClass}">${entry.word}</button>`;
  }).join('');
}

// The folded words come last under their own heading, dimmed, so "+N more"
// can open everything without the junk mixing in with the usable words.
function buildBuriedSectionHtml(key, buried) {
  if (buried.length === 0) return '';
  const label = `<div class="buried-label">${BURIED_SECTION_LABEL}</div>`;
  return label + buildChipsHtml(key, buried, ' is-buried');
}

// Names and rare words are folded away until asked for. A group of nothing
// else shows them outright rather than an empty list with a button. Kept
// here, not in rhyme-core.js, so a stale cached copy of that file can't break it.
function splitBuriedEntries(entries) {
  const shown = entries.filter(({ tier }) => tier !== BURIED_TIER);
  const buried = entries.filter(({ tier }) => tier === BURIED_TIER);
  if (shown.length === 0) return { shown: buried, buried: [] };
  return { shown, buried };
}

function buildGroupBodyHtml(key, entries) {
  if (entries.length === 0) return '<span class="no-rhymes">No rhymes found</span>';

  const { shown, buried } = splitBuriedEntries(entries);
  const first = shown.slice(0, INITIAL_RESULTS_PER_GROUP);
  let html = buildChipsHtml(key, first);
  // The rest waits behind one more chip, faded, so the list reads as going on.
  const restCount = entries.length - first.length;
  if (restCount > 0) {
    html += `<button class="show-more-btn" type="button" data-type="${key}">+${restCount} more</button>`;
  }
  return html;
}

const STRENGTH_DOTS = 5;

// How tight the group's rhymes are, as filled dots out of five. The name
// says the same to a screen reader, so the dots are hidden from it.
function strengthDotsHtml(key, filled) {
  const dots = Array.from({ length: STRENGTH_DOTS },
    (_, index) => `<span class="dot ${index < filled ? `dot-${key}` : 'dot-unfilled'}"></span>`);
  return `<span class="strength" aria-hidden="true">${dots.join('')}</span>`;
}

// Groups render as headers only. Filling every body up front put thousands of
// chips in the panel — five of the six groups invisible behind a collapsed
// header — which is what made the panel paint its way down the screen on open.
// A body is filled the first time its group is opened; see populateGroupBody().
function buildGroupHtml(key, name, desc, words, dots) {
  console.assert(typeof key === 'string', 'buildGroupHtml: key must be a string');
  console.assert(typeof name === 'string', 'buildGroupHtml: name must be a string');
  console.assert(Array.isArray(words), 'buildGroupHtml: words must be an array');

  return `<div class="rhyme-group" data-type="${key}">
    <button type="button" class="rhyme-group-header" aria-expanded="false">
      <span class="name">
        ${strengthDotsHtml(key, dots)}
        ${name}
      </span>
      <span class="header-right">
        <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg>
      </span>
    </button>
    <div class="rhyme-group-fold">
      <div class="description">${desc}</div>
      <div class="rhyme-group-body"></div>
    </div>
  </div>`;
}

function populateGroupBody(group) {
  if (group.dataset.populated === '1') return;

  const words = currentResults ? currentResults[group.dataset.type] : null;
  const body = group.querySelector('.rhyme-group-body');
  if (!body) return;

  body.innerHTML = buildGroupBodyHtml(group.dataset.type, words || []);
  group.dataset.populated = '1';
}

// The groups the writer has opened, by type, kept from word to word. The
// strongest group with any words always opens as well, so a picked word shows
// rhymes rather than a menu of headers. A redraw of the word already shown
// keeps exactly what was open, so groups the writer folded stay folded.
let openRhymeTypes = new Set();

function listOpenTypes(keys, isRedraw) {
  return keys.filter((key, i) => (i === 0 && !isRedraw) || openRhymeTypes.has(key));
}

function openGroups(openKeys) {
  for (const key of openKeys) {
    const group = resultsEl.querySelector(`.rhyme-group[data-type="${key}"]`);
    if (!group) continue;
    populateGroupBody(group);
    setGroupOpen(group, true);
  }
}

function setGroupOpen(group, isOpen) {
  group.classList.toggle('open', isOpen);
  const header = group.querySelector('.rhyme-group-header');
  if (header) header.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function rememberOpenGroups() {
  const open = resultsEl.querySelectorAll('.rhyme-group.open');
  openRhymeTypes = new Set(Array.from(open, (group) => group.dataset.type));
}

// A click folds a group the iOS way (slideFold() in motion.js): the groups
// below glide up over its rows, or down off them, while a cover after the
// last group hides what they uncover. Opening a word does not slide, since
// only the click asked for it. The names differ from storage.js's, which
// shares this global scope.
const GROUP_FOLDING_CLASS = 'is-folding';
const GROUPS_SLIDING_CLASS = 'is-sliding';
const FOLD_COVER_CLASS = 'fold-cover';
const GROUP_DRAWER_CLASS = 'is-drawer';
let stopGroupSlide = null;

function stopGroupRoll() {
  if (stopGroupSlide) stopGroupSlide();
}

// A folding group keeps its rows shown until the groups below have covered
// them; the clean-up then lets it close up, with nothing left to see move.
// The last group has no group below it to see move, only the cover, so its
// rows slide instead (slidesRows): up under its own header to fold, down
// from under it to open.
function playGroupRoll(group, height, isOpening, slidesRows = false) {
  if (!isOpening) group.classList.add(GROUP_FOLDING_CLASS);
  const overshoot = isOpening ? 0 : foldOvershoot(height);
  const items = [];
  const fold = slidesRows && group.querySelector('.rhyme-group-fold');
  if (fold) {
    group.classList.add(GROUP_DRAWER_CLASS);
    // The rows move and the fold around them stays put, to clip them.
    for (const row of fold.children) items.push({ el: row, distance: height });
  }
  for (let el = group.nextElementSibling; el; el = el.nextElementSibling) items.push({ el, distance: height });
  const cover = document.createElement('div');
  cover.className = FOLD_COVER_CLASS;
  cover.style.height = `${height}px`;
  resultsEl.appendChild(cover);
  items.push({ el: cover, distance: height });
  resultsEl.classList.add(GROUPS_SLIDING_CLASS);
  const stop = slideFold({
    items,
    isOpening,
    done: () => {
      group.classList.remove(GROUP_FOLDING_CLASS, GROUP_DRAWER_CLASS);
      cover.remove();
      resultsEl.classList.remove(GROUPS_SLIDING_CLASS);
      if (stopGroupSlide === stop) stopGroupSlide = null;
    },
  });
  stopGroupSlide = stop;
  if (overshoot > 0) followFoldScroll(cover, height, overshoot);
}

// How far past the shorter list's end the list is scrolled, once a fold of
// this height closes. Folding the last group, read to its end, always is.
function foldOvershoot(height) {
  const endAfter = resultsEl.scrollHeight - height - resultsEl.clientHeight;
  return Math.max(0, resultsEl.scrollTop - endAfter);
}

// Left alone, the browser pulls the scroll back in one jump when the rows
// close, after the slide. Instead the list scrolls back along with it, frame
// by frame, as far as the cover has risen.
function followFoldScroll(cover, height, overshoot) {
  const start = resultsEl.scrollTop;
  requestAnimationFrame(function step() {
    if (!cover.isConnected) return;
    const transform = getComputedStyle(cover).transform;
    const risen = transform === 'none' ? 0 : -new DOMMatrixReadOnly(transform).m42;
    resultsEl.scrollTop = start - overshoot * (risen / height);
    requestAnimationFrame(step);
  });
}

// The group is measured while it shows: after opening, or before folding.
function rollGroup(group, isOpening) {
  stopGroupRoll();
  const fold = group.querySelector('.rhyme-group-fold');
  if (isOpening) setGroupOpen(group, true);
  const height = fold && !isMotionReduced() ? fold.offsetHeight : 0;
  if (!isOpening) setGroupOpen(group, false);
  if (height > 0) playGroupRoll(group, height, isOpening, !group.nextElementSibling);
}

// Show all opens the rest of a group the way the group itself opens: the
// groups below slide down off the new words, on the same length and curve.
function showAllWords(showMoreBtn, restHtml) {
  stopGroupRoll();
  const group = showMoreBtn.closest('.rhyme-group');
  const fold = group && group.querySelector('.rhyme-group-fold');
  const before = fold ? fold.offsetHeight : 0;
  showMoreBtn.insertAdjacentHTML('beforebegin', restHtml);
  showMoreBtn.remove();
  const grown = fold && !isMotionReduced() ? fold.offsetHeight - before : 0;
  if (grown > 0) playGroupRoll(group, grown, true);
}

// The closed panel's chip (rhymes-close.js) names the word the panel holds
// and how many perfect rhymes it has, so it keeps up while the panel is shut.
const WORD_SHOWN_EVENT = 'rhymes-word-shown';

function announceShownWord(word, status, perfectCount = null) {
  document.dispatchEvent(new CustomEvent(WORD_SHOWN_EVENT, {
    detail: { word, status, perfectCount }
  }));
}

function renderResults(word, results) {
  // A slide still running would leave the redrawn list mid-slide.
  stopGroupRoll();
  if (typeof word !== 'string') return;
  selectedWordEl.textContent = word;
  // The tab names the word it is holding, so the rhymes are visibly one tap
  // away without anything switching underneath the writer.
  tabRhymeWordEl.textContent = word;
  if (results) announceShownWord(word, 'ready', results.perfect.length);
  else announceShownWord(word, 'missing');
  // Only a sort change fades the chips in; setRhymeSort() adds this back.
  resultsEl.classList.remove(RESORTED_CLASS);
  // The same word comes back often without anyone asking: a swipe back to
  // Rhymes ends with a lift on the editor, which picks the caret's word again.
  // Its groups are on screen, so they say what the writer left open.
  const isRedraw = word === baseWord && resultsEl.querySelector('.rhyme-group') !== null;
  if (isRedraw) rememberOpenGroups();
  baseWord = word;
  baseResults = results;
  currentResults = sortRhymeResults(word, results);

  if (!results) {
    // A made-up word is fine in a song, so this says what to do, not that
    // the writer got something wrong. A likely slip gets the word it was
    // probably meant to be, one tap away; the lyric is left as typed.
    const hint = suggestRhymingSpelling(word);
    const advice = hint
      ? `<p>Did you mean <button type="button" class="rhyme-word spelling-hint" data-word="${hint}">${hint}</button>?</p>`
      : "<p>It's not in our word list. Made-up words are fine in a song. Check the spelling, or pick a real word that sounds close.</p>";
    resultsEl.innerHTML = '<div class="empty-state"><p class="empty-state-title">No rhymes for this one yet</p>'
      + advice + '</div>';
    return;
  }

  // A group with no words is left out: a row reading "0" only says so.
  const shown = RHYME_TYPES.filter(({ key }) => results[key].length > 0);
  if (shown.length === 0) {
    resultsEl.innerHTML = '<div class="empty-state">No rhymes for this word. Try a word near it in the line.</div>';
    return;
  }
  resultsEl.innerHTML = shown
    .map(({ key, plainName, plainDesc, dots }) => buildGroupHtml(key, plainName, plainDesc, results[key], dots))
    .join('');
  openGroups(listOpenTypes(shown.map(({ key }) => key), isRedraw));
}

// Null while the word lists load, or for a word with no close match. Words
// in the list are lowercase letters and apostrophes, so they go into the
// markup as they are. Also null when the phone kept an old rhyme-core.js
// from before the hint: a restored iPhone tab can mix saved old files with
// new ones, and the rhymes should still show.
function suggestRhymingSpelling(word) {
  if (!rhymeIndex || !blocklist || !rankedEnglishWords) return null;
  if (typeof RhymeCore.suggestSpelling !== 'function') return null;
  const typed = RhymeCore.normalizeWord(word);
  return RhymeCore.suggestSpelling(typed, rankedEnglishWords, function hasRhymes(candidate) {
    return !blocklist.has(candidate) && RhymeCore.hasRhymeEntry(rhymeIndex, candidate);
  });
}

function describeLookupResult(results) {
  if (!results) return LOOKUP_NOT_IN_DICTIONARY;
  const hasRhymes = RHYME_TYPES.some(({ key }) => results[key].length > 0);
  return hasRhymes ? LOOKUP_FOUND : LOOKUP_NO_RHYMES;
}

// The first-visit tour waits for this to know a word was picked by hand.
const RHYMES_PICKED_EVENT = 'rhymes-picked';

const lookupTrigger = RhymeLookupCount.createLookupCounter();

// A signed-in person's lookups also go to their own daily activity row, as
// one number when the page hides (functions/api/activity.js). Signed out,
// the count is dropped: there is no row to add it to.
function sendLookupCount(lookups) {
  if (!window.currentUser) return;
  fetch('/api/activity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lookups }),
    keepalive: true,
  }).catch(() => {});
}

const lookupTally = RhymeLookupCount.createLookupTally(sendLookupCount);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') lookupTally.flush();
});
window.addEventListener('pagehide', () => lookupTally.flush());

// The word goes along only when it came up empty: those are the dictionary's
// gaps. A tapped word that did rhyme stays on the device.
function trackRhymeLookup(word, results, trigger) {
  const result = describeLookupResult(results);
  const params = { result, trigger };
  if (result !== LOOKUP_FOUND) params.word = RhymeCore.normalizeWord(word);
  trackEvent('rhyme_lookup', params);
  lookupTally.add();
}

// ── Rhyme sort ──

function loadRhymeSort() {
  try {
    const stored = localStorage.getItem(RHYME_SORT_STORAGE_KEY);
    return RhymeCore.isRhymeSortOrder(stored) ? stored : DEFAULT_RHYME_SORT;
  } catch (err) {
    // Blocked storage (private mode, site data off) only costs the memory.
    return DEFAULT_RHYME_SORT;
  }
}

function saveRhymeSort(order) {
  try {
    localStorage.setItem(RHYME_SORT_STORAGE_KEY, order);
  } catch (err) {
    console.warn('saveRhymeSort: storage unavailable, order not remembered', err);
  }
}

// Random is seeded from the word, so re-rendering the same word (typing,
// re-tapping, a word list landing) keeps the order the writer is reading.
function sortRhymeResults(word, results) {
  if (!results) return null;
  const context = {
    ranks: wordRanks,
    seed: RhymeCore.rhymeShuffleSeed(word, rhymeShuffleCount)
  };
  const sorted = { ...results };
  for (const { key } of RHYME_TYPES) {
    sorted[key] = RhymeCore.sortRhymeEntries(results[key], rhymeSort, context);
  }
  return sorted;
}

function listSortOptions() {
  return Array.from(rhymeSortMenuEl.querySelectorAll('.rhyme-sort-option'));
}

// Once Random is on, its row offers what pressing it again does, since
// nothing else would tell a writer that it reshuffles.
function labelRandomOption() {
  const isRandom = rhymeSort === RANDOM_RHYME_SORT;
  randomSortOptionEl.textContent = isRandom ? RESHUFFLE_LABEL : RANDOM_SORT_LABEL;
  if (isRandom) {
    randomSortOptionEl.setAttribute('aria-label', RESHUFFLE_ACCESSIBLE_LABEL);
  } else {
    randomSortOptionEl.removeAttribute('aria-label');
  }
}

// The button is labelled with the current order, as the header's tools carry
// their names; its accessible name says what the button is for as well.
function updateSortButtons() {
  let chosenLabel = '';
  for (const option of listSortOptions()) {
    const isChosen = option.dataset.order === rhymeSort;
    option.setAttribute('aria-checked', isChosen ? 'true' : 'false');
    if (isChosen) chosenLabel = option.textContent;
  }
  if (rhymeSort === RANDOM_RHYME_SORT) chosenLabel = RANDOM_SORT_LABEL;
  labelRandomOption();
  rhymeSortBtn.setAttribute('aria-label', SORT_BUTTON_LABEL + ': ' + chosenLabel);
}

// Redraws the word already shown, never searching again. baseWord, not
// currentHighlightWord: after a chip swap the list stays on the word the
// writer started from.
function resortShownRhymes() {
  closeDefinition();
  rememberOpenGroups();
  renderResults(baseWord, baseResults);
  resultsEl.scrollTop = 0;
  resultsEl.classList.add(RESORTED_CLASS);
}

// Pressing the chosen order does nothing, except Random, which reshuffles.
function setRhymeSort(order) {
  const isReshuffle = order === RANDOM_RHYME_SORT && rhymeSort === RANDOM_RHYME_SORT;
  if (order === rhymeSort && !isReshuffle) return;
  if (isReshuffle) rhymeShuffleCount++;
  rhymeSort = order;
  saveRhymeSort(order);
  updateSortButtons();
  trackEvent('rhyme_sort_changed', { order, is_reshuffle: isReshuffle });
  if (describeLookupResult(baseResults) !== LOOKUP_FOUND) return;
  resortShownRhymes();
}

function isSortMenuOpen() {
  return !rhymeSortMenuEl.hidden;
}

// Opening lands on the chosen order, as a native select does.
function setSortMenuOpen(isOpen) {
  rhymeSortMenuEl.hidden = !isOpen;
  rhymeSortBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  if (!isOpen) return;
  const chosen = listSortOptions().find((option) => option.dataset.order === rhymeSort);
  if (chosen) chosen.focus();
}

function closeSortMenu() {
  setSortMenuOpen(false);
  rhymeSortBtn.focus();
}

// Arrow keys move through the options and wrap, as a menu's do.
function moveSortMenuFocus(key) {
  const options = listSortOptions();
  const current = options.indexOf(document.activeElement);
  const last = options.length - 1;
  const targets = {
    ArrowDown: current >= last ? 0 : current + 1,
    ArrowUp: current <= 0 ? last : current - 1,
    Home: 0,
    End: last
  };
  options[targets[key]].focus();
}

function handleSortMenuKey(event) {
  if (!isSortMenuOpen()) return;
  if (event.key === 'Escape') {
    closeSortMenu();
  } else if (event.key === 'Tab') {
    setSortMenuOpen(false);
  } else if (SORT_MENU_MOVE_KEYS.has(event.key)) {
    event.preventDefault();
    moveSortMenuFocus(event.key);
  }
}

function handleOutsideSortMenu(event) {
  if (!isSortMenuOpen() || rhymeSortEl.contains(event.target)) return;
  setSortMenuOpen(false);
}

rhymeSortBtn.addEventListener('click', function toggleSortMenu() {
  setSortMenuOpen(!isSortMenuOpen());
});

// Choosing closes the menu so the reordered chips are in view.
rhymeSortMenuEl.addEventListener('click', function handleSortChoice(event) {
  const option = event.target.closest('.rhyme-sort-option');
  if (!option || !RhymeCore.isRhymeSortOrder(option.dataset.order)) return;
  closeSortMenu();
  setRhymeSort(option.dataset.order);
});
rhymeSortEl.addEventListener('keydown', handleSortMenuKey);
document.addEventListener('pointerdown', handleOutsideSortMenu);

rhymeSort = loadRhymeSort();
updateSortButtons();

// ── Word highlight overlay ──

let currentHighlightWord = '';
let pickedBounds = null;
// Where an extension's tab adds its word when the caret sits on no word, such
// as a fresh line. Null means the word goes at the caret the writer left.
let insertCaret = null;
let highlightedText = '';
let currentResults = null;
// What renderResults() was last handed, before sorting, so a sort change can
// redraw the same word without searching again.
let baseWord = '';
let baseResults = null;

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

function escapeHtml(text) {
  console.assert(typeof text === 'string', 'escapeHtml: text must be a string');
  if (typeof text !== 'string') return '';
  return text.replace(/[&<>"]/g, function replaceChar(char) {
    return HTML_ESCAPES[char];
  });
}

// Only the clicked occurrence of the word is coloured, so its place in the
// text is kept as well as the word. Picking toggles classes rather than
// redrawing, so no word's colour transition is cut off.
function pickHighlightWord(word, bounds, isPointerPick) {
  console.assert(typeof word === 'string', 'pickHighlightWord: word must be a string');
  if (typeof word !== 'string') return;
  renderHighlight();
  currentHighlightWord = RhymeCore.normalizeWord(word);
  const isWholeWord = bounds !== null &&
    isWholeWordAt(highlightedText, bounds, currentHighlightWord);
  pickedBounds = isWholeWord ? bounds : null;
  markPickedWord();
  // Amber means "this word"; focus means "this sound" — a keyboard pick (the
  // caret moving while typing) must never trigger it, or the layer would wash
  // to faint ink on almost every keystroke-pause. See updateRhymeFocus().
  if (isPointerPick) updateRhymeFocus();
}

// { family, stanza } of the traced family, or null. Kept apart from the DOM
// because renderHighlight() redraws the spans of every line an edit touches.
let focusedMark = null;

// Picking a word with no family clears the focus, so clicking plain text is
// how the writer gets back to the resting layer.
function updateRhymeFocus() {
  const selector = pickedBounds ? '.lyric-word[data-start="' + pickedBounds.start + '"]' : null;
  const picked = selector ? highlightEl.querySelector(selector) : null;
  focusedMark = picked ? readMarkFocus(picked) : null;
  applyRhymeFocus();
}

// Families are numbered per stanza, so the stanza is matched too — family 0
// in the verse is an unrelated sound from family 0 in the chorus. The family
// number, not the colour class, since families 0 and 10 share a colour.
function applyRhymeFocus() {
  for (const el of highlightEl.querySelectorAll('.is-focus-mark')) {
    el.classList.remove('is-focus-mark');
  }
  if (!focusedMark) {
    delete highlightEl.dataset.focus;
    return;
  }
  highlightEl.dataset.focus = '';
  const selector = '[data-family="' + focusedMark.family + '"][data-stanza="' +
    focusedMark.stanza + '"]';
  for (const el of highlightEl.querySelectorAll(selector)) el.classList.add('is-focus-mark');
}

// Read straight off the span rather than recomputing marks a second time.
// Overflow marks have no family of their own to focus toward — every
// overflow word shares one number — so picking one behaves like picking a
// word with no family.
function readMarkFocus(wordEl) {
  const family = wordEl.dataset.family;
  if (family === undefined || Number(family) === RhymeCore.OVERFLOW_FAMILY) return null;
  return { family, stanza: wordEl.dataset.stanza };
}

function pickedBoundsForSelection(text, start, end) {
  let position = start;
  while (position < end && !WORD_CHAR.test(text[position])) position++;
  return wordBoundsAt(text, position);
}

function wordBoundsAt(text, offset) {
  let start = offset;
  let end = offset;
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start--;
  while (end < text.length && WORD_CHAR.test(text[end])) end++;
  if (end - start < MIN_WORD_LENGTH) return null;
  return { start: start, end: end };
}

// Set whenever the marks need recomputing without the text itself having
// changed — the toggle flipping, or the dictionary landing while it was on.
let internalRhymeMarksDirty = false;

function invalidateInternalRhymeMarks() {
  internalRhymeMarksDirty = true;
}

// Whether the last render drew any marks, so the wash fades in only when marks
// first appear, not on every keystroke that rebuilds the layer.
let hadInternalRhymeMarks = false;
const MARK_ARRIVE_CLASS = 'is-marks-arriving';
const MARK_ARRIVE_ANIMATION = 'mark-arrive';

function fadeInArrivingMarks(marks) {
  const hasMarks = marks !== null && marks.size > 0;
  if (hasMarks && !hadInternalRhymeMarks) highlightEl.classList.add(MARK_ARRIVE_CLASS);
  hadInternalRhymeMarks = hasMarks;
}

function endMarkArrival(event) {
  if (event.animationName !== MARK_ARRIVE_ANIMATION) return;
  highlightEl.classList.remove(MARK_ARRIVE_CLASS);
}

// The textarea's own letters are transparent, so this layer draws every one of
// them. It is rebuilt only when the text changes (or the marks need it);
// hovering and picking toggle classes on the word elements it holds.
//
// Each line is its own element, so an edit redraws only the lines it
// touched: on a long song, rebuilding every word on every key was most of
// what a key cost. The lines after the edit keep their elements and only
// have their offsets moved. Internal rhyme marks can change on any line
// when one line changes, so with marks on, or just turned off, it is all
// redrawn.
let drawnLines = [];
let drewMarks = false;

function renderHighlight() {
  const text = textareaEl.value;
  if (text === highlightedText && highlightEl.firstChild && !internalRhymeMarksDirty) return;
  const wasDirty = internalRhymeMarksDirty;
  internalRhymeMarksDirty = false;
  followTextEdit(text);
  const marks = buildInternalRhymeMarkMap(text);
  fadeInArrivingMarks(marks);
  const lines = text.split('\n');
  const canPatch = !marks && !drewMarks && !wasDirty && highlightEl.firstChild !== null
    && highlightEl.children.length === drawnLines.length;
  if (canPatch) redrawChangedLines(lines);
  else highlightEl.innerHTML = linesToHtml(lines, marks);
  drawnLines = lines;
  drewMarks = Boolean(marks);
  hoveredWordEl = null;
  markPickedWord();
  applyRhymeFocus();
}

// The lines the old and new text share at the top and at the bottom stay;
// only those between are swapped.
function redrawChangedLines(lines) {
  const old = drawnLines;
  let top = 0;
  const shared = Math.min(old.length, lines.length);
  while (top < shared && old[top] === lines[top]) top++;
  let bottom = 0;
  while (bottom < shared - top
    && old[old.length - 1 - bottom] === lines[lines.length - 1 - bottom]) bottom++;
  const rows = highlightEl.children;
  const after = rows[old.length - bottom] || null;
  for (let i = old.length - bottom - 1; i >= top; i--) rows[i].remove();
  let offset = lineStartOffset(lines, top);
  let html = '';
  for (let i = top; i < lines.length - bottom; i++) {
    html += lineToHtml(lines[i], offset, null);
    offset += lines[i].length + 1;
  }
  if (html) {
    if (after) after.insertAdjacentHTML('beforebegin', html);
    else highlightEl.insertAdjacentHTML('beforeend', html);
  }
  const shift = lines.join('\n').length - old.join('\n').length;
  if (shift === 0 || bottom === 0) return;
  for (let i = lines.length - bottom; i < lines.length; i++) {
    for (const word of rows[i].querySelectorAll('.lyric-word')) {
      word.dataset.start = String(Number(word.dataset.start) + shift);
    }
  }
}

function lineStartOffset(lines, index) {
  let offset = 0;
  for (let i = 0; i < index; i++) offset += lines[i].length + 1;
  return offset;
}

function linesToHtml(lines, marks) {
  let html = '';
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    html += lineToHtml(lines[i], offset, marks);
    offset += lines[i].length + 1;
  }
  return html;
}

// One line and the line break after it. The last line ends in one too: the
// layer needs it to be as tall as the textarea, whose last row it ends.
function lineToHtml(line, offset, marks) {
  return '<span class="lyric-line">' + wordsToHtml(line, marks, offset) + '\n</span>';
}

// Each word long enough to rhyme becomes its own element, found again by the
// offset it starts at in the whole text (`offset` is where this piece
// starts). `marks`, when given, maps that same offset to the
// { family, stanza, isSlant } internal-rhyme underlines should draw it in.
function wordsToHtml(text, marks, offset = 0) {
  const pattern = new RegExp(WORD_CHAR.source + '+', 'g');
  let html = '';
  let lastIndex = 0;
  let match = pattern.exec(text);
  while (match !== null) {
    if (match[0].length >= MIN_WORD_LENGTH) {
      const start = offset + match.index;
      const word = escapeHtml(match[0]);
      html += escapeHtml(text.slice(lastIndex, match.index));
      const mark = marks ? marks.get(start) : undefined;
      const markClass = mark === undefined ? '' : markClassFor(mark.family, mark.isSlant);
      const markAttrs = mark === undefined ? ''
        : ' data-stanza="' + mark.stanza + '" data-family="' + mark.family + '"';
      html += '<span class="lyric-word' + markClass + '"' + markAttrs +
        ' data-start="' + start + '">' + word + '</span>';
      lastIndex = match.index + match[0].length;
    }
    match = pattern.exec(text);
  }
  return html + escapeHtml(text.slice(lastIndex));
}

// A class, not an inline style="--mark: …" — colour values live in
// tokens.css :root, so the theme owns them (app.js:596 already states this
// rule for the gutter's SCHEME_COLORS).
// A slant mark keeps its family's colour and is drawn paler, so a near rhyme
// (night / like) is not read as an exact one (night / light).
function markClassFor(family, isSlant) {
  const slant = isSlant ? ' mark-slant' : '';
  if (family === RhymeCore.OVERFLOW_FAMILY) return ' rhyme-mark mark-overflow' + slant;
  return ' rhyme-mark mark-' + (family % SCHEME_COLORS.length) + slant;
}

function markPickedWord() {
  const previous = highlightEl.querySelector('.highlight-word');
  if (previous) previous.classList.remove('highlight-word');
  updateCaretOnPick();
  if (!pickedBounds) return;
  const selector = '.lyric-word[data-start="' + pickedBounds.start + '"]';
  const picked = highlightEl.querySelector(selector);
  if (picked) picked.classList.add('highlight-word');
}

// By day the picked word's box is the same amber as the typing cursor, so the
// cursor takes the word's own letter color while it touches the word.
function updateCaretOnPick() {
  const caret = textareaEl.selectionStart;
  const isOnPick = pickedBounds !== null &&
    caret >= pickedBounds.start && caret <= pickedBounds.end;
  textareaEl.classList.toggle('is-caret-on-pick', isOnPick);
}

document.addEventListener('selectionchange', updateCaretOnPick);

// Moves the picked word along with any edit before it. An edit that reaches
// the word itself unpicks it.
function followTextEdit(text) {
  const shifted = shiftBoundsForEdit(pickedBounds, highlightedText, text);
  const isStillPicked = shifted !== null &&
    isWholeWordAt(text, shifted, currentHighlightWord);
  pickedBounds = isStillPicked ? shifted : null;
  insertCaret = shiftCaretForEdit(insertCaret, highlightedText, text);
  highlightedText = text;
}

// An edit right at the caret spot drops it, as one at the picked word does.
function shiftCaretForEdit(caret, oldText, newText) {
  if (caret === null) return null;
  const shifted = shiftBoundsForEdit({ start: caret, end: caret }, oldText, newText);
  return shifted ? shifted.start : null;
}

// Finds the single stretch of text that changed by trimming what the old and
// new text share at each end.
function shiftBoundsForEdit(bounds, oldText, newText) {
  if (!bounds || oldText === newText) return bounds;
  const prefix = commonPrefixLength(oldText, newText);
  const suffix = commonSuffixLength(oldText, newText, prefix);
  if (bounds.end <= prefix) return bounds;
  if (bounds.start < oldText.length - suffix) return null;
  const delta = newText.length - oldText.length;
  return { start: bounds.start + delta, end: bounds.end + delta };
}

function commonPrefixLength(a, b) {
  const limit = Math.min(a.length, b.length);
  let length = 0;
  while (length < limit && a[length] === b[length]) length++;
  return length;
}

function commonSuffixLength(a, b, prefix) {
  const limit = Math.min(a.length, b.length) - prefix;
  let length = 0;
  while (length < limit && a[a.length - 1 - length] === b[b.length - 1 - length]) {
    length++;
  }
  return length;
}

function isWholeWordAt(text, bounds, word) {
  if (!word || bounds.end > text.length) return false;
  const isBoundedBefore = bounds.start === 0 || !WORD_CHAR.test(text[bounds.start - 1]);
  const isBoundedAfter = bounds.end === text.length || !WORD_CHAR.test(text[bounds.end]);
  const isSameWord = RhymeCore.normalizeWord(text.slice(bounds.start, bounds.end)) === word;
  return isBoundedBefore && isBoundedAfter && isSameWord;
}

// ── Word hover (desktop) ──

const HOVER_QUERY = window.matchMedia('(hover: hover) and (pointer: fine)');
// ’ included so "you’re" is one word, as in rhyme-core.js.
const WORD_CHAR = new RegExp(`[${RhymeCore.WORD_CHARS}]`);
const NOT_WORD_CHARS = new RegExp(`[^${RhymeCore.WORD_CHARS}]`, 'g');

let hoveredWordEl = null;
let hoverFrame = 0;

function canHoverWords() {
  return HOVER_QUERY.matches && !isMobileView();
}

// The textarea sits on top and answers every hit test, so it steps aside for
// one synchronous query while the layer beneath, laid out identically, says
// which word is under the pointer.
function wordElAtPoint(x, y) {
  textareaEl.style.pointerEvents = 'none';
  highlightEl.style.pointerEvents = 'auto';
  const hit = document.elementFromPoint(x, y);
  textareaEl.style.pointerEvents = '';
  highlightEl.style.pointerEvents = '';
  const isWord = hit !== null && hit.classList.contains('lyric-word') &&
    highlightEl.contains(hit);
  return isWord ? hit : null;
}

// Only classes change, so the word left behind keeps fading out on its own
// while the next one fades in.
function setHoveredWord(wordEl) {
  if (wordEl === hoveredWordEl) return;
  if (hoveredWordEl) hoveredWordEl.classList.remove('is-hovered');
  hoveredWordEl = wordEl;
  if (wordEl) wordEl.classList.add('is-hovered');
}

function clearHoveredWord() {
  cancelAnimationFrame(hoverFrame);
  setHoveredWord(null);
}

// Pointer moves arrive faster than frames; only the latest position in each
// frame is looked up.
function handleEditorPointerMove(event) {
  if (!canHoverWords() || event.buttons !== 0) {
    clearHoveredWord();
    return;
  }
  const x = event.clientX;
  const y = event.clientY;
  cancelAnimationFrame(hoverFrame);
  hoverFrame = requestAnimationFrame(function lookUpHoveredWord() {
    setHoveredWord(wordElAtPoint(x, y));
  });
}

// ── Word selection handling ──

function extractWordAtCursor(text, start, end) {
  console.assert(typeof text === 'string', 'extractWordAtCursor: text must be a string');
  console.assert(typeof start === 'number' && typeof end === 'number', 'extractWordAtCursor: start/end must be numbers');
  if (typeof text !== 'string') return '';
  if (start !== end) {
    const selected = text.substring(start, end).trim();
    return /\s/.test(selected) ? selected : wholeWordAround(text, start, end);
  }
  const before = text.slice(0, start).match(new RegExp(WORD_CHAR.source + '+$'));
  const after = text.slice(start).match(new RegExp('^' + WORD_CHAR.source + '+'));
  const prefix = before ? before[0] : '';
  const suffix = after ? after[0] : '';
  return prefix + suffix;
}

// A selection inside one word means that word: "nig" picked out of "night"
// shows rhymes for "night", the word the highlighter marks.
function wholeWordAround(text, start, end) {
  let from = start;
  let to = end;
  while (from < to && !WORD_CHAR.test(text[from])) from++;
  while (to > from && !WORD_CHAR.test(text[to - 1])) to--;
  if (from === to) return '';
  while (from > 0 && WORD_CHAR.test(text[from - 1])) from--;
  while (to < text.length && WORD_CHAR.test(text[to])) to++;
  return text.substring(from, to);
}

function getWordContext(text, cursorPos) {
  var lineStart = text.lastIndexOf('\n', cursorPos - 1) + 1;
  var lineEnd = text.indexOf('\n', cursorPos);
  if (lineEnd === -1) lineEnd = text.length;
  return text.substring(lineStart, lineEnd).trim();
}

// storage.js listens, so the sample's hint can retire without the two files
// reaching into each other's elements.
function announcePointerPick() {
  document.dispatchEvent(new CustomEvent('rhyme-pick'));
}

// The panel holds the word while the dictionary is still in flight, so a tap
// is never silently dropped; onRhymeDataReady() fills the rhymes in after.
function showPendingRhymes(word) {
  // A slide still running would leave the redrawn list mid-slide.
  stopGroupRoll();
  selectedWordEl.textContent = word;
  tabRhymeWordEl.textContent = word;
  announceShownWord(word, 'pending');
  resultsEl.innerHTML = rhymeSkeletonHtml();
}

// Letters per placeholder chip; the letters are hidden, so only the widths
// show. Mixed lengths so the chips read as words.
const SKELETON_CHIP_LETTERS = [4, 6, 5, 7, 4, 8, 5, 6, 3, 7, 5, 6, 4, 7];
// How wide each folded group's name bar is, after the open one's.
const SKELETON_FOLDED_NAMES = ['6em', '8em'];

// Grey bars in the shape of the rhymes: one group open with its chips, then
// two folded, built from the groups' own classes (buildGroupHtml) so the
// rhymes land in the same places.
function rhymeSkeletonHtml() {
  const chips = SKELETON_CHIP_LETTERS
    .map(letters => '<span class="rhyme-word skeleton-chip">' + 'o'.repeat(letters) + '</span>')
    .join('');
  // A button, as the real header is, so it gets the same line height.
  const header = nameWidth => `<button type="button" class="rhyme-group-header" tabindex="-1">
      <span class="name skeleton-line"><span class="skeleton-bar" style="width:${nameWidth}"></span></span>
      <span class="header-right">
        <svg class="chevron" viewBox="0 0 24 24" style="visibility:hidden"><polyline points="9 6 15 12 9 18"/></svg>
      </span>
    </button>`;
  const openGroup = `<div class="rhyme-group open">
    ${header('7em')}
    <div class="rhyme-group-fold">
      <div class="description"><span class="skeleton-line"><span class="skeleton-bar" style="width:55%"></span></span></div>
      <div class="rhyme-group-body">${chips}</div>
    </div>
  </div>`;
  const folded = SKELETON_FOLDED_NAMES
    .map(width => `<div class="rhyme-group">${header(width)}</div>`)
    .join('');
  return '<div class="skeleton-set skeleton-wait" role="status" aria-label="Loading rhymes">'
    + '<div aria-hidden="true">' + openGroup + folded + '</div></div>';
}

// A swipe that scrolls the writing also ends in a touchend on the editor. It
// leaves the caret where it was, so taking it for a tap would pick the old
// word again and scroll back to it.
// A tap that lands while the writing is still gliding from a flick only stops
// it; the caret stays put, so it is no pick either.
// A sideways swipe scrolls nothing but is no tap either: it pulls out the
// sidebar or the rhymes and leaves the caret where it was, and picking the
// old word again would scroll the writing under them. A finger held and
// dragged to move the caret moves too, but it moves the caret, so it picks.
const STILL_SCROLLING_MS = 120;
let touchStartScrollTop = null;
let touchStart = null;
let lastEditorScrollAt = 0;
let touchStartedWhileScrolling = false;

lyricsAreaEl.addEventListener('scroll', function noteEditorScroll() {
  lastEditorScrollAt = Date.now();
}, { passive: true });

textareaEl.addEventListener('touchstart', function noteTouchStart(event) {
  touchStartScrollTop = lyricsAreaEl.scrollTop;
  touchStartedWhileScrolling = Date.now() - lastEditorScrollAt < STILL_SCROLLING_MS;
  const touch = event.touches && event.touches[0];
  touchStart = touch ? {
    x: touch.clientX,
    y: touch.clientY,
    selectionStart: textareaEl.selectionStart,
    selectionEnd: textareaEl.selectionEnd,
  } : null;
}, { passive: true });

function isSwipeEnd(event) {
  if (event.type !== 'touchend' || touchStartScrollTop === null) return false;
  return touchStartedWhileScrolling
    || lyricsAreaEl.scrollTop !== touchStartScrollTop
    || isDragThatLeftCaret(event);
}

// swipe.js loads after this file, so it is looked up at the touch's end.
function isDragThatLeftCaret(event) {
  const touch = event.changedTouches && event.changedTouches[0];
  if (!touch || !touchStart || !window.Swipe) return false;
  const hasMoved = window.Swipe.isPastSlop(touch.clientX - touchStart.x, touch.clientY - touchStart.y);
  const isCaretKept = textareaEl.selectionStart === touchStart.selectionStart
    && textareaEl.selectionEnd === touchStart.selectionEnd;
  return hasMoved && isCaretKept;
}

// pickHighlightWord() has no way to know what triggered it once this is
// debounced, so the event type is read now, synchronously, and carried
// through the closure to where the pick actually happens.
function handleSelection(event) {
  if (isSwipeEnd(event)) return;
  const isPointerPick = event.type === 'mouseup' || event.type === 'touchend';
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(function processSelection() {
    const text = textareaEl.value;
    const start = textareaEl.selectionStart;
    const end = textareaEl.selectionEnd;

    let word = extractWordAtCursor(text, start, end);
    if (start === end && word === '') {
      pickLineAboveForCaret(text, start, isPointerPick);
      return;
    }
    if (/\s/.test(word)) return;
    word = word.replace(NOT_WORD_CHARS, '');
    if (word.length < MIN_WORD_LENGTH) return;

    insertCaret = null;
    showPickedRhymes(word, pickedBoundsForSelection(text, start, end), isPointerPick);
  }, DEBOUNCE_DELAY_MS);
}

// A caret on no word, like a fresh line, means the writer is about to answer
// the line above, so its last word is the one to rhyme with. The caret is
// kept, as that is where the writer means to add a word.
function pickLineAboveForCaret(text, caret, isPointerPick) {
  const target = lastWordOfLineAbove(text, caret);
  insertCaret = target ? caret : null;
  if (!target) return;
  showPickedRhymes(target.word, target.bounds, isPointerPick, true);
}

// A blank line above is a stanza break, which has nothing to answer.
function lastWordOfLineAbove(text, caret) {
  const lineStart = text.lastIndexOf('\n', caret - 1) + 1;
  if (lineStart === 0) return null;
  const aboveStart = text.lastIndexOf('\n', lineStart - 2) + 1;
  const above = text.slice(aboveStart, lineStart - 1);
  const words = above.match(new RegExp(WORD_CHAR.source + '+', 'g')) || [];
  const word = words.filter((candidate) => candidate.length >= MIN_WORD_LENGTH).pop();
  if (!word) return null;
  const start = aboveStart + above.lastIndexOf(word);
  return { word, bounds: { start, end: start + word.length } };
}

function showPickedRhymes(word, bounds, isPointerPick, isLineAbove = false) {
  clearLookup();
  pickHighlightWord(word, bounds, isPointerPick);
  selectedContextEl.textContent = getWordContext(textareaEl.value, bounds ? bounds.start : 0);
  if (isPointerPick) {
    lastPointerPickAt = Date.now();
    requestAnimationFrame(centerTappedLine);
    announcePointerPick();
    document.dispatchEvent(new CustomEvent(RHYMES_PICKED_EVENT));
  }

  // Reaching for a word is the clearest signal that the rhymes are wanted.
  if (!canSearchRhymes()) {
    showPendingRhymes(word);
    ensureRhymeData();
    return;
  }

  const results = findRhymes(word);
  renderResults(word, results);
  // Typing a word runs lookups too; those aren't anyone asking for rhymes.
  const start = bounds ? bounds.start : 0;
  const trigger = lookupTrigger({ isPointerPick, isLineAbove, word, start });
  if (!trigger) return;
  trackRhymeLookup(word, results, trigger);
}

// ── Looking up a word that isn't in the lyrics ──

// The rhymes follow the box while it holds a word, and go back to the picked
// lyric word when it is emptied. The lyric is never changed. Going back to
// the lyrics (a tap, a keystroke) empties the box, so the panel always shows
// what the writer last reached for.
const LOOKUP_WAIT_MS = 350;
// Half-typed words ("pro", "prof") are not lookups anyone asked for, so one
// is counted only once the box has been still this long, or on Enter.
const LOOKUP_COUNT_WAIT_MS = 1500;
const LOOKUP_TRIGGER = 'typed';

// The word the panel is showing: the looked-up one, else the picked one.
function shownRhymeWord() {
  return lookedUpWord || currentHighlightWord;
}

function countLookup(word, results) {
  clearTimeout(lookupCountTimer);
  if (!word || word === lastCountedLookup) return;
  lastCountedLookup = word;
  trackRhymeLookup(word, results, LOOKUP_TRIGGER);
}

// While the panel shows a looked-up word, the picked word in the lyrics is
// not what the rhymes are for, so its highlighter dims. It comes back
// when the panel does.
function setLookedUpWord(word) {
  lookedUpWord = word;
  highlightEl.classList.toggle('is-looking-up', word !== '');
}

function showLookedUpRhymes(word) {
  setLookedUpWord(word);
  selectedContextEl.textContent = '';
  if (!canSearchRhymes()) {
    showPendingRhymes(word);
    ensureRhymeData();
    return null;
  }
  const results = findRhymes(word);
  renderResults(word, results);
  return results;
}

// Back to the picked lyric word, or to the first-visit pointer if none.
function showPickedAgain() {
  setLookedUpWord('');
  if (!currentHighlightWord) {
    resetRhymesPanel();
    return;
  }
  selectedContextEl.textContent = pickedBounds ? getWordContext(textareaEl.value, pickedBounds.start) : '';
  if (canSearchRhymes()) renderResults(currentHighlightWord, findRhymes(currentHighlightWord));
  else showPendingRhymes(currentHighlightWord);
}

function runLookup(isFinal) {
  clearTimeout(lookupTimer);
  clearTimeout(lookupCountTimer);
  const word = RhymeCore.normalizeWord(lookupInputEl.value.trim().split(/\s+/).pop() || '');
  if (!word) {
    if (lookedUpWord) showPickedAgain();
    return;
  }
  const results = showLookedUpRhymes(word);
  if (isFinal) countLookup(word, results);
  else lookupCountTimer = setTimeout(() => countLookup(word, results), LOOKUP_COUNT_WAIT_MS);
}

function clearLookup() {
  clearTimeout(lookupTimer);
  clearTimeout(lookupCountTimer);
  setLookedUpWord('');
  lookupInputEl.value = '';
}

lookupInputEl.addEventListener('input', function handleLookupInput() {
  clearTimeout(lookupTimer);
  lookupTimer = setTimeout(() => runLookup(false), LOOKUP_WAIT_MS);
});

// Enter shows the rhymes at once and, on a phone, lowers the keyboard so
// they can be seen.
lookupFormEl.addEventListener('submit', function handleLookupSubmit(event) {
  event.preventDefault();
  runLookup(true);
  if (isTouchPrimary()) lookupInputEl.blur();
});

lookupInputEl.addEventListener('keydown', function handleLookupEscape(event) {
  if (event.key !== 'Escape' || !lookupInputEl.value) return;
  // The panel's own Escape (closing it) waits for the next press.
  event.stopPropagation();
  lookupInputEl.value = '';
  runLookup(true);
});

// ── Syllable counting ──

function buildSyllableLine(line, height) {
  const trimmed = line.trim();
  // Hidden counts still need spacer divs: every row below one of them sits
  // where the rows above have put it.
  if (!syllablesVisible || trimmed === '') {
    return '<div class="syl-line empty-line" style="height:' + height + 'px">&middot;</div>';
  }
  const count = RhymeCore.countSyllablesForLine(rhymeIndex, trimmed);
  return '<div class="syl-line" style="height:' + height + 'px">' + (count > 0 ? count : '&nbsp;') + '</div>';
}

function updateSyllableGutter(shownLines, heights) {
  const parts = shownLines.map((line, i) => buildSyllableLine(line, heights[i]));
  drawGutterRows(gutterEl, parts);
}

// A margin redraws only the rows that differ from what it drew last time,
// matched from the top and from the bottom, as the lyric layer does.
const drawnGutterRows = new WeakMap();

function drawGutterRows(gutter, parts) {
  const old = drawnGutterRows.get(gutter);
  const inner = gutter.firstElementChild;
  drawnGutterRows.set(gutter, parts);
  if (!old || !inner || !inner.classList.contains('gutter-inner') || inner.children.length !== old.length) {
    gutter.innerHTML = '<div class="gutter-inner">' + parts.join('') + '</div>';
    return;
  }
  const shared = Math.min(old.length, parts.length);
  let top = 0;
  while (top < shared && old[top] === parts[top]) top++;
  let bottom = 0;
  while (bottom < shared - top && old[old.length - 1 - bottom] === parts[parts.length - 1 - bottom]) bottom++;
  const rows = inner.children;
  const after = rows[old.length - bottom] || null;
  for (let i = old.length - bottom - 1; i >= top; i--) rows[i].remove();
  const html = parts.slice(top, parts.length - bottom).join('');
  if (!html) return;
  if (after) after.insertAdjacentHTML('beforebegin', html);
  else inner.insertAdjacentHTML('beforeend', html);
}

// Spaces at the end of a line hang past the edge and take no room, so a
// line's rhyme letter goes after the last character that shows.
const TRAILING_SPACES = /[ \t]+$/;

let cachedLineHeights = null;
let cachedLineHeightsText = null;
let cachedLineHeightsWidth = null;
let cachedLineEnds = null;
let cachedLines = null;

// The marks are measured off the words on screen, not off a copy of them. A
// copy wraps the same only while it is built and styled exactly the same, and
// it kept drifting: a marker that was a place to wrap, a marker after hanging
// spaces, and in Firefox the wash layer behind each word, which moves where a
// link may wrap. Each miss put a line a row out and slid every mark below it.
function highlightTextLeft() {
  return highlightEl.getBoundingClientRect().left +
    parseFloat(getComputedStyle(highlightEl).paddingLeft);
}

// How many rows a drawn line takes: from its first row to its last.
function drawnLineRows(lineEl, pitch) {
  const rects = lineEl.getClientRects();
  if (rects.length === 0) return 1;
  return Math.round((rects[rects.length - 1].top - rects[0].top) / pitch) + 1;
}

// Where a drawn line's last character that shows ends, from the text's left
// edge, so its rhyme letter can sit right after it.
function drawnLineEnd(lineEl, line, textLeft) {
  const shownLength = line.replace(TRAILING_SPACES, '').length;
  if (shownLength === 0) return 0;
  const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (seen + node.data.length >= shownLength) return charRight(node, shownLength - seen - 1) - textLeft;
    seen += node.data.length;
  }
  return 0;
}

function charRight(node, index) {
  const range = document.createRange();
  range.setStart(node, index);
  range.setEnd(node, index + 1);
  const rects = range.getClientRects();
  return rects.length > 0 ? rects[rects.length - 1].right : 0;
}

// Typing inside one line rarely changes how many rows it wraps to. Then only
// that line's end is measured again, and every height is kept as the last
// full measure left it. A line that wraps to a new row, or any other edit,
// is measured in full.
function remeasureOneLine(lines, textKey, width) {
  if (!cachedLineHeights || !cachedLines || cachedLineHeightsWidth !== width) return false;
  if (cachedLines.length !== lines.length) return false;
  let changed = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === cachedLines[i]) continue;
    if (changed !== -1) return false;
    changed = i;
  }
  if (changed === -1) return false;
  const lineEl = highlightEl.children[changed];
  const pitch = parseFloat(getComputedStyle(highlightEl).lineHeight);
  if (!lineEl || !(pitch > 0)) return false;
  if (drawnLineRows(lineEl, pitch) * pitch !== cachedLineHeights[changed]) return false;
  cachedLineEnds[changed] = drawnLineEnd(lineEl, lines[changed], highlightTextLeft());
  cachedLines[changed] = lines[changed];
  cachedLineHeightsText = textKey;
  return true;
}

function measureLineHeights(lines) {
  console.assert(Array.isArray(lines), 'measureLineHeights: lines must be an array');
  const currentWidth = textareaEl.clientWidth;
  const textKey = lines.join('\n');
  if (cachedLineHeights && cachedLineHeightsText === textKey && cachedLineHeightsWidth === currentWidth) {
    return cachedLineHeights;
  }
  // The words have to be drawn for the text being measured.
  renderHighlight();
  if (remeasureOneLine(lines, textKey, currentWidth)) return cachedLineHeights;
  const pitch = parseFloat(getComputedStyle(highlightEl).lineHeight);
  const textLeft = highlightTextLeft();
  const heights = [];
  const ends = [];
  for (let i = 0; i < lines.length; i++) {
    const lineEl = highlightEl.children[i];
    heights.push(lineEl ? drawnLineRows(lineEl, pitch) * pitch : pitch);
    ends.push(lineEl ? drawnLineEnd(lineEl, lines[i], textLeft) : 0);
  }
  cachedLineEnds = ends;
  cachedLineHeights = heights;
  cachedLineHeightsText = textKey;
  cachedLineHeightsWidth = currentWidth;
  cachedLines = lines.slice();
  return heights;
}

// The editor area is the only thing that scrolls, so the gutters and the
// highlight overlay move with the text by construction. Sizing the textarea to
// its content is what keeps it that way: it must never scroll on its own.
// Where the last line's page ends, apart from the blank scroll room under it.
let editorContentEnd = 0;
// Where the written words end. A short lyric ends well above the page's end.
let writingEnd = 0;

function resizeEditorToContent() {
  // A hidden panel measures zero, which would collapse the editor.
  if (textareaEl.offsetParent === null) return;

  // Reading the content height means collapsing the textarea to it first, and
  // that collapses the scroll container around it too: the page briefly gets
  // shorter than its own scroll offset, so the browser clamps the offset to
  // the new bottom. Chrome remembers where the offset was meant to be and puts
  // it back once the height returns; Safari keeps the clamped value, then
  // scrolls the caret back into view — which is the view jumping a line on
  // every letter typed at the bottom of a lyric. Hold the offset ourselves so
  // it does not depend on which browser is asked. Only write it back when it
  // moved: any write stops a smooth scroll on the way, and the keyboard rising
  // lands here just as a tapped word starts gliding to the middle.
  const scrollTop = lyricsAreaEl.scrollTop;

  // While the page itself scrolls, keep it tall through the measuring, or a
  // scroll in flight stops dead.
  const holder = textareaEl.parentElement;
  if (pageScrolls()) holder.style.minHeight = holder.offsetHeight + 'px';
  textareaEl.style.height = 'auto';
  const contentHeight = textareaEl.scrollHeight;
  const realHeight = Math.max(contentHeight, editorFloor());
  editorContentEnd = textareaEl.parentElement.offsetTop + realHeight;
  writingEnd = textareaEl.parentElement.offsetTop + contentHeight;
  textareaEl.style.height =
    realHeight + lyricsAreaEl.clientHeight * EDITOR_OVERSCROLL_PAGES + 'px';
  holder.style.minHeight = '';

  if (lyricsAreaEl.scrollTop !== scrollTop) lyricsAreaEl.scrollTop = scrollTop;
  updateEditorFade();
  handleEditorScrollForNav();
}

// A short lyric still has to fill the pad, or the writing surface stops
// mid-page while the gutters beside it run on. The floor is measured
// rather than declared: a percentage min-height resolves against the
// wrapper, whose own height is content-driven, so it never applies.
// The sample verse's clear link sits above the text in the same scroller,
// so the floor is what is left under it; otherwise the pad always scrolls.
function editorFloor() {
  return lyricsAreaEl.clientHeight - textareaEl.parentElement.offsetTop;
}

// Where the caret's line sits inside the editor, measured from the top of the
// scrolling content. Reuses the same per-line heights the gutters are drawn
// from, so the line this scrolls to is the line the marks are beside.
function caretLineBounds() {
  const lines = textareaEl.value.split('\n');
  const caretLine = textareaEl.value.slice(0, textareaEl.selectionStart).split('\n').length - 1;
  const heights = measureLineHeights(lines);

  let top = parseFloat(getComputedStyle(textareaEl).paddingTop) || 0;
  for (let i = 0; i < caretLine && i < heights.length; i++) {
    top += heights[i];
  }
  return { top: top, bottom: top + (heights[caretLine] || 0) };
}

// How much of the editor's floor the tool bar is standing on. It floats over
// the writing rather than beside it, so a line scrolled to the very bottom of
// the editor is still hidden.
function bottomNavObstruction() {
  const isHidden = bottomNavEl.classList.contains('ducked') ||
    bottomNavEl.classList.contains('off-screen') ||
    bottomNavEl.classList.contains('keyboard-up');
  return isHidden ? 0 : bottomNavEl.offsetHeight;
}

// The keyboard takes half the screen, and the line the writer just tapped can
// be left under it — or under the tool bar sitting at the bottom of what is
// left. Neither the browser nor the bar knows about the other, so put the
// caret's line back on screen once the space it has to fit in is known.
function revealCaretLine() {
  if (!isMobileView()) return;
  if (document.activeElement !== textareaEl) return;
  if (!canMeasureEditor()) return;

  const line = caretLineInScroller();
  const obstruction = bottomNavObstruction();
  const viewTop = lyricsAreaEl.scrollTop;
  const viewBottom = viewTop + lyricsAreaEl.clientHeight - obstruction;

  if (line.bottom > viewBottom) {
    lyricsAreaEl.scrollTop = line.bottom - lyricsAreaEl.clientHeight + obstruction;
  } else if (line.top < viewTop) {
    lyricsAreaEl.scrollTop = line.top;
  }
}

// When the last tap picked a word, so a keyboard rising after it knows.
let lastPointerPickAt = 0;

// The part of the writing that shows: from the scroll offset down to the
// tool bar, measured in the scroller's own coordinates.
function visibleWritingSpan() {
  const top = lyricsAreaEl.scrollTop;
  return { top, height: lyricsAreaEl.clientHeight - bottomNavObstruction() };
}

// Where the editor's text starts inside the scroller; the sample's clear
// link can sit above it.
function editorOffsetInScroller() {
  const areaTop = lyricsAreaEl.getBoundingClientRect().top;
  return textareaEl.getBoundingClientRect().top - areaTop + lyricsAreaEl.scrollTop;
}

function isNearEdge(line, view) {
  const topEdge = view.top + view.height * EDGE_ZONE_TOP;
  const bottomEdge = view.top + view.height * (1 - EDGE_ZONE_BOTTOM);
  return line.top < topEdge || line.bottom > bottomEdge;
}

// The caret's line in the scroller's own coordinates, past the title above
// the editor.
function caretLineInScroller() {
  const offset = editorOffsetInScroller();
  const caretLine = caretLineBounds();
  return { top: caretLine.top + offset, bottom: caretLine.bottom + offset };
}

// A word tapped near the top or bottom of the writing is brought to the
// middle, so the lines around it show as well.
function centerTappedLine() {
  moveTappedLineToMiddle(isMotionReduced() ? 'auto' : 'smooth');
}

// The keyboard rising resizes the writing as it goes, and a glide still on
// its way is stopped by that, leaving the word under the keyboard. Once the
// keyboard is in, jump.
function centerTappedLineNow() {
  moveTappedLineToMiddle('auto');
}

function moveTappedLineToMiddle(behavior) {
  if (!canMeasureEditor()) return;
  const line = caretLineInScroller();
  const view = visibleWritingSpan();
  if (!isNearEdge(line, view)) return;
  const target = (line.top + line.bottom) / 2 - view.height / 2;
  lyricsAreaEl.scrollTo({ top: Math.max(0, target), behavior });
}

function isKeyboardRisingAfterTap() {
  return Date.now() - lastPointerPickAt < KEYBOARD_SETTLE_MS;
}

// ── Rhyme scheme detection ──

// Values live in tokens.css :root so the theme owns all color decisions.
const SCHEME_COLORS = [
  'var(--scheme-0)', 'var(--scheme-1)', 'var(--scheme-2)', 'var(--scheme-3)',
  'var(--scheme-4)', 'var(--scheme-5)', 'var(--scheme-6)', 'var(--scheme-7)',
  'var(--scheme-8)', 'var(--scheme-9)'
];
// Letters run from A, so A takes the first colour.
const FIRST_LETTER_CODE = 'A'.charCodeAt(0);

// Each line's rhyme letter and its colour. Without the dictionary every
// label is empty; onRhymeDataReady() redraws.
function schemeLabelsFor(allLines, lineCount) {
  if (!rhymeIndex) {
    const empty = new Array(lineCount).fill('');
    return { labels: empty, labelColors: empty };
  }
  const labels = LyricMarks.schemeLetters(rhymeIndex, allLines, lineCount);
  return { labels, labelColors: labels.map(schemeColor) };
}

function schemeColor(letter) {
  if (!letter) return '';
  const labelIndex = letter.charCodeAt(0) - FIRST_LETTER_CODE;
  return SCHEME_COLORS[labelIndex % SCHEME_COLORS.length];
}

function textColumnWidth() {
  const textStyle = getComputedStyle(textareaEl);
  return textareaEl.clientWidth
    - parseFloat(textStyle.paddingLeft) - parseFloat(textStyle.paddingRight);
}

function updateRhymeSchemeGutter(allLines, lineCount, heights, textWidth) {
  if (!rhymeSchemeVisible) return;
  // Dictionary may still be loading; onLoaded() re-renders when it lands.
  if (!rhymeIndex) return;
  console.assert(rhymeSchemeGutterEl !== null, 'updateRhymeSchemeGutter: gutter element must exist');
  const { labels, labelColors } = schemeLabelsFor(allLines, lineCount);
  const parts = [];
  for (let i = 0; i < lineCount; i++) {
    const lineHeight = heights[i];
    if (allLines[i].trim() === '') {
      parts.push('<div class="scheme-line empty-line" style="height:' + lineHeight + 'px">&middot;</div>');
    } else {
      // A line with no word to rhyme, such as [Intro], keeps an empty row.
      // The gutter starts past the text column; pull the letter back to
      // just after this line's last word.
      const pullBack = Math.max(0, textWidth - cachedLineEnds[i]);
      parts.push('<div class="scheme-line" style="height:' + lineHeight + 'px;transform:translateX(-' + pullBack + 'px);color:' + labelColors[i] + '">' + labels[i] + '</div>');
    }
  }
  drawGutterRows(rhymeSchemeGutterEl, parts);
}

// The marks the editor would give these lines, for the read-only preview
// (page-preview.js). A null letter means the margin draws nothing: it is
// hidden, or the dictionary has not landed, as updateRhymeSchemeGutter() does.
// An empty letter is a line with no word to rhyme, such as [Intro].
function previewMarks(lines) {
  const hasLetters = rhymeSchemeVisible && rhymeIndex !== null;
  const { labels, labelColors } = schemeLabelsFor(lines, hasLetters ? lines.length : 0);
  return lines.map((line, index) => {
    const trimmed = line.trim();
    const isCounted = syllablesVisible && trimmed !== '';
    return {
      syllables: isCounted ? RhymeCore.countSyllablesForLine(rhymeIndex, trimmed) : null,
      letter: hasLetters ? labels[index] || '' : null,
      color: hasLetters ? labelColors[index] || '' : '',
    };
  });
}

// The preview draws from the same toggles and dictionary as the editor.
function redrawPreview() {
  if (window.PagePreview) window.PagePreview.redraw();
}

// Map<globalOffset, { family, stanza, isSlant }> for every internal-rhyme mark
// in the text, or null when there is nothing to draw.
function buildInternalRhymeMarkMap(text) {
  if (!internalRhymesVisible || !rhymeIndex) return null;
  const allLines = text.split('\n');
  const lineCount = Math.min(allLines.length, MAX_GUTTER_LINES);
  return LyricMarks.internalRhymeMarks(rhymeIndex, allLines, lineCount);
}

function invalidateLineHeightCache() {
  cachedLines = null;
  cachedLineHeights = null;
  cachedLineHeightsText = null;
  cachedLineHeightsWidth = null;
}

function toggleRhymeScheme() {
  rhymeSchemeVisible = !rhymeSchemeVisible;
  sessionStorage.setItem('rhymeSchemeVisible', rhymeSchemeVisible ? '1' : '0');
  setToggleState(rhymeSchemeToggleEl, rhymeSchemeVisible);
  tapSwitch();
  trackEvent('overlay_toggled', { overlay: 'rhyme_scheme', is_on: rhymeSchemeVisible });
  // Showing or hiding either margin changes the editor's width, so the text
  // re-wraps for both of them; openGutter() re-measures both.
  openGutter(rhymeSchemeGutterEl, rhymeSchemeVisible);
  redrawPreview();
}

// A margin eases open, so the lines are measured now and then followed through
// the ease (see followGutterEase) in case the text column narrows.
function openGutter(gutterElement, isVisible) {
  // The rhyme scheme margin cannot be drawn without the dictionary, and the
  // syllable margin only approximates its counts until it arrives.
  if (isVisible) ensureRhymeData();
  gutterElement.classList.toggle('visible', isVisible);
  invalidateLineHeightCache();
  updateGutters();
}

// What moves sideways when the syllable margin opens or closes, each with the
// element whose left edge says how far it went. The header is measured by its
// title: on the desk the header's box shifts while its padding keeps the
// title still, so the box's edge would slide a title that never moved. The
// title also rides the lyrics area's slide (carriedBy), which is taken off.
const SYLLABLE_SLIDE_PARTS = [
  { move: '.lyrics-area', measure: '.lyrics-wrapper' },
  { move: '.panel-header', measure: '#lyrics-panel-title', carriedBy: '.lyrics-area' },
  { move: '.page-meta', measure: '.page-meta' },
  { move: '.page-notice', measure: '.page-notice' },
  { move: '.lyric-bar', measure: '.lyric-bar' },
];
let syllableSlides = [];

// Easing the margin's width re-wrapped the whole lyric and measured and drew
// every mark again on each frame: on a long page a phone managed a few frames
// a second. The margin opens at once instead, so the page is wrapped and
// measured once, and the parts slide from where they were to where they now
// are on the compositor, which keeps the screen's full rate.
function openSyllableGutter(isVisible) {
  const parts = SYLLABLE_SLIDE_PARTS
    .map(({ move, measure, carriedBy }) => ({ move: document.querySelector(move), measure: document.querySelector(measure), carriedBy }))
    .filter(({ move, measure }) => move && measure);
  // Taken mid-slide too, so a quick second tap carries on from where they are.
  const before = parts.map(({ measure }) => measure.getBoundingClientRect().left);
  for (const slide of syllableSlides) slide.cancel();
  syllableSlides = [];
  openGutter(gutterEl, isVisible);
  const after = parts.map(({ measure }) => measure.getBoundingClientRect().left);
  if (isMotionReduced()) return;
  const timing = { duration: readMotionMs('--duration-base'), easing: readMotionEase('--ease-enter') };
  const moved = parts.map((part, index) => before[index] - after[index]);
  parts.forEach(({ move, carriedBy }, index) => {
    const carrier = carriedBy ? parts.findIndex((other) => other.move.matches(carriedBy)) : -1;
    const distance = moved[index] - (carrier === -1 ? 0 : moved[carrier]);
    if (Math.abs(distance) < 0.5) return;
    syllableSlides.push(move.animate([{ transform: `translateX(${distance}px)` }, { transform: 'none' }], timing));
  });
  // On the desk the lyrics hold still and the margin opens beside them, so
  // its counts fade in rather than appear.
  if (isVisible) syllableSlides.push(gutterEl.animate([{ opacity: 0 }, { opacity: 1 }], timing));
}

function toggleSyllables() {
  syllablesVisible = !syllablesVisible;
  sessionStorage.setItem('syllablesVisible', syllablesVisible ? '1' : '0');
  setToggleState(toggleBtn, syllablesVisible);
  tapSwitch();
  trackEvent('overlay_toggled', { overlay: 'syllables', is_on: syllablesVisible });
  openSyllableGutter(syllablesVisible);
  redrawPreview();
}

// Marks draw inside #lyrics-highlight itself rather than a margin, so there is
// no gutter to open — only the dirty flag that makes renderHighlight() redraw
// with the same text.
function toggleInternalRhymes() {
  internalRhymesVisible = !internalRhymesVisible;
  sessionStorage.setItem('internalRhymesVisible', internalRhymesVisible ? '1' : '0');
  setToggleState(internalRhymeToggleEl, internalRhymesVisible);
  tapSwitch();
  trackEvent('overlay_toggled', { overlay: 'internal_rhymes', is_on: internalRhymesVisible });
  if (internalRhymesVisible) ensureRhymeData();
  invalidateInternalRhymeMarks();
  renderHighlight();
}

// ── Resize handle ──

let isResizing = false;

// A phone on its side keeps the lyrics at least this much of the screen.
const SIDEWAYS_MIN_PANEL_WIDTH = 280;
const SIDEWAYS_MAX_PANEL_SHARE = 0.6;

// Pointer events, so a finger drags it as a mouse does: on a phone on its
// side the rhymes panel has this edge too. The capture keeps the moves
// coming when the finger slides past the thin strip.
function handleResizeStart(event) {
  if (event.button !== undefined && event.button !== 0) return;
  event.preventDefault();
  if (resizeHandleEl.setPointerCapture && event.pointerId !== undefined) {
    resizeHandleEl.setPointerCapture(event.pointerId);
  }
  isResizing = true;
  resizeHandleEl.classList.add('active');
  const bodyStyle = document.body.style;
  bodyStyle.cursor = 'col-resize';
  bodyStyle.userSelect = 'none';
}

// A hidden panel has no box, so the drag measures whichever one is showing.
function getShowingPanel() {
  const isSidePanelShowing = window.SidePanel && window.SidePanel.isOpen();
  return isSidePanelShowing && sidePanelEl ? sidePanelEl : rhymesPanelEl;
}

function handleResizeMove(event) {
  if (!isResizing) return;
  if (!event) return;
  // The panel's right edge (inside its desk margin) stays fixed during
  // the drag, so it anchors the width math to the pointer exactly.
  const panelRight = getShowingPanel().getBoundingClientRect().right;
  const newWidth = panelRight - event.clientX;
  const isSideways = isSidewaysView();
  const minWidth = isSideways ? SIDEWAYS_MIN_PANEL_WIDTH : MIN_PANEL_WIDTH;
  const maxWidth = isSideways
    ? Math.round(mainEl.clientWidth * SIDEWAYS_MAX_PANEL_SHARE) : MAX_PANEL_WIDTH;
  const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
  // Set on the page's token rather than on each panel: both panels take
  // their width from it, and the header centres its switches over the
  // lyrics by it, so all three keep in step.
  document.documentElement.style.setProperty('--rhymes-panel-width', clampedWidth + 'px');
}

function handleResizeEnd() {
  if (!isResizing) return;
  isResizing = false;
  resizeHandleEl.classList.remove('active');
  const bodyStyle = document.body.style;
  bodyStyle.cursor = '';
  bodyStyle.userSelect = '';
  invalidateLineHeightCache();
  updateGutters();
}

// ── English-only filtering ──

function refreshCurrentResults() {
  const word = shownRhymeWord();
  if (!word) return;
  // The English word list can land before the index is built. Rendering now
  // would replace the pending message with a false "not found"; the rhymes go
  // in when indexRhymesInSlices() calls this again with an index to search.
  if (!canSearchRhymes()) return;
  renderResults(word, findRhymes(word));
}

// No control exposes this yet. It stays so a settings page can turn the filter
// off without the filtering itself having to be rebuilt.
function setEnglishOnly(isEnabled) {
  console.assert(typeof isEnabled === 'boolean', 'setEnglishOnly: isEnabled must be a boolean');
  englishOnly = isEnabled;
  refreshCurrentResults();
}

// ── Event binding (no inline handlers) ──

toggleBtn.addEventListener('click', toggleSyllables);
rhymeSchemeToggleEl.addEventListener('click', toggleRhymeScheme);
internalRhymeToggleEl.addEventListener('click', toggleInternalRhymes);
highlightEl.addEventListener('animationend', endMarkArrival);
textareaEl.addEventListener('mouseup', handleSelection);
textareaEl.addEventListener('touchend', handleSelection);
textareaEl.addEventListener('keyup', handleSelection);
// An editor with no layout — a hidden panel, a viewport mid-rotation —
// measures every line as nothing, and rows of no height stack every mark on
// the same line. The last good measurement is better than that, so leave it.
function canMeasureEditor() {
  return textareaEl.offsetParent !== null && textareaEl.clientWidth > 0;
}

function updateGutters() {
  if (!canMeasureEditor()) return;
  const allLines = textareaEl.value.split('\n');
  const lineCount = Math.min(allLines.length, MAX_GUTTER_LINES);
  const shownLines = allLines.slice(0, lineCount);
  resizeEditorIfLinesMoved(shownLines, lineCount < allLines.length);
  // Every read comes before the first margin is written: a read after a
  // write lays the whole page out again, which on a long lyric is most of
  // what a keystroke costs.
  const heights = measureLineHeights(shownLines);
  const textWidth = textColumnWidth();
  updateSyllableGutter(shownLines, heights);
  updateRhymeSchemeGutter(allLines, lineCount, heights, textWidth);
}

// ── Spoken line marks ──
// The margins are drawn for the eye and hidden from screen readers, which
// would read their numbers and letters loose, apart from the lines. Here
// the same marks are said as a sentence: after Enter, for the line just
// finished; after any other move to a new line, for the line arrived at.
const lineSummaryEl = document.getElementById('line-summary');
// Long enough that holding an arrow key past lines says only the last one.
const LINE_SUMMARY_DELAY_MS = 400;
let caretLineIndex = null;
let lastEditorKey = '';
let lineSummaryTimer = null;

function caretLineNumber() {
  return textareaEl.value.slice(0, textareaEl.selectionStart).split('\n').length - 1;
}

function lineSummaryFor(index) {
  const allLines = textareaEl.value.split('\n');
  const trimmed = (allLines[index] || '').trim();
  const lettersShown = rhymeSchemeVisible && rhymeIndex !== null;
  const lineCount = Math.min(allLines.length, MAX_GUTTER_LINES);
  const letter = lettersShown && trimmed && index < lineCount
    ? schemeLabelsFor(allLines, lineCount).labels[index] || ''
    : '';
  return LineSummary.describeLine({
    lineNumber: index + 1,
    syllables: trimmed ? RhymeCore.countSyllablesForLine(rhymeIndex, trimmed) : 0,
    letter,
    blank: trimmed === '',
    syllablesShown: syllablesVisible,
    lettersShown,
  });
}

function noteCaretLine() {
  const index = caretLineNumber();
  if (index === caretLineIndex) return;
  const left = caretLineIndex;
  caretLineIndex = index;
  if (left === null) return;
  const spoken = lastEditorKey === 'Enter' && left < index ? left : index;
  clearTimeout(lineSummaryTimer);
  lineSummaryTimer = setTimeout(function sayLine() {
    lineSummaryEl.textContent = lineSummaryFor(spoken);
  }, LINE_SUMMARY_DELAY_MS);
}

// Arriving in the editor says nothing: the reader announces the box itself.
textareaEl.addEventListener('focus', function startFromCaretLine() {
  setTimeout(function readCaretLine() { caretLineIndex = caretLineNumber(); });
});
textareaEl.addEventListener('blur', function forgetCaretLine() { caretLineIndex = null; });
textareaEl.addEventListener('keydown', function noteKey(event) { lastEditorKey = event.key; });
textareaEl.addEventListener('pointerdown', function forgetKey() { lastEditorKey = ''; });
textareaEl.addEventListener('keyup', noteCaretLine);
textareaEl.addEventListener('pointerup', noteCaretLine);

// Reading the content height means collapsing the editor, which lays the
// page out twice. The lines only add up to a new height when the content
// height has changed too, so most keystrokes can skip it. The floor is in
// the key because ending the sample moves it without touching a line.
function resizeEditorIfLinesMoved(shownLines, hasUnshownLines) {
  const linesHeight = measureLineHeights(shownLines)
    .reduce((total, height) => total + height, 0);
  const sizeKey = linesHeight + ':' + editorFloor();
  if (sizeKey === lastEditorSizeKey && !hasUnshownLines) return;
  lastEditorSizeKey = sizeKey;
  resizeEditorToContent();
}

// Only a change of width re-wraps the lines, and the width is only worth
// reading once the editor has one. This is what picks the marks back up after
// a rotation, or after the panel that holds them has been away.
function remeasureIfWidthChanged() {
  if (!canMeasureEditor()) return;
  const width = textareaEl.clientWidth;
  if (width === lastMeasuredWidth) return;
  lastMeasuredWidth = width;
  invalidateLineHeightCache();
  updateGutters();
}
textareaEl.addEventListener('input', function handleInput(event) {
  // Writing is the other signal that the rhyme data is wanted. It arrives in
  // the background while the writer keeps typing.
  ensureRhymeData();
  // The poll is for edits that never fire input; this one is drawn here.
  lastTextValue = textareaEl.value;
  updateGutters();
  renderHighlight();
  // With every word deleted, the panel would go on naming one that is gone.
  // A page that loads empty keeps a word linked from a rhyme page.
  if (event.isTrusted && currentHighlightWord && textareaEl.value.trim() === '') {
    resetRhymesPanel();
  }
});
textareaEl.addEventListener('mousemove', handleEditorPointerMove);
textareaEl.addEventListener('mouseleave', clearHoveredWord);
lyricsAreaEl.addEventListener('scroll', clearHoveredWord, { passive: true });
// A browser can restore the textarea's text on reload without an input
// event, and nothing would draw those letters until the next edit.
renderHighlight();

// Line heights cached before the editor webfont finishes loading are
// measured with the fallback font; re-measure once fonts settle.
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(function remeasureAfterFontLoad() {
    invalidateLineHeightCache();
    updateGutters();
  });
}
lyricsAreaEl.addEventListener('scroll', handleEditorScrollForNav, { passive: true });
lyricsAreaEl.addEventListener('scroll', updateEditorFade, { passive: true });

// Another page starts at its top. The editor box stays the same box from page
// to page, so without this it kept the last page's scroll. Reopening the app
// on a page puts its old spot back after this (reopen-spot.js). Behind the
// phone's Rhymes tab the box is hidden, and a hidden box can't be scrolled
// but keeps its old spot, so it shows for the moment of the scroll; nothing
// paints in between.
document.addEventListener('page-changed', function scrollNewPageToTop() {
  const lyricsPanel = lyricsAreaEl.closest('.lyrics-panel');
  const isHidden = lyricsAreaEl.getClientRects().length === 0;
  if (isHidden) lyricsPanel.style.display = 'flex';
  lyricsAreaEl.scrollTop = 0;
  if (isHidden) lyricsPanel.style.display = '';
});

resultsEl.addEventListener('click', function handleResultsClick(event) {
  const clicked = event.target;

  // Group toggle
  const header = clicked.closest('.rhyme-group-header');
  if (header) {
    const group = header.parentElement;
    if (!group) return;
    const isOpening = !group.classList.contains('open');
    if (isOpening) populateGroupBody(group);
    rollGroup(group, isOpening);
    rememberOpenGroups();
    if (isOpening) trackEvent('rhyme_group_opened', { group: group.dataset.type });
    return;
  }

  // Show all: the rest of the group, then the names and rare words
  const showMoreBtn = clicked.closest('.show-more-btn');
  if (showMoreBtn && currentResults) {
    const type = showMoreBtn.dataset.type;
    const { shown, buried } = splitBuriedEntries(currentResults[type]);
    const rest = buildChipsHtml(type, shown.slice(INITIAL_RESULTS_PER_GROUP));
    showAllWords(showMoreBtn, rest + buildBuriedSectionHtml(type, buried));
    trackEvent('rhyme_show_all', { group: type });
    return;
  }

  // The spelling hint shows that word's rhymes. The lyric keeps the
  // writer's spelling: it may be on purpose.
  const hintEl = clicked.closest('.spelling-hint');
  if (hintEl) {
    const hinted = hintEl.dataset.word;
    renderResults(hinted, findRhymes(hinted));
    trackEvent('spelling_hint_used');
    return;
  }

  // A chip opens its meaning. Rhymes are not put in the lyric for the
  // writer: a rhyme answers a line, so the writer types it where it goes.
  const wordEl = clicked.closest('.rhyme-word');
  if (!wordEl) return;
  // A mouse leaves focus be; a key, a tap or a screen reader moves it into
  // the meaning, so it is read out and Escape can close it.
  const opener = event.pointerType === 'mouse' ? null : wordEl;
  showDefinition(wordEl.textContent.trim(), wordEl, opener);
  trackEvent('definition_opened', { trigger: 'tap' });
});

// ── Placing a word from an extension's tab ──

// "Night" becomes "Light" and "NIGHT" becomes "LIGHT", so a swap never
// leaves the line looking wrong.
function matchWordCase(original, replacement) {
  const isAllCaps = original.length > 1 && original === original.toUpperCase() &&
    original !== original.toLowerCase();
  if (isAllCaps) return replacement.toUpperCase();
  const first = original.charAt(0);
  const isCapitalized = first !== first.toLowerCase();
  if (isCapitalized) return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  return replacement;
}

function isPickedWord(word) {
  if (!pickedBounds || !word) return false;
  const picked = textareaEl.value.slice(pickedBounds.start, pickedBounds.end);
  return RhymeCore.normalizeWord(picked) === RhymeCore.normalizeWord(word);
}

// Where a word from the panel goes when it swaps nothing: the caret the
// writer left, moved past any word it sits in so that word is not split.
function panelWordCaret() {
  const text = textareaEl.value;
  const left = insertCaret !== null ? insertCaret : textareaEl.selectionStart;
  const caret = Math.min(left, text.length);
  const restOfWord = text.slice(caret).match(new RegExp('^' + WORD_CHAR.source + '+'));
  return caret + (restOfWord ? restOfWord[0].length : 0);
}

// A word an extension's tab offers. Unlike a rhyme chip it may have nothing
// to do with the picked word, so it swaps that word only when told which
// word it stands in for, and is otherwise added at the caret.
function placePanelWord(word, inPlaceOf) {
  if (!canEditLyrics()) return false;
  if (isPickedWord(inPlaceOf)) return replacePickedWord(word);
  return addWordAt(panelWordCaret(), word);
}

// Once added, the word is picked like a swapped one, so a second word swaps
// it rather than being added beside it.
function addWordAt(position, word) {
  if (word === '' || !canEditLyrics()) return false;
  const text = textareaEl.value;
  const caret = Math.min(position, text.length);
  const before = caret > 0 && !/\s/.test(text[caret - 1]) ? ' ' : '';
  const after = WORD_CHAR.test(text[caret] || '') ? ' ' : '';
  insertIntoEditor(before + word + after, caret, caret);
  const start = caret + before.length;
  insertCaret = null;
  pickedBounds = { start: start, end: start + word.length };
  currentHighlightWord = RhymeCore.normalizeWord(word);
  markPickedWord();
  return true;
}

// The editor is hidden behind a preview, where a change would be unseen.
// setRangeText ignores readOnly, so a page that is read-only (live editing
// paused, or waiting for a reload) would change and lose the word.
function canEditLyrics() {
  const isPreviewOpen = window.PagePreview && window.PagePreview.isOpen();
  return !isPreviewOpen && !textareaEl.readOnly;
}

// Returns false when there is no picked word to replace. The swapped-in word
// stays picked, so a second word swaps it again: the writer can try several
// in place while the list stays on the word they started from.
function replacePickedWord(word) {
  console.assert(typeof word === 'string', 'replacePickedWord: word must be a string');
  if (!pickedBounds || typeof word !== 'string' || word === '') return false;
  if (!canEditLyrics()) return false;
  const start = pickedBounds.start;
  const end = pickedBounds.end;
  const replacement = matchWordCase(textareaEl.value.slice(start, end), word);
  insertIntoEditor(replacement, start, end);
  pickedBounds = { start: start, end: start + replacement.length };
  currentHighlightWord = RhymeCore.normalizeWord(replacement);
  markPickedWord();
  return true;
}

// On desktop the swap goes through the browser's own editing, so Ctrl+Z
// takes it back. On mobile the editor sits behind the Rhymes tab, and
// focusing it would pop the keyboard up, so the text is set directly.
function insertIntoEditor(text, start, end) {
  if (!isMobileView()) {
    textareaEl.focus();
    textareaEl.setSelectionRange(start, end);
    if (document.execCommand('insertText', false, text)) return;
  }
  textareaEl.setRangeText(text, start, end, 'end');
  textareaEl.dispatchEvent(new Event('input', { bubbles: true }));
}

// ── Definition popup ──

const DEFINITION_ENDPOINT = '/api/define/';
const DEFINITION_TIMEOUT_MS = 8000;
const DEFINITION_UNAVAILABLE_TEXT = 'Definitions are unavailable right now. Try again in a moment.';
const MAX_DEFINITIONS_SHOWN = 3;
const HTTP_NOT_FOUND = 404;
// Set when the popup opens over its chip rather than under it, so it grows
// from the chip's side.
const DEFINITION_ABOVE_CLASS = 'is-above';

// The chip a meaning was opened from without a mouse. Focus goes back to it
// when the meaning closes, so a keyboard or screen reader keeps its place.
let definitionOpener = null;

function closeDefinition() {
  var overlay = document.querySelector('.def-overlay');
  var popup = document.querySelector('.def-popup');
  var hadFocus = popup && popup.contains(document.activeElement);
  if (overlay) overlay.remove();
  if (popup) popup.remove();
  if (hadFocus && definitionOpener && definitionOpener.isConnected) definitionOpener.focus();
  definitionOpener = null;
}

// Escape closes an open meaning wherever focus is. A mouse leaves focus on
// the chip, inside the rhymes panel, and the panel would close behind the
// meaning instead. Caught first, so nothing else hears this Escape.
document.addEventListener('keydown', function closeDefinitionOnEscape(event) {
  if (event.key !== 'Escape' || !document.querySelector('.def-popup')) return;
  event.preventDefault();
  event.stopPropagation();
  closeDefinition();
}, true);

// Grey bars in the shape of a meaning (renderDefinition): the word, how it
// sounds, then two kinds of word with their meanings.
function definitionSkeletonLine(className, width) {
  return '<div class="' + className + '"><span class="skeleton-line">'
    + '<span class="skeleton-bar" style="width:' + width + '"></span></span></div>';
}

const DEFINITION_SKELETON_HTML = '<div class="skeleton-set skeleton-wait" role="status" aria-label="Loading meaning">'
  + '<div aria-hidden="true">'
  + definitionSkeletonLine('def-word', '40%')
  + definitionSkeletonLine('def-phonetic', '28%')
  + definitionSkeletonLine('def-pos', '18%')
  + definitionSkeletonLine('def-meaning', '92%')
  + definitionSkeletonLine('def-meaning', '74%')
  + definitionSkeletonLine('def-pos', '14%')
  + definitionSkeletonLine('def-meaning', '84%')
  + '</div></div>';

// opener is the chip to return focus to; null when a mouse opened it, so
// focus is left where the pointer put it.
function showDefinition(word, anchorEl, opener = null) {
  closeDefinition();

  var overlay = document.createElement('div');
  overlay.className = 'def-overlay';
  overlay.addEventListener('click', closeDefinition);
  document.body.appendChild(overlay);

  var popup = document.createElement('div');
  popup.className = 'def-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', 'Meaning of ' + word);
  popup.tabIndex = -1;
  popup.innerHTML = DEFINITION_SKELETON_HTML;
  document.body.appendChild(popup);
  if (opener) {
    definitionOpener = opener;
    popup.focus();
  }

  // Position popup (desktop only, mobile uses bottom sheet via CSS)
  if (!isMobileView() && anchorEl) {
    var rect = anchorEl.getBoundingClientRect();
    var popupWidth = 320;
    var left = rect.left;
    var top = rect.bottom + 8;
    if (left + popupWidth > window.innerWidth - 16) {
      left = window.innerWidth - popupWidth - 16;
    }
    if (top + 280 > window.innerHeight - 16) {
      top = rect.top - 288;
      popup.classList.add(DEFINITION_ABOVE_CLASS);
    }
    popup.style.left = Math.max(8, left) + 'px';
    popup.style.top = Math.max(8, top) + 'px';
  }

  fetchDefinition(word)
    .then(function renderIntoPopup(entry) {
      popup.innerHTML = entry
        ? renderDefinition(entry)
        : '<div class="def-error">No definition found for "' + escapeHtml(word) + '"</div>';
    })
    .catch(function showLookupFailure() {
      popup.innerHTML = '<div class="def-error">' + DEFINITION_UNAVAILABLE_TEXT + '</div>';
    });
}

// Hovering back over a word should not fetch it again. Failed lookups are
// dropped from the cache so the next hover retries.
const definitionCache = new Map();

// Resolves to a definition entry, or null when the word genuinely has no
// entry. Rejects only when the lookup itself failed, so an outage is never
// reported to the user as a missing word.
function fetchDefinition(word) {
  const key = word.toLowerCase();
  if (definitionCache.has(key)) return definitionCache.get(key);
  const url = DEFINITION_ENDPOINT + encodeURIComponent(word);
  const lookup = fetch(url, { signal: AbortSignal.timeout(DEFINITION_TIMEOUT_MS) })
    .then(function readDefinitionResponse(resp) {
      if (resp.ok) return resp.json();
      if (resp.status === HTTP_NOT_FOUND) return null;
      throw new Error('definition lookup failed with status ' + resp.status);
    });
  definitionCache.set(key, lookup);
  lookup.catch(function forgetFailedLookup() {
    definitionCache.delete(key);
  });
  return lookup;
}

function renderDefinition(entry) {
  var html = '<div class="def-word">' + escapeHtml(entry.word) + '</div>';
  if (entry.phonetic) {
    html += '<div class="def-phonetic">' + escapeHtml(entry.phonetic) + '</div>';
  }

  var meanings = entry.meanings || [];
  var shown = 0;
  for (var i = 0; i < meanings.length && shown < MAX_DEFINITIONS_SHOWN; i++) {
    var rendered = renderMeaning(meanings[i], MAX_DEFINITIONS_SHOWN - shown);
    if (rendered.count === 0) continue;
    html += '<div class="def-pos">' + escapeHtml(meanings[i].partOfSpeech) + '</div>';
    html += rendered.html;
    shown += rendered.count;
  }

  return html;
}

function renderMeaning(meaning, remaining) {
  var definitions = (meaning.definitions || []).slice(0, remaining);
  var html = '';
  for (var i = 0; i < definitions.length; i++) {
    html += '<div class="def-meaning">' + escapeHtml(definitions[i].definition) + '</div>';
    if (definitions[i].example) {
      html += '<div class="def-example">"' + escapeHtml(definitions[i].example) + '"</div>';
    }
  }
  return { html: html, count: definitions.length };
}

resizeHandleEl.addEventListener('pointerdown', handleResizeStart);
document.addEventListener('pointermove', handleResizeMove);
document.addEventListener('pointerup', handleResizeEnd);
document.addEventListener('pointercancel', handleResizeEnd);

// ── Mobile tabs ──

const LYRICS_TAB = 'lyrics';

// Hiding the editor while iOS is still building a selection leaves the OS
// hunting for somewhere to put it, and it lands on the header — the page
// title ends up selected with drag handles. Collapsing and dropping focus
// while the textarea is still on screen ends the gesture cleanly.
function endEditorSelection() {
  const caret = textareaEl.selectionStart;
  textareaEl.setSelectionRange(caret, caret);
  textareaEl.blur();
}

// Only how the rhymes were opened or closed is sent, never the word.
function trackRhymesSwitch(isOpening, via) {
  if (!via) return;
  trackEvent(isOpening ? 'rhymes_panel_open' : 'rhymes_panel_close', { via });
}

// tab is 'lyrics' or 'rhymes'. On a phone each fills the screen; via names
// what switched it (chip, swipe, x), so the count can tell how writers reach
// their rhymes.
function switchMobileTab(tab, via) {
  console.assert(typeof tab === 'string', 'switchMobileTab: tab must be a string');
  if (typeof tab !== 'string') return;
  const isOpening = tab !== LYRICS_TAB;
  // Switching between them leaves the side panel.
  if (window.SidePanel) window.SidePanel.close();
  if (mainEl.classList.contains('show-rhymes') !== isOpening) trackRhymesSwitch(isOpening, via);
  const tabButtons = mobileTabsEl.querySelectorAll('.mobile-tab');
  for (let i = 0; i < tabButtons.length; i++) {
    const button = tabButtons[i];
    const buttonTab = button.dataset.tab;
    button.classList.toggle('active', buttonTab === tab);
  }
  // Swap immediately and fade the incoming panel in; a delayed swap
  // shows a blank desk, and a lingering inline opacity:0 would hide
  // the rhymes panel after a mobile-to-desktop resize.
  // On its side the rhymes sit beside the lyrics, so the bar under the
  // lyrics stays.
  setBottomNavOffScreen(tab !== LYRICS_TAB && !isSidewaysView());
  if (tab !== LYRICS_TAB) endEditorSelection();

  mainEl.classList.remove('show-lyrics', 'show-rhymes');
  mainEl.classList.add('show-' + tab);
  var lyricsPanel = document.querySelector('.lyrics-panel');
  var incoming = tab === LYRICS_TAB ? lyricsPanel : rhymesPanelEl;
  // A swipe already slid the panel in under the finger (tab-swipe.js);
  // fading it from nothing after that reads as a blink.
  if (via !== 'swipe') {
    incoming.style.opacity = '0';
    void incoming.offsetWidth;
    incoming.style.opacity = '1';
  }
  // A rhyme swapped in from the rhymes changed the text while the editor
  // had no layout, so its margins could not be measured until now.
  if (!isOpening) updateGutters();
}

mobileTabsEl.addEventListener('click', function handleTabClick(event) {
  const clicked = event.target;
  const tabButton = clicked.closest('.mobile-tab');
  if (!tabButton) return;
  switchMobileTab(tabButton.dataset.tab);
});

// ── Bottom navigation (mobile) ──

// Null until the first placement, which runs either way: desktop moves the
// page's buttons into the bar under the lyrics.
let controlsAreInBottomNav = null;

// The controls are moved rather than duplicated, so their ids stay unique and
// the listeners bound at startup keep working in either position.
function placeControlsForViewport() {
  const wantsBottomNav = isMobileView();
  if (wantsBottomNav === controlsAreInBottomNav) return;

  if (wantsBottomNav) {
    barSwitchesEl.append(toggleBtn, rhymeSchemeToggleEl, internalRhymeToggleEl);
    barPlacesEl.append(notebookBtn, createBtn);
    headerEl.insertBefore(userAreaEl, headerEl.firstElementChild);
    const [shareBtn, pageActionsEl] = barActionEls;
    panelHeaderEl.insertBefore(shareBtn, presenceHeaderEl);
    panelHeaderEl.insertBefore(pageActionsEl, presenceHeaderEl);
  } else {
    headerActionsEl.append(notebookBtn, createBtn);
    lyricSwitchesEl.append(toggleBtn, rhymeSchemeToggleEl, internalRhymeToggleEl);
    lyricBarActionsEl.append(...barActionEls);
    headerRightEl.appendChild(userAreaEl);
  }
  controlsAreInBottomNav = wantsBottomNav;
}

function setBottomNavDucked(isDucked) {
  bottomNavEl.classList.toggle('ducked', isDucked);
}

function setBottomNavOffScreen(isOffScreen) {
  bottomNavEl.classList.toggle('off-screen', isOffScreen);
}

// The bar belongs to the top of the page, or anywhere it would not stand on
// the writing. Reading the scroll direction instead looked the same until the
// keyboard arrived: iOS shrinks the editor, the clamped scrollTop reads as an
// upward scroll, and the bar came back over the writing and stayed there.
// Position cannot be argued with. Being scrolled at all is not enough on its
// own: a tap that centers a short lyric scrolls it a little, and the bar then
// stayed away with nothing under it.
// A phone on its side is so short that the writing nearly always reaches the
// bar, so it ducked at the first scroll and the rhymes chip took its place.
// There the bar stays.
function handleEditorScrollForNav() {
  if (isSidewaysView()) {
    setBottomNavDucked(false);
    return;
  }
  const scrollTop = lyricsAreaEl.scrollTop;
  const barTop = lyricsAreaEl.clientHeight - bottomNavEl.offsetHeight;
  const writingReachesBar = writingEnd - scrollTop > barTop;
  setBottomNavDucked(scrollTop > 0 && writingReachesBar);
}

// Fades each edge only while some of the page is hidden past it.
function updateEditorFade() {
  const hiddenBelow = editorContentEnd - lyricsAreaEl.scrollTop -
    lyricsAreaEl.clientHeight;
  lyricsAreaEl.classList.toggle('has-more-below', hiddenBelow > EDITOR_FADE_SLACK_PX);
  lyricsAreaEl.classList.toggle('has-more-above', lyricsAreaEl.scrollTop > EDITOR_FADE_SLACK_PX);
}

// The bar floats over the editor, so the editor has to know how much of its
// own floor is spoken for. Measured rather than declared: the height depends
// on whether a label wraps and on the home-indicator inset. Desktop hides the
// bar outright, so it measures zero there without asking about the viewport.
function publishBottomNavHeight() {
  document.documentElement.style.setProperty(
    '--bottom-nav-height', bottomNavEl.offsetHeight + 'px');
  resizeEditorToContent();
}

// ── Keyboard-aware resize on mobile ──

// Sent on window whenever the fit changes the app's height. A turn ends with
// the fit after the browser's own resize, so whatever measured the screen on
// that resize (Apple's glass bar, glass-bar.js) measures again on this.
const APP_FITTED_EVENT = 'app-fitted';

function setAppHeight(appContent, height) {
  if (appContent.style.height === height) return;
  appContent.style.height = height;
  window.dispatchEvent(new Event(APP_FITTED_EVENT));
}

function pageScrolls() {
  return Boolean(window.PageScroll && window.PageScroll.isOn());
}

function fitAppToVisualViewport() {
  const appContent = document.getElementById('app-content');
  if (!appContent) return;
  // A window widened past the mobile breakpoint would otherwise keep the
  // narrow height it was last fitted to, and leave the desk showing below.
  // So would a page that scrolls as a whole (page-scroll.js), and sending
  // it back to its top would undo the writer's scroll.
  if (!isMobileView() || pageScrolls()) {
    setAppHeight(appContent, '');
    return;
  }
  setAppHeight(appContent, window.visualViewport.height + 'px');

  // The app is already sized to the space the keyboard leaves, so the
  // document behind it never needs to move. iOS scrolls it anyway when it
  // raises the keyboard, which drags the header off the top of the screen
  // and leaves the desk showing under the app.
  window.scrollTo(0, 0);
}

// A keyboard shows as the visible area losing at least this much height. A
// browser's own toolbar sliding away changes it by far less.
const KEYBOARD_MIN_HEIGHT_PX = 150;
let tallestViewportHeight = window.visualViewport ? window.visualViewport.height : 0;
let measuredViewportWidth = window.innerWidth;

function isKeyboardUp() {
  const { height } = window.visualViewport;
  // Turning the phone changes the height without a keyboard, so start over.
  if (window.innerWidth !== measuredViewportWidth) {
    measuredViewportWidth = window.innerWidth;
    tallestViewportHeight = 0;
  }
  tallestViewportHeight = Math.max(tallestViewportHeight, height);
  return tallestViewportHeight - height >= KEYBOARD_MIN_HEIGHT_PX;
}

// A keyboard only comes up for a field, so a short window with nothing typed
// into is not one. Without this, dragging a narrow desktop window shorter
// would hide the bar. The page title is a field too: Create puts the caret
// there, and the bar must go under the keyboard as it does for the words.
function isTextFieldFocused() {
  const { activeElement } = document;
  if (!activeElement) return false;
  return activeElement.matches('textarea, input') || activeElement.isContentEditable;
}

// The keyboard covers the tool bar instead of pushing it up above itself, so
// the writing keeps the room. The height is measured every time, so a
// rotation resets it even when nothing is focused.
function hideBottomNavUnderKeyboard() {
  const hasKeyboardHeight = isKeyboardUp();
  const isUp = hasKeyboardHeight && isMobileView() && isTextFieldFocused();
  bottomNavEl.classList.toggle('keyboard-up', isUp);
}

// The rhymes chip, or the note standing in for it, whichever shows.
function findShownChip() {
  return [document.getElementById('rhymes-chip'), document.getElementById('rhymes-button-note')]
    .find(el => el && el.offsetHeight > 1);
}

// The middle, which a press growing the chip doesn't move.
function readMiddleY(el) {
  const box = el.getBoundingClientRect();
  return box.top + box.height / 2;
}

function isGliding(el) {
  return el.getAnimations().some(animation => animation.transitionProperty === 'translate');
}

// The chip hangs from the app's floor, and iOS reports the keyboard coming or
// going in one step, so the floor, and the chip with it, jumped most of the
// screen. The chip starts from where it was instead, and its own transition
// slides it the whole way. Apple's copy (glass-buttons.js) follows that
// transition too. A browser's toolbar sliding away moves the floor a little at
// a time, and there the chip just keeps up.
function glideChipThrough(refit) {
  const chip = isMobileView() && !isMotionReduced() ? findShownChip() : null;
  if (!chip) {
    refit();
    return;
  }
  const wasKeyboardUp = bottomNavEl.classList.contains('keyboard-up');
  const wasGliding = isGliding(chip);
  const from = readMiddleY(chip);
  refit();
  const isKeyboardMoving = bottomNavEl.classList.contains('keyboard-up') !== wasKeyboardUp;
  if (!isKeyboardMoving && !wasGliding) return;

  chip.style.transition = 'none';
  const distance = from - readMiddleY(chip);
  const [restX, restY = '0px'] = getComputedStyle(chip).translate.split(' ');
  chip.style.translate = `${restX} ${parseFloat(restY) + distance}px`;
  // Read, so the browser takes this as the start of the slide.
  getComputedStyle(chip).translate;
  chip.style.transition = '';
  chip.style.translate = '';
}

// Only a resize changes how much room the writing has. Scrolling the visual
// viewport does not, so it re-fits without disturbing where the writer is.
function handleViewportResize() {
  const wasKeyboardUp = bottomNavEl.classList.contains('keyboard-up');
  glideChipThrough(() => {
    // The chip over a scrolling page is placed by this, so it must be fresh.
    // A resize can come before its script has loaded.
    if (window.KeyboardInset) window.KeyboardInset.apply();
    hideBottomNavUnderKeyboard();
    fitAppToVisualViewport();
  });
  // Safari's address bar shrinking is a resize too. Bringing the caret back
  // on screen then would fight the scroll that shrank it.
  const isBrowserBar = pageScrolls() && !wasKeyboardUp && !bottomNavEl.classList.contains('keyboard-up');
  if (isBrowserBar) return;
  requestAnimationFrame(isKeyboardRisingAfterTap() ? centerTappedLineNow : revealCaretLine);
}

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportResize);
  window.visualViewport.addEventListener('scroll', fitAppToVisualViewport);
}

// Turning the phone: iOS sends its resize while the visible area still has
// the old height, and no second one once it settles. The app was then left
// sized to the sideways height when turned back upright: the bottom half of
// the screen empty and the bar gone with it. So for a moment after a turn,
// the fit runs again every frame, each time reading the height afresh.
const TURN_SETTLE_MS = 600;
let turnSettleUntil = 0;

function refitWhileTurning() {
  fitAppToVisualViewport();
  hideBottomNavUnderKeyboard();
  if (performance.now() < turnSettleUntil) requestAnimationFrame(refitWhileTurning);
}

function handleTurn() {
  const isSettling = performance.now() < turnSettleUntil;
  turnSettleUntil = performance.now() + TURN_SETTLE_MS;
  if (!isSettling) requestAnimationFrame(refitWhileTurning);
  // Open rhymes cover the bar when upright and sit beside it on the side.
  setBottomNavOffScreen(mainEl.classList.contains('show-rhymes') && !isSidewaysView());
  handleEditorScrollForNav();
}

window.matchMedia('(orientation: portrait)').addEventListener('change', handleTurn);
window.addEventListener('orientationchange', handleTurn);

// ── First-run guidance ──

// A blank page has no word to click yet, so the hint points at the rhymes
// that come by themselves once a line is done.
const RHYME_HINT_TOUCH =
  'Write a line. When you start the next one, rhymes for its last word show under Rhymes.';
const RHYME_HINT_POINTER =
  'Write a line. When you start the next one, rhymes for its last word show up.';
const EMPTY_RESULTS_TOUCH = 'Tap a word in your lyrics<br>and its rhymes appear here';
const EMPTY_RESULTS_POINTER = 'Click a word to see its rhymes';

// The tap/click wording follows the pointer, not the viewport width: a narrow
// desktop window is still a mouse, and a wide tablet is still a finger.
function isTouchPrimary() {
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

// The blank page's greeting lives in index.html so the pad reads correctly
// before this runs; only its rhyme hint is set here, where the pointer is
// known.
function showFirstRunGuidance() {
  const isTouch = isTouchPrimary();
  document.getElementById('blank-greeting-hint').textContent =
    isTouch ? RHYME_HINT_TOUCH : RHYME_HINT_POINTER;

  const emptyState = resultsEl.querySelector('.empty-state');
  if (emptyState) {
    emptyState.innerHTML = isTouch ? EMPTY_RESULTS_TOUCH : EMPTY_RESULTS_POINTER;
  }
}

showFirstRunGuidance();

// Back to what a new visitor sees: no picked word, no quoted lyric line, and
// the pointer to click a word.
function resetRhymesPanel() {
  // A slide still running would leave the redrawn list mid-slide.
  stopGroupRoll();
  clearLookup();
  currentHighlightWord = '';
  pickedBounds = null;
  insertCaret = null;
  currentResults = null;
  baseWord = '';
  baseResults = null;
  selectedWordEl.textContent = '';
  selectedContextEl.textContent = '';
  tabRhymeWordEl.textContent = '';
  announceShownWord('', 'empty');
  const pointer = isTouchPrimary() ? EMPTY_RESULTS_TOUCH : EMPTY_RESULTS_POINTER;
  resultsEl.innerHTML = '<div class="empty-state">' + pointer + '</div>';
  markPickedWord();
  focusedMark = null;
  applyRhymeFocus();
}

window.resetRhymesPanel = resetRhymesPanel;

// Fills the rhymes panel for a word the writer did not pick, so the sample
// verse arrives with the panel already at work. It leaves focus and the caret
// alone: nothing should jump or raise a keyboard on first load. A word linked
// from a rhyme page is in no line, so it comes with no bounds and no context.
function showRhymesForWord(word, bounds) {
  clearLookup();
  insertCaret = null;
  pickHighlightWord(word, bounds, false);
  selectedContextEl.textContent = bounds ? getWordContext(textareaEl.value, bounds.start) : '';
  if (!canSearchRhymes()) {
    showPendingRhymes(word);
    ensureRhymeData();
    return;
  }
  renderResults(word, findRhymes(word));
}

window.showRhymesForWord = showRhymesForWord;

let resizeRAF = null;

function handleWindowResize() {
  placeControlsForViewport();
  publishBottomNavHeight();
  if (resizeRAF) cancelAnimationFrame(resizeRAF);
  resizeRAF = requestAnimationFrame(function remeasureAfterResize() {
    remeasureIfWidthChanged();
    resizeRAF = null;
  });
}

placeControlsForViewport();
publishBottomNavHeight();
window.addEventListener('resize', handleWindowResize);

// Moving the controls in or out of the bar changes its height, and so does
// signing in, which adds a third and fourth column of labels to wrap.
if (window.ResizeObserver) {
  new ResizeObserver(publishBottomNavHeight).observe(bottomNavEl);
}
// The observer answers a frame late. An extension's buttons coming or going
// come with a screen change, so the bar is measured at once and the rhymes
// chip resting on it takes the new height as part of the new screen, with no
// slide: it was shown again with the old height (measuring lays the page
// out), and sliding to the new one moved it while the screen slid in.
function placeOnNewBarHeight() {
  const chip = document.getElementById('rhymes-chip');
  if (!chip) {
    publishBottomNavHeight();
    return;
  }
  chip.style.transition = 'none';
  publishBottomNavHeight();
  getComputedStyle(chip).translate;
  chip.style.transition = '';
}
document.addEventListener('bottom-bar-change', placeOnNewBarHeight);

// The scroller keeps its size while a margin eases open, so its observer never
// hears the text column beside it narrowing. Placed once, the rhyme letters
// would drift over the text until the ease ended; following it frame by frame
// keeps them at their lines. Where the column keeps its width this does nothing.
const easingSheetWidths = new Set();
let gutterEaseRAF = null;

function isSheetWidthTransition(event) {
  return event.propertyName.startsWith(SHEET_WIDTH_PROPERTY_PREFIX);
}

function followGutterEase() {
  remeasureIfWidthChanged();
  gutterEaseRAF = requestAnimationFrame(followGutterEase);
}

function startFollowingGutterEase(event) {
  if (!isSheetWidthTransition(event)) return;
  easingSheetWidths.add(event.propertyName);
  if (gutterEaseRAF === null) gutterEaseRAF = requestAnimationFrame(followGutterEase);
}

function stopFollowingGutterEase(event) {
  if (!isSheetWidthTransition(event)) return;
  easingSheetWidths.delete(event.propertyName);
  if (easingSheetWidths.size > 0) return;
  cancelAnimationFrame(gutterEaseRAF);
  gutterEaseRAF = null;
  remeasureIfWidthChanged();
}

const lyricsPanelEl = document.querySelector('.lyrics-panel');
lyricsPanelEl.addEventListener('transitionrun', startFollowingGutterEase);
lyricsPanelEl.addEventListener('transitionend', stopFollowingGutterEase);
lyricsPanelEl.addEventListener('transitioncancel', stopFollowingGutterEase);

// Signing in changes the header's height and the keyboard changes the visible
// viewport; neither fires a window resize, and both change the floor the
// editor has to reach.
if (window.ResizeObserver) {
  new ResizeObserver(function onEditorAreaResize() {
    resizeEditorToContent();
    remeasureIfWidthChanged();
  }).observe(lyricsAreaEl);
}

// A new text size in iPhone Settings re-wraps the lines while every box keeps
// its width, so nothing above hears it. This box is one root font size wide.
// Forgetting the width too lets an editor hidden right now catch up when it
// comes back.
function watchTextSize() {
  if (!window.ResizeObserver) return;
  const ruler = document.createElement('div');
  ruler.className = 'text-size-ruler';
  ruler.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ruler);
  new ResizeObserver(function onTextSizeChange() {
    lastMeasuredWidth = null;
    remeasureIfWidthChanged();
  }).observe(ruler);
}
watchTextSize();

// Initialize mobile view with lyrics tab
if (isMobileView()) {
  switchMobileTab(LYRICS_TAB);
}

setInterval(function pollTextChanges() {
  if (textareaEl.value !== lastTextValue) {
    lastTextValue = textareaEl.value;
    updateGutters();
    renderHighlight();
  }
}, POLL_INTERVAL_MS);

// ── Init ──
async function fetchWordArray(path, label) {
  const resp = await fetch(path);
  if (!resp.ok) throw new Error(label + ': failed to fetch ' + path);
  const words = await resp.json();
  console.assert(Array.isArray(words), label + ': words must be an array');
  return words;
}

async function loadWordSet(path, label) {
  return new Set(await fetchWordArray(path, label));
}

// The list's order is its frequency ranking, so a word's index is its rank.
function buildWordRanks(words) {
  const ranks = new Map();
  for (let rank = 0; rank < words.length; rank++) {
    if (!ranks.has(words[rank])) ranks.set(words[rank], rank);
  }
  return ranks;
}

// Ranking is wanted whether or not the English filter is on, so the ranks are
// built here rather than beside the filter that shares the file.
async function loadEnglishWords() {
  const words = await fetchWordArray(DATA_URLS.englishWords,'loadEnglishWords');
  englishWords = new Set(words);
  wordRanks = buildWordRanks(words);
  rankedEnglishWords = words;
}

async function loadNameWords() {
  nameWords = await loadWordSet(DATA_URLS.nameWords,'loadNameWords');
}

async function loadCrudeWords() {
  crudeWords = await loadWordSet(DATA_URLS.crudeWords,'loadCrudeWords');
}

async function loadBlocklist() {
  blocklist = await loadWordSet(DATA_URLS.blocklist,'loadBlocklist');
}

// An open margin is already asking for the data, so it is fetched now rather
// than on the next interaction. Both margins start open, so this is every load
// unless the writer has switched them off this session. A restored draft or
// the sample verse arrives through storage.js, which dispatches an input
// event of its own.
if (syllablesVisible || rhymeSchemeVisible || internalRhymesVisible) ensureRhymeData();
