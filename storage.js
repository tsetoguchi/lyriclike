const HTTP_UNAUTHORIZED = 401;
const DEFAULT_TITLE = 'Untitled';
const DRAFT_STORAGE_KEY = 'swag_draft';
// Set once a visitor has cleared the sample verse or written over it.
const SAMPLE_SEEN_KEY = 'sample_seen';
// Set once a visitor has picked a word in the sample, so the hint that asked
// them to stays gone after a reload brings the sample back.
const SAMPLE_HINT_SEEN_KEY = 'sample_hint_seen';
// Set once this device has reported its first typed word to analytics.
const FIRST_WRITE_KEY = 'first_write_tracked';
// Set once this device has reported its first save to an account.
const FIRST_SAVE_KEY = 'first_save_tracked';
// SAMPLE_VERSE and SAMPLE_PICKED_WORD, shown to a first-time visitor so the
// counts and rhyme letters are on screen before they have written anything,
// come from sample-verse.js.
// The sample's name, shown while it is up and never saved. It lives here, not
// in sample-verse.js, because the notebook names pages with it on every visit
// and a cached older copy of that file would leave it undefined.
const SAMPLE_TITLE = 'Nobody Home';
// A rhyme page links here as /?rhymes=word to open the editor on that word.
const LINKED_WORD_PARAM = 'rhymes';
const LINKED_WORD_PATTERN = /^[a-z][a-z']{0,39}$/;
const FOCUS_DELAY_MS = 50;
const LYRIC_TITLE_LABEL = 'Title';
const DELETE_LYRIC_HEADING = 'Delete page';
const LEAVE_LYRIC_HEADING = 'Leave page';
const RENAME_HEADING = 'Rename page';
const PLACEHOLDER_TITLE = 'Untitled';
const CREATE_ACCOUNT_MESSAGE =
  'Your Notebook saves every page you write, so you can pick it up again on '
  + 'any device.';

const CONFLICT_MESSAGE = 'Someone else changed this page.';
// A page nobody else has can only have moved on in this person's other tab
// or device.
const OWN_CONFLICT_MESSAGE = 'This page was changed in another tab or device.';
const NO_LIVE_SESSION_MESSAGE = 'Reload the page to edit it.';
const PAUSED_MESSAGE = 'Live editing is paused. You can read this page.';
const PAUSED_COPY_MESSAGE = 'Live editing is paused, so your newest words are saved as a new page.';
const LOST_ACCESS_MESSAGE =
  'You no longer have access to this page. Your text is saved as a new page.';
const SONGS_FAILED_MESSAGE = "Couldn't open your songs. They're safe.";
const RETRY_LOAD_LABEL = 'Try again';
// Hides the blank page, which would read as songs that are gone (styles.css).
const LOAD_FAILED_CLASS = 'songs-load-failed';
const UNAVAILABLE_MESSAGE = "This page isn't available to this account.";
const COPY_SUFFIX = ' (my copy)';
const MAX_TITLE_LENGTH = 300;
// HTTP_NOT_FOUND comes from app.js: the scripts share one global scope.
const HTTP_CONFLICT = 409;
const HTTP_FORBIDDEN = 403;
const HTTP_OVER_LIMIT = 402;
const HTTP_OK = 200;
const REPLACE_NOT_READY = 'not-ready';
const LIMIT_KIND_PAGES = 'pages';
const LIMIT_ANSWER_DELETE = 'delete';
const PAGE_LIMIT_STATUS = 'Not saved: page limit';
const LEAVE_BLOCKED_HEADING = 'Leave this page?';
const LEAVE_BLOCKED_MESSAGE =
  "This page isn't saved because you're at the page limit. Leave it anyway?";
// A 4001 from a live room reloads the page; a stale cache must not loop it.
const RELOAD_GUARD_KEY = 'live_reloaded_at';
const RELOAD_GUARD_MS = 60 * 1000;
// Leaving a live page waits for its room to save the newest words.
const UNSAVED_LEAVE_MESSAGE =
  "Your newest words on this page aren't saved yet, so it stays open. Try again in a moment.";
// A live draft whose page could not be fetched at load tries again this often.
const REOPEN_RETRY_MS = 5000;
const SIGN_OUT_HEADING = 'Log out';
// Said when a tap needs the server and there is no connection.
const OFFLINE_HEADING = "You're offline";
const OFFLINE_MESSAGE = 'Connect to the internet and try again.';
const OFFLINE_SAVE_STATUS = 'Offline';
const REQUEST_FAILED_HEADING = "That didn't work";
const REQUEST_FAILED_MESSAGE = 'Something went wrong. Try again in a moment.';
const SAVE_FAILED_STATUS = 'Not saved.';
const RETRY_SAVE_LABEL = 'Try again';
const SAVE_PROBLEM_CLASS = 'is-problem';
// How long "Saved" stays before it clears itself.
const SAVED_NOTE_MS = 3000;
let savedNoteTimer = null;
const UNSAVED_SIGN_OUT_MESSAGE =
  "Your newest words on this page aren't saved yet, most likely because you're offline. "
  + "If you log out now, they're lost.";
// The room saves at most every 5 seconds, so signing out waits for one save
// and a little more.
const SIGN_OUT_WAIT_MS = 8000;
// A fetch started by pressing a row is only used by a click that follows
// soon after; older than this, its page may have changed since.
const PREFETCH_MAX_AGE_MS = 3000;
// What openLyric answers when the request itself failed.
const REQUEST_FAILED = 0;
// What openLyric answers when the page came but was not shown: another page
// was asked for meanwhile, or the writer had started typing.
const NOT_SHOWN = -1;

let currentLyricId = crypto.randomUUID();
let currentTitle = 'Untitled';
let lastSavedBody = '';
let saveTimer = null;
// The server's count of saves for the open page, sent with each save so one
// that lost a race is refused instead of erasing the other. null means the
// page is not on the server yet, and its first save creates it.
let currentRevision = null;
// One save at a time: a second save sent before the first answers would carry
// the same revision and be refused against the first. It waits here instead.
let saveInFlight = null;
let saveQueued = false;
let queuedForce = false;
// The body of a save that got no answer. It may have landed, so a 409 that
// carries exactly this body is our own save, not someone else's.
let unansweredBody = null;
// What the server holds when a save was refused, until the writer picks
// whose version to keep. Saving waits while it is set.
let pendingConflict = null;
// The next save is a "Keep mine", saving over their words on purpose. The
// save says so, so the server can tell it from an ordinary one.
let isKeepMineSave = false;
// A new page the server refused at the page limit. Its words stay in the
// draft, and saving waits until a page is deleted.
let blockedPageId = null;
// Whose the open page is and how many people have it. Sharing (sharing.js)
// reads it for the Share button, the "Shared by" line and the poll.
let currentPageInfo = { role: 'owner', shareCount: 0, ownerName: '' };
// The page the extension hook last heard about, so 'page-changed' fires once
// per page and not on every header refresh.
let lastAnnouncedPageId = null;
// The page fetch a press on a list row started, waiting for its click.
let prefetchedLyric = null;
// The page the last notebook tap asked for, until it is on screen. A newer
// tap replaces it, which stops the older one from trying again.
let wantedLyricId = null;

function setPageInfo(lyric) {
  currentPageInfo = {
    role: lyric.role === 'editor' ? 'editor' : 'owner',
    shareCount: Number(lyric.share_count) || 0,
    ownerName: typeof lyric.owner_name === 'string' ? lyric.owner_name : '',
  };
  refreshSharingUi();
}

// sharing.js loads after this file, so the first calls, from a restored
// draft, come before it is there.
function refreshSharingUi() {
  if (typeof refreshPageSharing === 'function') refreshPageSharing();
}

// live.js loads after this file, so early calls find no session yet. Not
// named liveSession: live.js sets window.liveSession, which would replace a
// global function of that name.
function currentLiveSession() {
  return window.liveSession || null;
}

function isLive() {
  const session = currentLiveSession();
  return Boolean(session && session.isLive());
}

// Whether the page on screen is live, or waiting to reopen live: its draft
// says so, and a reload reopens it from the device's local copy (live.js).
// It outlasts a signed-out close, so signing back in picks the page up.
let isLiveDraft = false;
// Set while the page on screen is read-only for a reason this file gave:
// live.js did not load, or live editing is paused for a co-writer. Nothing
// can be typed there, so leaving it loses nothing.
let isEditorLocked = false;
// Set while the live room holds the page read-only (a full room, too many
// tabs), so the end of a replace does not unlock it.
let isRoomReadOnly = false;
// The savedAt of the local copy the stored draft's words come from, so a
// reload can tell which of the two is newer, and that copy's words. Typing
// before the first sync moves the draft's body on but leaves these, so a
// reload whose copy is newer still knows what that typing was added to.
// null when there is none.
let liveCopyStamp = null;
let liveCopyText = null;
// The text the room had saved at that copy: the base a reload falls back to
// when the copy itself is gone. A few seconds of typing can then repeat, but
// nothing is lost.
let liveConfirmedText = null;
// What the page had on its way out past the last copy that landed, as a
// base64 Yjs update (live.js saveOnLeaving). null once a copy holds it.
let liveDelta = null;

function forgetLiveCopyMarks() {
  liveCopyStamp = null;
  liveCopyText = null;
  liveConfirmedText = null;
  liveDelta = null;
}

function closeLiveSession() {
  isLiveDraft = false;
  forgetLiveCopyMarks();
  if (currentLiveSession()) currentLiveSession().close();
  // A page locked for want of a live session (showLyric) unlocks once
  // another page is on screen.
  unlockEditor();
}

// Signed out mid-session: off the room, but the local copy stays.
function suspendLiveSession() {
  if (currentLiveSession()) currentLiveSession().close({ keepCopy: true });
}

function liveHasLocalCopy() {
  const session = currentLiveSession();
  return Boolean(session && session.hasLocalCopy());
}

// Signing out and deleting the account leave no live words on the device.
// forgetAllCopies never rejects.
function forgetLiveCopies() {
  const session = currentLiveSession();
  if (session) session.forgetAllCopies();
}

// The room saves a live page, and one waiting to reopen live; a REST save
// would only meet it as a 409.
function isRoomSaved() {
  return isLiveDraft || isLive();
}

// Up here, not with the rest of the sample code, because naming the page
// reads it and the notebook can be drawn before that code runs.
let sampleShowing = false;

function askForLyricName({ heading, confirmLabel, value }) {
  return Dialog.open({
    heading,
    confirmLabel,
    field: { label: LYRIC_TITLE_LABEL, value },
  });
}

// Signed out, a new page would have no notebook to live in, so Create page asks
// for an account instead, in the sign-in modal's first step.
// currentUser is null only once the sign-in check has answered.
async function promptForAccount() {
  if (window.openAuthModal) {
    await window.openAuthModal({ message: CREATE_ACCOUNT_MESSAGE });
  } else if (window.startSignIn) {
    window.startSignIn();
  }
}

async function handleCreateClick() {
  if (window.currentUser === null) {
    await promptForAccount();
    return;
  }
  await createLyric();
}

// Fetches a page and puts it on screen. Returns the fetch's status, or 0 when
// the request itself failed. The new page is only shown once the save waiting
// on the page being left is done, so its last words are not lost; the fetch
// runs alongside that save rather than after it. The row lights up at once,
// its title pulses while the page is slow to come, and it goes back to the
// open page if this one does not open.
// With onlyIfUnused, the page is only shown while the pad is still unused.
async function loadLyric(id, { onlyIfUnused = false } = {}) {
  NotebookList.mark(id);
  wantedLyricId = id;
  const loadingTimer = setTimeout(() => NotebookList.markLoading(id), readMotionMs('--delay-loading-show'));
  const status = await openLyricWhenOnline(id, onlyIfUnused);
  clearTimeout(loadingTimer);
  if (wantedLyricId === id) {
    wantedLyricId = null;
    NotebookList.markLoading(null);
  }
  // A newer tap's row stays lit while its page is on the way.
  NotebookList.mark(wantedLyricId || currentLyricId);
  return status;
}

// With no connection the page can't come yet, so it is asked for again once
// the device is back online, unless another page was asked for meanwhile.
async function openLyricWhenOnline(id, onlyIfUnused) {
  let status = await openLyric(id, onlyIfUnused);
  while (status === REQUEST_FAILED && isOffline() && wantedLyricId === id) {
    await waitForOnline();
    if (wantedLyricId !== id) return status;
    status = await openLyric(id, onlyIfUnused);
  }
  return status;
}

function isOffline() {
  return navigator.onLine === false;
}

function waitForOnline() {
  return new Promise(resolve => window.addEventListener('online', resolve, { once: true }));
}

// The open page itself is fetched only after its save lands: fetched during
// it, the older words would come back and replace the newer ones.
// The editor stays open while the page is on its way, so what is typed then is
// saved too before it goes. A page that comes after a newer tap is dropped, or
// it would replace the page the writer has moved on to.
async function openLyric(id, onlyIfUnused = false) {
  const isOpenPage = id === currentLyricId;
  const early = isOpenPage ? null : takePrefetchedLyric(id) || fetchLyric(id);
  if (!await flushSave()) return 0;
  let res;
  try {
    res = await (early || fetchLyric(id));
  } catch {
    return 0;
  }
  if (!res.ok) return res.status;
  const lyric = await res.json();
  if (wantedLyricId !== id) return NOT_SHOWN;
  if (onlyIfUnused && !isPadUnused()) return NOT_SHOWN;
  // The open page again, and written in since: the screen is the newer one.
  const isScreenNewer = hasUnsavedEdits() || lyric.revision < currentRevision;
  if (isOpenPage && !isRoomSaved() && isScreenNewer) return res.status;
  if (!await saveWordsTypedMeanwhile()) return REQUEST_FAILED;
  if (wantedLyricId !== id) return NOT_SHOWN;

  showLyric(lyric);
  Sidebar.close();
  return res.status;
}

// Writing can go on during the save itself, so it is asked again after.
async function saveWordsTypedMeanwhile() {
  if (isRoomSaved()) return flushSave();
  while (hasWordsAtRisk()) {
    if (!await flushSave()) return false;
  }
  return true;
}

function fetchLyric(id) {
  const fetching = fetch(`/api/lyrics/${id}`);
  // A fetch nobody ends up waiting for must not fail as an unhandled rejection.
  fetching.catch(() => {});
  return fetching;
}

// Pressing a row starts its fetch, so the time until the click lands is not
// spent waiting.
function prefetchLyric(id) {
  if (id === currentLyricId) return;
  prefetchedLyric = { id, startedAt: Date.now(), fetching: fetchLyric(id) };
}

function takePrefetchedLyric(id) {
  const prefetched = prefetchedLyric;
  prefetchedLyric = null;
  if (!prefetched || prefetched.id !== id) return null;
  if (Date.now() - prefetched.startedAt > PREFETCH_MAX_AGE_MS) return null;
  return prefetched.fetching;
}

// The revision and the saved text are set before the input event, which
// would otherwise schedule a save of text that is already on the server.
function showLyric(lyric) {
  // The page already live on screen: its room has newer words than this
  // copy, and writing it into the editor would send it to everyone as typing.
  const session = currentLiveSession();
  if (lyric.live && session && session.isLiveFor(lyric.id)) return refreshLivePageInfo(lyric);
  // Off the old page's room before its editor changes, so nothing of the new
  // page is ever sent there.
  closeLiveSession();
  // Before the input event below, so its draft is marked live.
  isLiveDraft = Boolean(lyric.live);
  if (lyric.id !== currentLyricId) clearPageNotice();
  currentLyricId = lyric.id;
  currentTitle = lyric.title;
  currentRevision = lyric.revision;
  lastSavedBody = lyric.body;
  unansweredBody = null;
  clearConflict();
  if (lyric.role) setPageInfo(lyric);

  const textarea = document.getElementById('lyrics');
  textarea.value = lyric.body;
  textarea.dispatchEvent(new Event('input'));

  setSaveIndicator('');
  updatePanelHeader();
  if (session) session.follow(lyric);
  // Live, but live.js did not load: the words would be kept from the REST
  // save and from the room alike, so the page is read-only until a reload.
  // A co-writer with live editing off may only read (spec §8).
  if (isLiveDraft && !session) lockEditor(NO_LIVE_SESSION_MESSAGE);
  else if (isPausedForMe(lyric)) lockEditor(PAUSED_MESSAGE);
}

function isPausedForMe(lyric) {
  return lyric.role === 'editor' && !lyric.live;
}

// The title too: a paused co-writer's rename would be refused.
function setEditorReadOnly(isReadOnly) {
  document.getElementById('lyrics').readOnly = isReadOnly;
  document.getElementById('lyrics-panel-title').contentEditable = isReadOnly ? 'false' : 'true';
}

function lockEditor(message) {
  isEditorLocked = true;
  freezeUntilReload(message);
}

function unlockEditor() {
  if (isEditorLocked) PageNotice.hide();
  isEditorLocked = false;
  setEditorReadOnly(false);
}

// A live draft reopened without live.js may hold unsaved words, so it is
// frozen without the lock flag: leaving stays refused until a reload.
function freezeUntilReload(message = NO_LIVE_SESSION_MESSAGE) {
  setEditorReadOnly(true);
  PageNotice.show(message);
}

// live.js asks when reconnects keep failing. A refused upgrade looks like a
// dropped socket, so the page asks the server: still live, keep trying; not
// live (the switch went off), the words are saved the REST way, which for a
// co-writer means read-only or a page of their own; gone, they are kept.
async function checkStillLive() {
  const id = currentLyricId;
  let res;
  try {
    res = await fetch(`/api/lyrics/${id}`);
  } catch {
    return;
  }
  if (id !== currentLyricId || !isLive()) return;
  if (res.status === HTTP_NOT_FOUND) return leaveUnavailableLivePage(id);
  if (!res.ok) return;
  const lyric = await res.json();
  if (lyric.live) return;
  closeLiveSession();
  reconcileAsRest(lyric);
}

async function leaveUnavailableLivePage(id) {
  const screen = document.getElementById('lyrics').value;
  const hasUnsaved = await currentLiveSession().hasUnsavedWords(id, screen);
  if (id === currentLyricId) window.livePage.onUnavailable({ hasUnsaved });
}

function refreshLivePageInfo(lyric) {
  if (lyric.role) setPageInfo(lyric);
  NotebookList.mark(currentLyricId);
}

// A new page is on screen but not on the server, so its first save creates it.
function startBlankPage(title) {
  // A page still on its way must not land on top of this one.
  wantedLyricId = null;
  closeLiveSession();
  clearPageNotice();
  clearTimeout(saveTimer);
  currentLyricId = crypto.randomUUID();
  currentTitle = title;
  currentRevision = null;
  lastSavedBody = '';
  unansweredBody = null;
  clearConflict();
  setPageInfo({});

  const textarea = document.getElementById('lyrics');
  textarea.value = '';
  textarea.dispatchEvent(new Event('input'));
  setSaveIndicator('');
  updatePanelHeader();
  // The page left behind is no longer the open one, so a folded group can
  // put it away.
  NotebookList.mark(currentLyricId);
}

// No name is asked for up front: the cursor starts in the title, and a page
// left unnamed stays Untitled.
async function createLyric() {
  holdTitleForNewPage();
  if (await openEmptyUntitledPage()) return;
  const isAllowed = !window.SiteLimits
    || await window.SiteLimits.askAtLimit('pages', NotebookList.ownPageCount());
  if (!isAllowed) return releaseHeldTitle();
  trackEvent('page_created');

  if (!await flushSave()) return releaseHeldTitle();
  const typed = readHeldTitle();
  startBlankPage(typed.name || DEFAULT_TITLE);
  // The word picked on the last page isn't on this one.
  window.resetRhymesPanel();
  Sidebar.close();
  placeHeldTitle(typed);
  saveDraft();

  await saveNewLyric();
}

// One blank Untitled page is enough, so Create page goes back to it rather
// than making another. True when it did; false leaves the title held.
async function openEmptyUntitledPage() {
  if (isOpenPageEmptyUntitled()) return showOpenPageForWriting();
  const id = await findEmptyUntitledPageId();
  if (!id) return false;
  // Drawing the page wipes the title if the cursor has left it.
  const typedBefore = readHeldTitle();
  if (await loadLyric(id) !== HTTP_OK) return false;
  window.resetRhymesPanel();
  const typed = readHeldTitle();
  placeHeldTitle(typed.name || typed.isEntered ? typed : typedBefore);
  return true;
}

// Read from the screen, not the list: the list may be from before the
// writer's last words or rename.
function isOpenPageEmptyUntitled() {
  return currentPageInfo.role === 'owner'
    && currentTitle === DEFAULT_TITLE
    && document.getElementById('lyrics').value === '';
}

function showOpenPageForWriting() {
  isTitleHeld = false;
  titleEl.textContent = titleForDisplay(currentTitle);
  Sidebar.close();
  titleEl.focus();
  return true;
}

// The list is fetched fresh, since a page may have been written in on
// another device. The open page is left out; the screen has its newest words.
async function findEmptyUntitledPageId() {
  const lyrics = await NotebookList.load();
  if (!lyrics) return null;
  const page = lyrics.find(
    lyric => lyric.id !== currentLyricId && isEmptyUntitledPage(lyric));
  return page ? page.id : null;
}

function isEmptyUntitledPage(lyric) {
  return !lyric.shared && Boolean(lyric.is_empty) && lyric.title === DEFAULT_TITLE;
}

// iPhone Safari raises the keyboard only for a focus made during the tap
// itself, so the title is taken before the waits in createLyric.
function holdTitleForNewPage() {
  isTitleHeld = true;
  titleEl.textContent = '';
  titleEl.focus();
}

// Enter while Create waits: the new page's words have nowhere to go yet, so
// they start on a line of their own under the name. A last line break is only
// drawn with another after it, so the title ends in a spare one.
function startHeldWords() {
  titleEl.classList.add(HELD_WORDS_CLASS);
  const range = window.getSelection().getRangeAt(0);
  range.deleteContents();
  const lineBreak = document.createTextNode('\n');
  range.insertNode(lineBreak);
  if (!titleEl.textContent.endsWith('\n\n')) titleEl.append('\n');
  window.getSelection().collapse(lineBreak, 1);
}

// What is typed so far for the page on its way: its name and, once Enter was
// pressed, its first words.
function readHeldTitle() {
  // Browsers type some spaces as no-break ones in an editable title.
  const text = titleEl.textContent.replace(/\u00a0/g, ' ').replace(/\n$/, '');
  const [firstLine, ...lines] = text.split('\n');
  return {
    name: firstLine.trim().slice(0, MAX_TITLE_LENGTH),
    words: lines.join('\n'),
    isEntered: lines.length > 0,
  };
}

// The page is open. A name still being typed stays in the title, and is saved
// when the cursor leaves it; after Enter the writer goes on in the words.
function placeHeldTitle({ name, words, isEntered }) {
  isTitleHeld = false;
  titleEl.classList.remove(HELD_WORDS_CLASS);
  if (isEntered || (name && titleEl.textContent === '')) titleEl.textContent = name;
  titleEl.focus();
  if (!isEntered) return;
  const textarea = document.getElementById('lyrics');
  textarea.focus();
  if (!words) return;
  textarea.value = words;
  textarea.setSelectionRange(words.length, words.length);
  // Bubbles as typing does, so question-card.js knows someone is writing.
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

// No new page opened, so the page still open gets its own title back.
function releaseHeldTitle() {
  isTitleHeld = false;
  titleEl.classList.remove(HELD_WORDS_CLASS);
  titleEl.textContent = titleForDisplay(currentTitle);
  if (document.activeElement === titleEl) titleEl.blur();
}

// A lyric someone has just named belongs in the notebook straight away, even
// with no words in it yet, so this save goes out with an empty body.
function saveNewLyric() {
  return performSave({ force: true });
}

// Sharing needs the page on the server. A fresh one goes out now, empty if
// nothing is typed yet. False when it could not be saved.
async function ensurePageOnServer() {
  await waitForSaves();
  if (currentRevision !== null) return true;
  clearTimeout(saveTimer);
  await saveNewLyric();
  await waitForSaves();
  return currentRevision !== null;
}

// The server treats both the same way: the owner's call deletes the page,
// an editor's only takes them off it. Only the words differ.
async function deleteLyric({ id, title, shared, owner_name: ownerName }) {
  if (isOffline()) return tellOffline();
  const confirmed = await Dialog.open(shared
    ? {
      heading: LEAVE_LYRIC_HEADING,
      message: `You'll lose access to "${titleForName(title)}". ${ownerName || 'Its owner'} keeps it.`,
      confirmLabel: 'Leave',
      danger: true,
    }
    : {
      heading: DELETE_LYRIC_HEADING,
      message: `"${titleForName(title)}" will be deleted, along with everything written in it. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
  if (!confirmed) return;

  if (id === currentLyricId) {
    clearTimeout(saveTimer);
    await waitForSaves();
  }
  const res = await sendDelete(id);
  // Not found means it is gone already, deleted on another device.
  const isGone = res && (res.ok || res.status === HTTP_NOT_FOUND);
  if (!isGone) {
    // The page is still there, so the save held back for the delete goes out.
    if (id === currentLyricId && hasUnsavedEdits()) scheduleSave();
    return tellRequestFailed(res);
  }

  if (id === currentLyricId) startBlankPage(DEFAULT_TITLE);
  else if (!shared && isPageBlocked()) saveBlockedPage();

  NotebookList.load();
}

// The server's answer, or null when the request itself failed.
async function sendDelete(id) {
  try {
    return await fetch(`/api/lyrics/${id}`, { method: 'DELETE' });
  } catch {
    return null;
  }
}

async function tellRequestFailed(res) {
  if (!res) return tellOffline();
  if (res.status === HTTP_UNAUTHORIZED && window.handleSessionExpired) {
    window.handleSessionExpired();
    return undefined;
  }
  return Dialog.open({
    heading: REQUEST_FAILED_HEADING,
    message: REQUEST_FAILED_MESSAGE,
    confirmLabel: 'OK',
    noCancel: true,
  });
}

// Nothing was changed, so the page and the notebook stay as they are.
async function tellOffline() {
  await Dialog.open({
    heading: OFFLINE_HEADING,
    message: OFFLINE_MESSAGE,
    confirmLabel: 'OK',
    noCancel: true,
  });
}

function isPageBlocked() {
  return blockedPageId !== null && blockedPageId === currentLyricId;
}

// Deleting a page makes room, so the page held back goes out now.
function saveBlockedPage() {
  blockedPageId = null;
  performSave({ force: true });
}

// Only the first refusal of a page shows the dialog, so typing on does not
// bring it back on every pause. Not awaited: the save ends now, so nothing
// waiting on it sits behind the dialog. Leaving the page asks over it.
function holdAtPageLimit(pageId, limit) {
  const isFirstRefusal = blockedPageId !== pageId;
  blockedPageId = pageId;
  clearTimeout(saveTimer);
  setSaveIndicator(PAGE_LIMIT_STATUS);
  if (isFirstRefusal) showPageLimitDialog(limit).catch(() => {});
}

async function showPageLimitDialog(limit) {
  if (!window.SiteLimits) return;
  const answer = await window.SiteLimits.showLimitDialog({ kind: LIMIT_KIND_PAGES, limit });
  if (answer === LIMIT_ANSWER_DELETE) NotebookList.open();
}

async function askToLeaveBlockedPage() {
  const answer = await Dialog.open({
    heading: LEAVE_BLOCKED_HEADING,
    message: LEAVE_BLOCKED_MESSAGE,
    confirmLabel: 'Leave anyway',
    danger: true,
  });
  return answer === true;
}

function sendRename(id, title) {
  return fetch(`/api/lyrics/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
}

async function renameLyric(id, oldTitle) {
  if (isOffline()) return tellOffline();
  const entered = await askForLyricName({ heading: RENAME_HEADING, confirmLabel: 'Rename', value: oldTitle });
  if (entered === null) return;
  const newTitle = entered.trim().slice(0, MAX_TITLE_LENGTH);
  if (!newTitle || newTitle === oldTitle) return;

  if (id === currentLyricId) {
    currentTitle = newTitle;
    updatePanelHeader();
    saveDraft();
    await renameCurrentPage();
    NotebookList.refreshIfBehind();
    return;
  }

  // On a failure the list keeps the name the server has.
  const res = await sendRename(id, newTitle).catch(() => null);
  if (!res || !res.ok) return tellRequestFailed(res);
  NotebookList.load();
}

// A rename touches only the title, so it never bumps the revision or runs
// into someone else's words. A page not on the server yet has nothing to
// rename; its create goes out instead, carrying the name. One whose create
// is still on its way is renamed once that lands.
// Names the server has not taken yet, by page. They go out again after the next
// save that works and when the connection is back; saving words alone would say
// "Saved" with the old name still on the server.
const unsentTitles = new Map();

async function sendUnsentTitles() {
  for (const [pageId, title] of [...unsentTitles]) {
    unsentTitles.delete(pageId);
    const res = await sendRename(pageId, title).catch(() => null);
    if (res && res.ok) {
      if (pageId === currentLyricId) showSaved();
      NotebookList.refreshIfBehind();
    } else if (!res || res.status !== HTTP_NOT_FOUND) {
      // A newer name given meanwhile wins.
      if (!unsentTitles.has(pageId)) unsentTitles.set(pageId, title);
      if (pageId === currentLyricId) showTitleFailure();
    }
  }
}

function showTitleFailure() {
  if (isOffline()) setSaveIndicator(OFFLINE_SAVE_STATUS);
  else showSaveProblem(renameCurrentPage);
}

window.addEventListener('online', sendUnsentTitles);

async function renameCurrentPage() {
  const pageId = currentLyricId;
  if (isLive()) {
    currentLiveSession().rename(currentTitle);
    return;
  }
  await waitForSaves();
  if (pageId !== currentLyricId) return;
  if (currentRevision === null) {
    await performSave({ force: true });
    return;
  }

  const title = currentTitle;
  unsentTitles.delete(pageId);
  setSaveIndicator('Saving...');
  try {
    const res = await sendRename(pageId, title);
    if (!res.ok) unsentTitles.set(pageId, title);
    if (pageId !== currentLyricId) return;
    if (res.status === HTTP_UNAUTHORIZED) {
      setSaveIndicator('Log in to save');
      if (window.handleSessionExpired) window.handleSessionExpired();
      return;
    }
    if (!res.ok) {
      showSaveProblem(renameCurrentPage);
      return;
    }
    showSaved();
  } catch {
    unsentTitles.set(pageId, title);
    if (pageId === currentLyricId) showTitleFailure();
  }
}

function scheduleSave() {
  if (!window.currentUser) return;
  // The room saves a live page; the draft still records it.
  if (isRoomSaved()) return;
  if (isPageBlocked()) return;
  clearTimeout(saveTimer);
  setSaveIndicator('Unsaved');
  saveTimer = setTimeout(performSave, 1000);
}

// Saves the open page's words. Only one save is on the wire at a time; one
// asked for meanwhile goes out when it answers, on the new revision. `force`
// saves even an empty or unchanged body: a new page, a rename of a page not on
// the server yet, and "Keep mine" all need that.
function performSave({ force = false } = {}) {
  if (!window.currentUser) return Promise.resolve();
  if (isPageBlocked()) return Promise.resolve();
  if (saveInFlight) {
    saveQueued = true;
    queuedForce = queuedForce || force;
    return saveInFlight;
  }
  saveInFlight = sendSave(force).finally(() => {
    saveInFlight = null;
    if (!saveQueued) return undefined;
    const again = queuedForce;
    saveQueued = false;
    queuedForce = false;
    return performSave({ force: again });
  });
  return saveInFlight;
}

// A save that could not go out for want of a connection: its page, and
// whether it was forced (a new page, which has to reach the server even
// empty). null when none is waiting.
let saveWaitingForOnline = null;

// Offline, the words are kept on this device (saveDraft), so the save is
// not a failure yet: it goes out again once the device is back online.
function showSaveFailure(pageId, force) {
  if (!isOffline()) {
    showSaveProblem(saveNow);
    return;
  }
  setSaveIndicator(OFFLINE_SAVE_STATUS);
  const waiting = saveWaitingForOnline;
  const isForced = force || Boolean(waiting && waiting.pageId === pageId && waiting.force);
  saveWaitingForOnline = { pageId, force: isForced };
}

function saveWhenBackOnline() {
  const waiting = saveWaitingForOnline;
  saveWaitingForOnline = null;
  if (!waiting || waiting.pageId !== currentLyricId) return;
  performSave({ force: waiting.force });
}

window.addEventListener('online', saveWhenBackOnline);

// Resolves once no save is on the wire or waiting to follow one.
async function waitForSaves() {
  while (saveInFlight) await saveInFlight;
}

// Sends the save the 1-second timer is holding, then waits for it. Called
// before leaving a page, so the timer cannot fire on the next one. Words
// caught in an unresolved conflict are kept as a page of their own. Returns
// false when that failed, and the page must stay open so nothing is lost.
async function flushSave() {
  if (isLive()) return flushLivePage();
  // Offline at load, waiting to reopen live: its words are not safe to leave.
  if (isLiveDraft && !isEditorLocked) {
    PageNotice.show(UNSAVED_LEAVE_MESSAGE);
    return false;
  }
  if (pendingConflict) return keepMineAsCopy();
  clearTimeout(saveTimer);
  saveTimer = null;
  if (hasUnsavedEdits()) await performSave();
  await waitForSaves();
  // Checked after the save: a page reopened from its draft learns only now.
  if (isPageBlocked()) return askToLeaveBlockedPage();
  // Someone else's words came back instead of an answer.
  if (pendingConflict) return keepMineAsCopy();
  // The save failed. The draft kept on this device holds one page, so the next
  // page would write over the only copy of these words.
  if (hasWordsAtRisk()) {
    PageNotice.show(UNSAVED_LEAVE_MESSAGE);
    return false;
  }
  return true;
}

// Whether the screen holds writing the server lacks. The sample, and a new
// page with nothing in it, hold none. Signed out, nothing is ever saved.
function hasWordsAtRisk() {
  if (!window.currentUser || isLive() || !hasUnsavedEdits() || isSampleShowing()) return false;
  if (isPageBlocked()) return false;
  return !isEmptyNewPage();
}

function isEmptyNewPage() {
  return currentRevision === null && document.getElementById('lyrics').value.trim() === '';
}

// Leaving a live page waits for the room to save its words, or stays, and
// says so where phones show it.
async function flushLivePage() {
  const isSaved = await currentLiveSession().flush();
  if (!isSaved) PageNotice.show(UNSAVED_LEAVE_MESSAGE);
  return isSaved;
}

// Signing out ends this device's copy of a live page. Words on their way
// get a few seconds to reach the room; if they cannot (offline), the
// writer decides whether to lose them.
async function confirmSignOut() {
  // Words behind the conflict bar would go with the draft at sign-out, so
  // they are kept as a page of their own first.
  if (pendingConflict && !await keepMineAsCopy()) return askToLogOutAnyway();
  // Its last save goes out first, so a page over the limit can ask.
  if (!isLiveDraft) return await flushSave() || (hasWordsAtRisk() && askToLogOutAnyway());
  if (isLive() && await currentLiveSession().flush(SIGN_OUT_WAIT_MS)) return true;
  return askToLogOutAnyway();
}

async function askToLogOutAnyway() {
  const answer = await Dialog.open({
    heading: SIGN_OUT_HEADING,
    message: UNSAVED_SIGN_OUT_MESSAGE,
    confirmLabel: 'Log out anyway',
    danger: true,
  });
  return answer === true;
}

// The sample verse is not the visitor's writing, so it goes out as an empty
// page. The answer is only used if its page is still the one open: a slow
// save on one page must not hand its revision to the next.
async function sendSave(force) {
  // A live page is saved by its room; a REST save would only meet it as a 409.
  if (isRoomSaved()) return;
  if (pendingConflict) return;
  const typed = document.getElementById('lyrics').value;
  if (!force) {
    // A new page waits for its first words. A saved one the writer emptied is
    // saved empty, or the old words would come back.
    if (isEmptyNewPage()) return;
    if (isSampleShowing()) return;
    if (typed === lastSavedBody) return;
  }
  const body = isSampleShowing() ? '' : typed;
  const pageId = currentLyricId;
  const isCreate = currentRevision === null;
  const payload = isCreate ? { title: currentTitle, body } : { body, base_revision: currentRevision };
  if (isKeepMineSave && !isCreate) payload.overwrite = true;
  isKeepMineSave = false;

  setSaveIndicator('Saving...');
  let res;
  try {
    res = await fetch(`/api/lyrics/${pageId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    unansweredBody = body;
    if (pageId === currentLyricId) showSaveFailure(pageId, force);
    return;
  }
  if (pageId !== currentLyricId) return;

  if (res.status === HTTP_UNAUTHORIZED) {
    setSaveIndicator('Log in to save');
    if (window.handleSessionExpired) window.handleSessionExpired();
    return;
  }
  if (res.ok) {
    const { revision, live } = await res.json();
    savedAs(body, revision);
    sendUnsentTitles();
    if (live) goLiveFromRest();
    // A new page can change the account's limits (an invite's reward).
    if (isCreate) document.dispatchEvent(new CustomEvent('page-created', { detail: { id: pageId } }));
    // Words of the writer's own reached the server (question-card.js). A page
    // that just went live is the room's from here, so it doesn't count.
    if (!live && body.trim()) document.dispatchEvent(new Event('save-worked'));
    return;
  }
  if (res.status === HTTP_CONFLICT) {
    const theirs = await res.json();
    // A create that meets an existing page keeps the conflict bar: there
    // is no earlier text of ours to rebase from.
    if (theirs.live && !isCreate) return goLiveAfterConflict(theirs, body);
    handleConflict(theirs, body);
    return;
  }
  // Live editing went off while this co-writer had words to save (a live
  // draft reopened the REST way): they become a page of their own. Only the
  // server's own answer says so; a 403 from the edge is an ordinary failure.
  if (res.status === HTTP_FORBIDDEN && !isCreate && await isPausedAnswer(res)) {
    saveAsNewPage({ message: PAUSED_COPY_MESSAGE });
    return;
  }
  if (res.status === HTTP_NOT_FOUND) {
    // A create that is refused means the id is someone else's. An update that
    // is refused means the page was deleted, or its owner took this person
    // off it, while they were typing.
    saveAsNewPage({ message: isCreate ? null : LOST_ACCESS_MESSAGE });
    return;
  }
  if (res.status === HTTP_OVER_LIMIT) {
    const refusal = await res.json().catch(() => null);
    if (pageId === currentLyricId) holdAtPageLimit(pageId, refusal && refusal.limit);
    return;
  }
  showSaveProblem(saveNow);
}

async function isPausedAnswer(res) {
  try {
    return (await res.json()).error === 'paused';
  } catch {
    return false;
  }
}

function savedAs(body, revision) {
  trackEventOnce(FIRST_SAVE_KEY, 'first_save');
  lastSavedBody = body;
  currentRevision = revision;
  unansweredBody = null;
  saveDraft();
  showSaved();
  refreshSharingUi();
  ReviewPrompt.afterSave(body);
}

function showSaved() {
  setSaveIndicator('Saved');
  savedNoteTimer = setTimeout(() => setSaveIndicator(''), SAVED_NOTE_MS);
  NotebookList.refreshIfBehind();
}

// A save that landed but whose answer was lost comes back as a 409 against
// itself. That one is adopted, and anything typed since goes out on top.
function handleConflict(theirs, sentBody) {
  if (unansweredBody !== null && theirs.body === unansweredBody) {
    savedAs(theirs.body, theirs.revision);
    if (document.getElementById('lyrics').value !== lastSavedBody) saveQueued = true;
    return;
  }
  if (theirs.body === sentBody) {
    savedAs(theirs.body, theirs.revision);
    return;
  }
  pendingConflict = theirs;
  clearTimeout(saveTimer);
  setSaveIndicator('Not saved');
  const isOnlyMine = currentPageInfo.role === 'owner' && currentPageInfo.shareCount === 0;
  PageNotice.show(isOnlyMine ? OWN_CONFLICT_MESSAGE : CONFLICT_MESSAGE, [
    { label: 'Load their version', onClick: loadTheirVersion },
    { label: 'Keep mine', onClick: keepMine },
  ], { closable: false });
}

function clearConflict() {
  if (!pendingConflict) return;
  pendingConflict = null;
  PageNotice.hide();
}

function copyTitle(title) {
  return title.slice(0, MAX_TITLE_LENGTH - COPY_SUFFIX.length) + COPY_SUFFIX;
}

// Creates a page holding `body` under a fresh id. Returns whether it landed.
async function createCopy(title, body) {
  try {
    const res = await fetch(`/api/lyrics/${crypto.randomUUID()}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: copyTitle(title), body }),
    });
    if (res.status === HTTP_OVER_LIMIT) await showPageLimitDialog(null);
    return res.ok;
  } catch {
    return false;
  }
}

// "Load their version": the writer's words become a new page first, so
// nothing is lost either way. The clipboard would be overwritten and forgotten.
async function loadTheirVersion() {
  const theirs = pendingConflict;
  if (!theirs) return;
  if (!await keepMineAsCopy()) return;
  showLyric({ id: currentLyricId, ...theirs });
  saveDraft();
  NotebookList.load();
}

// Saves the words on screen as their own page, leaving this one to whoever
// changed it. Returns whether that worked; on failure the conflict stays up.
async function keepMineAsCopy() {
  if (!pendingConflict) return true;
  setSaveIndicator('Saving...');
  const copied = document.getElementById('lyrics').value;
  if (!await createCopy(currentTitle, copied)) {
    // No button here: the conflict bar still holds the two choices.
    showSaveProblem();
    return false;
  }
  setSaveIndicator('');
  clearConflict();
  // They are safe in the copy, so leaving does not save them a second time.
  lastSavedBody = copied;
  return true;
}

// "Keep mine": saves over their version on purpose.
function keepMine() {
  const theirs = pendingConflict;
  if (!theirs) return;
  currentRevision = theirs.revision;
  clearConflict();
  isKeepMineSave = true;
  performSave({ force: true });
}

// The page went live while this tab saved it the REST way (shared from
// another device, or the switch just turned on). Live from here: the last
// text the server took is the base, and anything typed since is rebased
// onto the room's text, so the conflict bar never shows.
function goLiveFromRest() {
  const session = currentLiveSession();
  if (!session || isLiveDraft) return;
  // A paused co-writer's poll found the switch back on.
  unlockEditor();
  clearTimeout(saveTimer);
  saveTimer = null;
  saveQueued = false;
  queuedForce = false;
  clearConflict();
  setSaveIndicator('');
  isLiveDraft = true;
  session.open({ id: currentLyricId, body: lastSavedBody, title: currentTitle });
  writeDraft();
}

// The poll found the page live. A save still on its way would land after
// live mode took the last saved words as its base, and its words would be
// rebased in a second time, so live mode waits for it.
async function goLiveWhenSaved() {
  const id = currentLyricId;
  try {
    await waitForSaves();
  } catch {
    // A failed save leaves the older base; the rebase keeps the words.
  }
  if (id === currentLyricId) goLiveFromRest();
}

// A save refused because the page went live. If the refused save, or one
// whose answer was lost, is what the server holds, it landed and is the
// base; otherwise the last save that landed is.
function goLiveAfterConflict(theirs, sentBody) {
  if (theirs.body === sentBody || theirs.body === unansweredBody) lastSavedBody = theirs.body;
  currentRevision = theirs.revision;
  unansweredBody = null;
  goLiveFromRest();
}

// The owner shared the page on screen and it is live now. The save due (or
// on its way) goes first, so live mode starts from what the server holds.
async function goLiveAfterShare(id) {
  if (id !== currentLyricId || isLiveDraft) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    await performSave();
    await waitForSaves();
  } catch {
    // A failed save leaves the older base; the rebase keeps the words.
  }
  if (id === currentLyricId && !isLiveDraft) goLiveFromRest();
}

// The page on screen can no longer be saved where it is, so its words move to
// a new page of the writer's own. The save that follows creates it.
function saveAsNewPage({ message }) {
  closeLiveSession();
  currentLyricId = crypto.randomUUID();
  currentTitle = copyTitle(currentTitle);
  currentRevision = null;
  lastSavedBody = '';
  unansweredBody = null;
  setPageInfo({});
  updatePanelHeader();
  saveDraft();
  saveQueued = true;
  queuedForce = true;
  if (message) PageNotice.show(message);
}

// Whether the words on screen differ from what the server last had.
function hasUnsavedEdits() {
  return document.getElementById('lyrics').value !== lastSavedBody;
}

// A synced live page writes its local copy, and the draft follows once
// that is on disk (followLocalCopy), so a reload never finds the two out
// of step.
function saveDraft() {
  if (liveHasLocalCopy()) {
    currentLiveSession().saveLocalCopy();
    return;
  }
  writeDraft();
}

function writeDraft() {
  // The sample is not the visitor's writing, and a draft holding it would
  // make them look like a returning visitor next time. The revision and
  // whether there are unsaved edits come back with it on reload.
  if (isSampleShowing()) return;
  const draft = JSON.stringify({
    id: currentLyricId,
    title: currentTitle,
    body: document.getElementById('lyrics').value,
    revision: currentRevision,
    dirty: hasUnsavedEdits(),
    info: currentPageInfo,
    live: isLiveDraft,
    copyAt: liveCopyStamp,
    copyText: liveCopyText,
    liveBase: liveConfirmedText,
    liveDelta,
  });
  // Full or blocked storage must not stop the save to the server after this.
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, draft);
  } catch (err) {
    console.error(err);
  }
}

// The local copy is on disk, so the draft can show its words. While
// synced, a co-writer's words may already be on screen past the copy, so
// the draft waits for the next copy rather than hold words the copy lacks.
// Off sync (after a signed-out close), only this person's typing can differ.
function followLocalCopy({ id, stamp, text, confirmed }) {
  if (id !== currentLyricId || !isLiveDraft) return;
  if (document.getElementById('lyrics').value !== text && liveHasLocalCopy()) return;
  liveCopyStamp = stamp;
  liveCopyText = text;
  liveConfirmedText = confirmed;
  liveDelta = null;
  writeDraft();
}

// The page is going (pagehide, hidden): the draft is written now, with the
// changes past the last copy that landed, since the copy on its way may not.
function keepDraftOnLeaving({ id, stamp, text, confirmed, delta }) {
  if (id !== currentLyricId || !isLiveDraft) return;
  liveCopyStamp = stamp;
  liveCopyText = text;
  liveConfirmedText = confirmed;
  liveDelta = delta;
  writeDraft();
}

// A notice is about the page it was shown on, so another page drops it.
function clearPageNotice() {
  document.body.classList.remove(LOAD_FAILED_CLASS);
  PageNotice.hide();
}

function setSaveIndicator(text) {
  drawSaveStatus(text);
  SavePill.follow(text);
}

function drawSaveStatus(text) {
  // A "Saved" still counting down must not wipe what is said after it.
  clearTimeout(savedNoteTimer);
  const indicator = document.getElementById('save-indicator');
  indicator.classList.remove(SAVE_PROBLEM_CLASS);
  indicator.textContent = text;
}

function saveNow() {
  return performSave({ force: true });
}

// Words that did not reach the server must not read like words that did, so
// this stands out from the quiet statuses. `retry` sends what failed again.
function showSaveProblem(retry = null) {
  drawSaveStatus('');
  const indicator = document.getElementById('save-indicator');
  const message = document.createElement('span');
  message.setAttribute('role', 'alert');
  message.textContent = SAVE_FAILED_STATUS;
  indicator.classList.add(SAVE_PROBLEM_CLASS);
  indicator.append(message);
  if (retry) indicator.append(saveRetryButton(retry));
  if (retry) SavePill.show(retry);
  else SavePill.follow('');
}

// The button goes as the new try starts, so the cursor returns to the words.
function saveRetryButton(retry) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'save-retry';
  button.textContent = RETRY_SAVE_LABEL;
  button.addEventListener('click', () => {
    document.getElementById('lyrics').focus({ preventScroll: true });
    retry();
  });
  return button;
}

// The default name is stored as a real title, but on screen it is left blank
// so the placeholder shows instead.
function titleForDisplay(title) {
  return title === DEFAULT_TITLE ? '' : title;
}

// An unnamed page takes the sample's title while the sample is up. Only the
// placeholder changes, so the sample's name is never saved as the page's.
function placeholderTitle() {
  return sampleShowing ? SAMPLE_TITLE : PLACEHOLDER_TITLE;
}

function showPlaceholderTitle() {
  document.getElementById('lyrics-panel-title').dataset.placeholder = placeholderTitle();
}

// Where a saved page is named rather than edited. A saved page is never the
// sample, so it never takes the sample's title, even while the sample is up.
function titleForName(title) {
  return titleForDisplay(title) || PLACEHOLDER_TITLE;
}

function updatePanelHeader() {
  const el = document.getElementById('lyrics-panel-title');
  if (document.activeElement !== el) el.textContent = titleForDisplay(currentTitle);
  announcePageIfChanged();
}

// A title saved somewhere else: by a co-writer in the live room, or found by
// the poll (sharing.js).
function takeRemoteTitle(title) {
  currentTitle = title;
  updatePanelHeader();
  saveDraft();
  NotebookList.refreshIfBehind();
}

// escapeHtml lives in app.js. These three scripts share one global scope, so a
// second copy here does not shadow anything — it replaces app.js's version for
// app.js's own callers too, because this file loads last. That collision has
// happened twice now; leave the single definition where it is.

// Signed out, the title lives in the draft alone, and the notebook's one row
// shows it.
async function saveTitle() {
  if (window.currentUser) {
    await renameCurrentPage();
    NotebookList.refreshIfBehind();
  } else if (window.currentUser === null) {
    NotebookList.load();
  }
}

document.getElementById('lyrics').addEventListener('input', () => {
  // A synced live page's draft goes out with its local copy (saveDraft).
  if (!liveHasLocalCopy()) writeDraft();
  scheduleSave();
});

const titleEl = document.getElementById('lyrics-panel-title');
// True while Create waits with the cursor already in the title. What shows
// there then belongs to the page about to open, not the one still open.
let isTitleHeld = false;
const HELD_WORDS_CLASS = 'has-held-words';
// A tap on the title puts the caret where it landed, as in any text field:
// selecting the whole title made a tap to fix one letter wipe it.
titleEl.addEventListener('keydown', e => {
  // Enter goes on to the words, so a new page can be named and written in
  // without reaching for the mouse.
  // While a Japanese word is being picked, Enter only picks it.
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  // While Create waits, the words on screen are still the last page's.
  if (isTitleHeld) startHeldWords();
  else document.getElementById('lyrics').focus();
});
// Erased to nothing, some browsers leave a line break in it, which would keep
// the placeholder away.
function emptyErasedTitle() {
  if (titleEl.textContent === '') titleEl.replaceChildren();
}

titleEl.addEventListener('input', emptyErasedTitle);
titleEl.addEventListener('blur', () => {
  if (isTitleHeld) return;
  // The server refuses a longer one.
  const newTitle = titleEl.textContent.trim().slice(0, MAX_TITLE_LENGTH) || DEFAULT_TITLE;
  titleEl.textContent = titleForDisplay(newTitle);
  if (newTitle !== currentTitle) {
    currentTitle = newTitle;
    saveDraft();
    saveTitle();
  }
});
document.getElementById('create-btn').addEventListener('click', handleCreateClick);
document.getElementById('new-lyric-btn').addEventListener('click', handleCreateClick);

// A sliding sidebar is put away first, or it would sit over the lit parts.
function handleTutorialClick() {
  Sidebar.close();
  const tour = isSampleShowing() ? 'sample' : 'page';
  if (window.replayCoachTour) window.replayCoachTour(tour);
}

for (const id of ['tutorial-btn', 'rail-tutorial-btn']) {
  document.getElementById(id).addEventListener('click', handleTutorialClick);
}
document.getElementById('rail-new-btn').addEventListener('click', handleCreateClick);

// One count per sidebar button (and its rail twin), so the order can follow
// what people tap. The event name says which button; there is no other data.
document.addEventListener('click', (event) => {
  const tapped = event.target instanceof Element ? event.target.closest('[data-sidebar-tap]') : null;
  if (tapped && typeof window.trackEvent === 'function') {
    window.trackEvent(tapped.dataset.sidebarTap);
  }
});
window.openNotebook = openNotebook;

// A pad holding nothing but the sample, or nothing at all, on a page the
// notebook does not have yet, is not the writer's work.
function isPadUnused() {
  const body = document.getElementById('lyrics').value;
  return (body === '' || isSampleShowing()) && !NotebookList.has(currentLyricId);
}

// Signing in lands on the page last worked on, the way a reload does, rather
// than on a blank one. Words typed before signing in stay where they are.
// Whether the notebook has been opened since this page loaded.
let hasOpenedNotebook = false;

// live.js and sharing.js load after this file, and opening the notebook
// can reopen a live page, so it waits until every script has run. Not
// readyState: it leaves 'loading' before the module scripts (live.js) run,
// and DOMContentLoaded only fires after them.
const scriptsReady = new Promise(resolve => {
  document.addEventListener('DOMContentLoaded', resolve, { once: true });
});

function whenScriptsReady() {
  return scriptsReady;
}

async function openNotebook() {
  hasOpenedNotebook = true;
  try {
    await openNotebookPage();
  } finally {
    // The splash (splash.js) holds until the page is in place.
    document.dispatchEvent(new Event('notebook-opened'));
  }
}

async function openNotebookPage() {
  await whenScriptsReady();
  refreshSharingUi();
  const lyrics = await NotebookList.load();
  await reconcileRestoredDraft();
  if (typeof openPendingShare === 'function' && await openPendingShare()) return;
  if (isPadUnused()) await openFirstSong(lyrics);
  saveSignedOutWords();
}

// `lyrics` is null when the list could not be had, and undefined when the
// sign-in ran out, which has a notice of its own. Offline, the list waits
// for the connection and asks again by itself.
async function openFirstSong(lyrics) {
  if (lyrics === null && !isOffline()) return showSongsFailed();
  if (!lyrics || lyrics.length === 0) return;
  const status = await loadLyric(lyrics[0].id, { onlyIfUnused: true });
  const isAnswered = [HTTP_OK, HTTP_UNAUTHORIZED, HTTP_NOT_FOUND, NOT_SHOWN].includes(status);
  if (!isAnswered && isPadUnused()) showSongsFailed();
}

// Opening or starting any other page gives the editor back (clearPageNotice).
function showSongsFailed() {
  document.body.classList.add(LOAD_FAILED_CLASS);
  PageNotice.show(SONGS_FAILED_MESSAGE, [
    { label: RETRY_LOAD_LABEL, onClick: () => window.location.reload() },
  ], { closable: false });
}

// Words written signed out were never saved: their saves were skipped with no
// one signed in. Without this, signing up showed them on an empty notebook,
// and they only went to the account once the writer typed again.
function saveSignedOutWords() {
  const isUnsavedPage = currentRevision === null && !NotebookList.has(currentLyricId);
  if (isUnsavedPage && !isPadUnused()) scheduleSave();
}

// What a reload put back on screen from the stored draft, until sign-in says
// whose it is. null once dealt with.
let restoredDraft = null;

// A reload shows the stored draft at once, but on a shared page it can be
// hours old. With no unsaved edits it is swapped for the page as it is now.
// With edits, its next save carries its revision, so a stale one gets the
// conflict bar instead of erasing newer work. A never-saved draft is created
// by saveSignedOutWords once the notebook opens.
async function reconcileRestoredDraft() {
  const draft = restoredDraft;
  restoredDraft = null;
  if (!draft || draft.id !== currentLyricId) return;

  if (draft.live) {
    await reopenLiveDraft(draft);
  } else if (draft.fromOldApp) {
    await checkOldAppDraft(draft.id);
  } else if (draft.revision !== null && !draft.dirty) {
    await refreshCleanDraft(draft.id);
  } else if (draft.revision !== null) {
    scheduleSave();
  }
}

// A draft of a live page goes back to its room from the device's local
// copy, so saved words are not repeated and unsaved ones are sent again.
// Off the switch, it is saved the REST way like any other draft.
async function reopenLiveDraft(draft) {
  clearTimeout(saveTimer);
  // live.js did not load. The draft may hold unsaved words, so the page
  // stays (leaving is still refused) and asks for a reload.
  if (!currentLiveSession()) return freezeUntilReload();
  let res;
  try {
    res = await fetch(`/api/lyrics/${draft.id}`);
  } catch {
    return retryReopen(draft);
  }
  if (draft.id !== currentLyricId) return;
  if (res.status === HTTP_NOT_FOUND) return keepOrDropLostDraft(draft);
  // Signed out, the reopen waits for signing in; any other failure is tried
  // again, or the page would stay unsaved and impossible to leave.
  if (res.status === HTTP_UNAUTHORIZED) return;
  if (!res.ok) return retryReopen(draft);
  const lyric = await res.json();
  if (!lyric.live) return reconcileAsRest(lyric);
  setPageInfo(lyric);
  currentRevision = lyric.revision;
  lastSavedBody = document.getElementById('lyrics').value;
  isLiveDraft = true;
  currentLiveSession().open({
    id: lyric.id, body: draft.liveBase ?? lyric.body, title: currentTitle,
    restore: { copyAt: draft.copyAt, shown: draft.shown, delta: draft.liveDelta },
  });
}

// The page could not be fetched (offline at load). It waits, saved by
// nobody, and tries again while it is still the page on screen.
function retryReopen(draft) {
  setTimeout(() => {
    if (draft.id === currentLyricId && isLiveDraft && !isLive()) reopenLiveDraft(draft);
  }, REOPEN_RETRY_MS);
}

async function keepOrDropLostDraft(draft) {
  const screen = document.getElementById('lyrics').value;
  const hasUnsaved = await currentLiveSession().hasUnsavedWords(draft.id, screen);
  if (draft.id !== currentLyricId) return;
  if (!hasUnsaved) return dropUnavailablePage();
  saveAsNewPage({ message: LOST_ACCESS_MESSAGE });
  performSave({ force: true });
}

// The page is no longer live (unshared, or the switch is off): its words
// are saved the REST way, like any other draft.
function reconcileAsRest(lyric) {
  isLiveDraft = false;
  forgetLiveCopyMarks();
  if (document.getElementById('lyrics').value === lyric.body) return showLyric(lyric);
  lastSavedBody = lyric.body;
  currentRevision = lyric.revision;
  scheduleSave();
}

// Swaps a clean draft for the page as it is now. Anything typed while the
// fetch was out wins: those words save on the draft's revision, and meet the
// conflict bar if the page moved on. The same goes for a page that is gone:
// with edits, its save turns them into "(my copy)".
async function refreshCleanDraft(id) {
  let res;
  try {
    res = await fetch(`/api/lyrics/${id}`);
  } catch {
    return;
  }
  if (id !== currentLyricId) return;
  // Typed before the sign-in check answered, no save was due for these.
  if (hasUnsavedEdits()) return scheduleSave();
  if (res.status === HTTP_NOT_FOUND) {
    dropUnavailablePage();
    return;
  }
  if (res.ok) showLyric(await res.json());
}

// A draft from before revisions says neither its revision nor whether it was
// saved. The page is fetched to find out. Missing, it was never saved (or is
// someone else's, which its first save finds out). Different, the writer
// picks whose version to keep.
async function checkOldAppDraft(id) {
  let res;
  try {
    res = await fetch(`/api/lyrics/${id}`);
  } catch {
    return;
  }
  if (!res.ok || id !== currentLyricId) return;
  const lyric = await res.json();

  if (lyric.body === document.getElementById('lyrics').value) {
    currentRevision = lyric.revision;
    lastSavedBody = lyric.body;
    saveDraft();
    return;
  }
  handleConflict(lyric, null);
}

// A page with no unsaved edits that this account cannot open is let go,
// with no copy made: a removed editor must not end up with the owner's page.
function dropUnavailablePage() {
  startBlankPage(DEFAULT_TITLE);
  saveDraft();
  PageNotice.show(UNAVAILABLE_MESSAGE);
}

// ── The open page, for the extension hook (extensions.js) ──

function currentPageSummary() {
  return {
    id: currentLyricId,
    role: currentPageInfo.role,
    live: isLiveDraft || isLive(),
    signedIn: Boolean(window.currentUser),
  };
}

// Every path that puts another page on screen ends in updatePanelHeader, so
// that is where an extension hears of it.
function announcePageIfChanged() {
  if (currentLyricId === lastAnnouncedPageId) return;
  lastAnnouncedPageId = currentLyricId;
  document.dispatchEvent(new CustomEvent('page-changed', { detail: currentPageSummary() }));
}

async function openPageById(id) {
  return await loadLyric(id) === HTTP_OK;
}

// A live page is replaced by its room, which saves its own words first. A
// page waiting to reopen live may hold words only this device has.
function replaceReadiness() {
  if (isLive()) return null;
  if (isLiveDraft || currentRevision === null) return REPLACE_NOT_READY;
  if (pendingConflict || isPageBlocked()) return REPLACE_NOT_READY;
  return null;
}

// Not flushSave: that turns a conflict into a copy. The editor is already
// locked, so one save covers every word typed.
async function flushBeforeReplace() {
  if (isLive()) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  if (hasUnsavedEdits()) await performSave();
  await waitForSaves();
}

// Words a failed save left behind are not on the server, so a replace would
// lose them. An empty page or the sample is never saved, and holds none.
function hasWordsToKeep() {
  if (isLive() || !hasUnsavedEdits()) return false;
  return document.getElementById('lyrics').value.trim() !== '' && !isSampleShowing();
}

// Answers whether the editor was editable, so a page locked for its own
// reason (a paused co-writer) stays locked after.
function lockForReplace() {
  const wasEditable = !document.getElementById('lyrics').readOnly;
  setEditorReadOnly(true);
  return wasEditable;
}

// A lock taken meanwhile, by showLyric for a page opened or by the room,
// stays.
function unlockAfterReplace(wasEditable) {
  if (wasEditable && !isEditorLocked && !isRoomReadOnly) setEditorReadOnly(false);
}

async function sendReplace(id, { title, body, tag }) {
  const words = tag === null ? { title, body } : { title, body, tag };
  const res = await fetch(`/api/lyrics/${id}/replace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(words),
  });
  if (res.status === HTTP_UNAUTHORIZED && window.handleSessionExpired) {
    window.handleSessionExpired();
  }
  const answer = res.status === HTTP_OK ? await res.json() : null;
  return { status: res.status, answer };
}

// The answer's revision and the words sent become the saved state, so the
// next save builds on the replace instead of meeting it as a conflict. A live
// page already has the words from its room.
function applyReplace(answer, words) {
  if (isLive()) return;
  showLyric({
    id: answer.id,
    title: answer.title,
    body: words.body,
    revision: answer.revision,
    live: answer.live,
    role: currentPageInfo.role,
    share_count: currentPageInfo.shareCount,
    owner_name: currentPageInfo.ownerName,
  });
  NotebookList.refreshIfBehind();
}

function replaceWholePage(words) {
  return window.ReplaceFlow.runReplace({
    readiness: replaceReadiness,
    flush: flushBeforeReplace,
    pageId: () => currentLyricId,
    hasUnsaved: hasWordsToKeep,
    lock: lockForReplace,
    unlock: unlockAfterReplace,
    send: sendReplace,
    apply: applyReplace,
  }, words);
}

// Being offline in a live page gets no words: what is typed stays on the
// device and syncs on its own once back online.
function showLiveIndicator(text) {
  const isOffline = Boolean(window.Live) && text === window.Live.TEXT.offline;
  setSaveIndicator(isOffline ? '' : text);
}

// What the live session shows on the page (live.js). titleEl is declared
// further down, so it is read only when called.
window.livePage = {
  setIndicator: showLiveIndicator,
  onLocalCopySaved: followLocalCopy,
  onLeaving: keepDraftOnLeaving,
  showSaved,
  onTitle: takeRemoteTitle,
  isTitleFocused: () => document.activeElement === titleEl,
  // Unsaved words become a page of the writer's own, as with a REST save.
  onUnavailable({ hasUnsaved }) {
    if (!hasUnsaved) return dropUnavailablePage();
    saveAsNewPage({ message: LOST_ACCESS_MESSAGE });
    performSave({ force: true });
  },
  // Signed out mid-session: the words stay on screen and in the local copy,
  // and signing back in (here, or after a reload) reopens the page live.
  onSessionExpired() {
    restoredDraft = { id: currentLyricId, revision: currentRevision, dirty: true, fromOldApp: false, live: true };
    suspendLiveSession();
    if (window.handleSessionExpired) window.handleSessionExpired();
  },
  reload() {
    saveDraft();
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY)) || 0;
    if (Date.now() - last < RELOAD_GUARD_MS) return;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
    location.reload();
  },
  notice: text => PageNotice.show(text),
  checkStillLive,
  setReadOnly: isReadOnly => {
    isRoomReadOnly = isReadOnly;
    document.getElementById('lyrics').readOnly = isReadOnly;
  },
};

// The open page, for the scripts that load after this one (sharing.js,
// extensions.js, auth.js, save-nudge.js). They go through this object, not
// this file's globals, so its state has one way in.
window.OpenPage = {
  get id() { return currentLyricId; },
  get title() { return currentTitle; },
  get revision() { return currentRevision; },
  get role() { return currentPageInfo.role; },
  get ownerName() { return currentPageInfo.ownerName; },
  get shareCount() { return currentPageInfo.shareCount; },
  get isLiveDraft() { return isLiveDraft; },
  isSaving: () => saveInFlight !== null || pendingConflict !== null,
  hasUnsavedEdits,
  ensureOnServer: ensurePageOnServer,
  isSampleShowing,
  summary: currentPageSummary,
  setShareCount(count) {
    currentPageInfo.shareCount = count;
    saveDraft();
  },
  takeTitle: takeRemoteTitle,
  show: showLyric,
  load: loadLyric,
  prefetch: prefetchLyric,
  rename: renameLyric,
  remove: deleteLyric,
  isLive,
  nameFor: titleForName,
  // What the editor shows as the title, placeholder included.
  get shownTitle() { return titleForDisplay(currentTitle) || placeholderTitle(); },
  openById: openPageById,
  replaceWhole: replaceWholePage,
  saveDraft,
  drop: dropUnavailablePage,
  goLiveWhenSaved,
  goLiveAfterShare,
  confirmSignOut,
  tellOffline,
  tellRequestFailed,
  clear: clearLyricState,
};

// The first list is drawn once OpenPage is there to ask about the open page.
NotebookList.load();

// Signing out must not leave the last account's lyric on screen, in the
// notebook list, in the rhymes panel, or in the draft kept on this device.
// The draft is removed after the input event, which saves an empty one.
function clearLyricState() {
  // The last account's page may still be on its way.
  wantedLyricId = null;
  closeLiveSession();
  forgetLiveCopies();
  clearTimeout(saveTimer);
  currentLyricId = crypto.randomUUID();
  currentTitle = DEFAULT_TITLE;
  lastSavedBody = '';
  currentRevision = null;
  unansweredBody = null;
  saveQueued = false;
  queuedForce = false;
  restoredDraft = null;
  pendingConflict = null;
  clearPageNotice();
  setPageInfo({});
  // Nothing an extension put in the panel may stay for the next person.
  if (window.SidePanel) window.SidePanel.close();
  if (typeof forgetPendingShare === 'function') forgetPendingShare();
  const textarea = document.getElementById('lyrics');
  textarea.value = '';
  textarea.dispatchEvent(new Event('input'));
  localStorage.removeItem(DRAFT_STORAGE_KEY);
  setSaveIndicator('');
  updatePanelHeader();
  NotebookList.clear();
  if (window.resetRhymesPanel) window.resetRhymesPanel();
}

// ── Sample verse ──

function isSampleShowing() {
  return sampleShowing && document.getElementById('lyrics').value === SAMPLE_VERSE;
}

// A visitor is new when this device has never kept a draft of theirs, even an
// empty one, and they have not already cleared the sample away. Storage that
// cannot be read counts as not new, so nobody's pad is ever covered by it.
function isFirstVisit() {
  try {
    return localStorage.getItem(DRAFT_STORAGE_KEY) === null
      && localStorage.getItem(SAMPLE_SEEN_KEY) === null;
  } catch {
    return false;
  }
}

function hasSeenSampleHint() {
  try {
    return localStorage.getItem(SAMPLE_HINT_SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

// A pick made by the pointer on a real word, announced by app.js. Arrow keys,
// the sample's own pre-picked word and clicks that pick nothing never reach
// here.
function retireSampleHint() {
  if (!sampleShowing || hasSeenSampleHint()) return;
  if (window.hideSamplePointer) window.hideSamplePointer();
  try { localStorage.setItem(SAMPLE_HINT_SEEN_KEY, '1'); } catch {}
}

document.addEventListener('rhyme-pick', retireSampleHint);

let isSampleShownUnreported = false;

// isFirstVisit ignores sign-in, so the event says which kind of visitor saw
// the sample. The sign-in check answers after this script runs, so the event
// waits for it.
function reportSampleShown() {
  if (!isSampleShownUnreported || window.currentUser === undefined) return;
  isSampleShownUnreported = false;
  trackEvent('sample_shown', { signed_in: Boolean(window.currentUser) });
}

document.addEventListener('auth-checked', reportSampleShown);

function showSample() {
  const textarea = document.getElementById('lyrics');
  sampleShowing = true;
  isSampleShownUnreported = true;
  reportSampleShown();
  showPlaceholderTitle();
  textarea.value = SAMPLE_VERSE;
  textarea.dispatchEvent(new Event('input'));
  // The notebook row was drawn as Untitled before the example opened.
  if (window.currentUser === null) NotebookList.load();
  if (window.showRhymesForWord) {
    const start = SAMPLE_VERSE.indexOf(SAMPLE_PICKED_WORD);
    window.showRhymesForWord(SAMPLE_PICKED_WORD, { start, end: start + SAMPLE_PICKED_WORD.length });
  }
  // The tour teaches what the pointer would, so the two never show at once.
  const isTouring = Boolean(window.startCoachTour && window.startCoachTour('sample'));
  if (!isTouring && !hasSeenSampleHint() && window.showSamplePointer) {
    window.showSamplePointer();
  }
}

// Trying a rhyme on the sample during the tour must not take "Start your
// own" away: the tour points at it, and it stays until the next edit.
// Not named isCoachTourOpen: a top-level function here becomes a global, and
// that name would replace coach-tour.js's own and call itself forever.
function isTourHoldingSample() {
  return Boolean(window.isCoachTourOpen && window.isCoachTourOpen());
}

// Clearing it and writing over it both make the pad the visitor's own, so
// the sample does not come back after either.
function endSample() {
  sampleShowing = false;
  document.getElementById('sample-clear').hidden = true;
  if (window.hideSamplePointer) window.hideSamplePointer();
  showPlaceholderTitle();
  if (window.currentUser === null) NotebookList.load();
  try { localStorage.setItem(SAMPLE_SEEN_KEY, '1'); } catch {}
}

// The moment a visitor becomes a writer. Loading a page or the sample fires
// input too, but only a person's typing is trusted, so those never count.
// A first visit says where it started, so the blank page can be measured
// against the example.
function trackFirstWrite() {
  trackEventOnce(FIRST_WRITE_KEY, 'first_write', firstVisitStart ? { start: firstVisitStart } : undefined);
}

// ── First visit: their own page, with the example one tap away ──

const FIRST_LINE_GREETING = 'Write your first line';
// The greeting's rhymes tip is about a next line that isn't there yet, so a
// first visit holds it back; the Rhymes panel or tab shows them by itself.
const FIRST_VISIT_CLASS = 'is-first-visit';
// 'blank' while a first visit is on its own page, 'example' once it opened
// the sample; null for everyone else.
let firstVisitStart = null;
let isExampleOffered = false;

// The page says what to do, so nothing else talks over it: no tour here.
// The tour waits for the example, where its cards have something to show.
function offerExample() {
  firstVisitStart = 'blank';
  isExampleOffered = true;
  // The verse's first sung line, as a taste of the song.
  document.getElementById('start-example-line').textContent = SAMPLE_VERSE.split('\n')[1];
  document.getElementById('blank-greeting-title').textContent = FIRST_LINE_GREETING;
  document.getElementById('blank-greeting').classList.add(FIRST_VISIT_CLASS);
  document.getElementById('start-example').hidden = false;
  // A keyboard can start at once. On a touch screen this would raise the
  // keyboard unasked, so the tap on the line does it.
  if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
    document.getElementById('lyrics').focus({ preventScroll: true });
  }
}

// The card fades by CSS as the first letter lands; once the fade is done it
// goes for good, so wiping the page later never brings it back.
function retireExample() {
  if (!isExampleOffered) return;
  isExampleOffered = false;
  const exampleEl = document.getElementById('start-example');
  const fadeMs = readMotionMs('--duration-base');
  setTimeout(() => {
    exampleEl.hidden = true;
    document.getElementById('blank-greeting').classList.remove(FIRST_VISIT_CLASS);
  }, fadeMs);
}

function openExample() {
  firstVisitStart = 'example';
  retireExample();
  trackEvent('example_opened');
  showSample();
}

document.getElementById('start-example-btn').addEventListener('click', openExample);

function clearSample() {
  trackEvent('sample_cleared', { trigger: 'button' });
  const textarea = document.getElementById('lyrics');
  textarea.value = '';
  textarea.dispatchEvent(new Event('input'));
  // An open tour holds the input handler back, so the click ends it here.
  if (sampleShowing) endSample();
  if (window.resetRhymesPanel) window.resetRhymesPanel();
  textarea.focus();
}

// Listening on the scroller in the capture phase runs this before the
// editor's own input handlers, so the button is gone by the time they measure
// the page, and before the draft handler below decides whether to save. On
// phones the title sits in the scroller too (page-head.js), and naming a page
// is not writing in it.
document.querySelector('.lyrics-area').addEventListener('input', (event) => {
  if (event.target.id !== 'lyrics') return;
  if (sampleShowing && !isSampleShowing() && !isTourHoldingSample()) endSample();
  // Their typing, or a page of theirs arriving, ends the offer.
  if (event.isTrusted || event.target.value !== '') retireExample();
  if (event.isTrusted) trackFirstWrite();
}, true);
document.getElementById('sample-clear').addEventListener('click', clearSample);

function restoreDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return;
    const draft = JSON.parse(raw);
    const { id, title, body } = draft;
    // A page with a name but no words yet still comes back under its name.
    if (!body && (!title || title === DEFAULT_TITLE)) return;
    currentLyricId = id || currentLyricId;
    currentTitle = title || DEFAULT_TITLE;
    // Set before the input event below, which writes the draft again.
    currentRevision = Number.isSafeInteger(draft.revision) ? draft.revision : null;
    if (draft.info && typeof draft.info === 'object') {
      setPageInfo({
        role: draft.info.role, share_count: draft.info.shareCount, owner_name: draft.info.ownerName,
      });
    }
    lastSavedBody = currentRevision !== null && !draft.dirty ? (body || '') : '';
    restoredDraft = {
      id: currentLyricId,
      revision: currentRevision,
      dirty: Boolean(draft.dirty),
      fromOldApp: !('revision' in draft),
      // Drafts written before the local copy marked a live page with liveBase.
      live: draft.live === true || typeof draft.liveBase === 'string',
      copyAt: Number.isSafeInteger(draft.copyAt) ? draft.copyAt : null,
      copyText: typeof draft.copyText === 'string' ? draft.copyText : null,
      liveBase: typeof draft.liveBase === 'string' ? draft.liveBase : null,
      liveDelta: typeof draft.liveDelta === 'string' ? draft.liveDelta : null,
    };
    // The words the copy at copyAt held: typing before a sync is not in them.
    restoredDraft.shown = restoredDraft.copyText ?? (body || '');
    // Kept until the reconcile, so the draft written again below (and any
    // written while offline) still marks the page as live.
    isLiveDraft = restoredDraft.live;
    liveCopyStamp = restoredDraft.copyAt;
    liveCopyText = restoredDraft.copyText;
    liveConfirmedText = restoredDraft.liveBase;
    liveDelta = restoredDraft.liveDelta;
    if (body) {
      const textarea = document.getElementById('lyrics');
      textarea.value = body;
      textarea.dispatchEvent(new Event('input'));
    }
    updatePanelHeader();
  } catch {}
}

// The word is taken once and dropped from the address, so a reload or a
// copied link is the plain editor again.
function takeLinkedWord() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(LINKED_WORD_PARAM)) return null;
  const word = url.searchParams.get(LINKED_WORD_PARAM).trim().toLowerCase();
  url.searchParams.delete(LINKED_WORD_PARAM);
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  return LINKED_WORD_PATTERN.test(word) ? word : null;
}

// The word starts their page, picked so its rhymes show, and
// selected so typing replaces it. A draft of theirs is never written over:
// its rhymes show beside it instead. On phones the pad sits behind the
// Rhymes tab, and focusing it would raise the keyboard, so it is not focused.
function openOnLinkedWord(word) {
  const textarea = document.getElementById('lyrics');
  if (textarea.value !== '') {
    window.showRhymesForWord(word, null);
    return;
  }
  textarea.value = word;
  textarea.dispatchEvent(new Event('input'));
  window.showRhymesForWord(word, { start: 0, end: word.length });
  if (isMobileView()) return;
  textarea.focus();
  textarea.setSelectionRange(0, word.length);
}

// Someone who came for one word's rhymes gets their own pad beside them, not
// the sample with its own word picked. A draft of theirs still comes back.
function startEditor() {
  const linkedWord = takeLinkedWord();
  const isNewVisitor = isFirstVisit();
  if (linkedWord === null && isNewVisitor) offerExample();
  else restoreDraft();
  if (linkedWord === null || !window.showRhymesForWord) return;
  // reopen-spot.js reads this, so the old spot's word doesn't replace it.
  window.cameForLinkedWord = true;
  openOnLinkedWord(linkedWord);
  trackEvent('linked_word_opened', { word: linkedWord });
  // The sample's tour never runs for them, so they get one of their own.
  if (isNewVisitor && window.startCoachTour) window.startCoachTour('word', linkedWord);
}

startEditor();
announcePageIfChanged();

// Every app script is revalidated on load, so the sign-in check can answer
// while this file is still on its way; auth.js then finds no openNotebook to
// call, and a reloaded draft (a live one above all) would never be picked up.
whenScriptsReady().then(() => {
  if (window.currentUser && !hasOpenedNotebook) openNotebook();
});
