// Inviting a friend: the Invite button and its window, and the other side of
// the link, where a new account says whose invite brought it here. A friend
// counts once they save a page; then both people get extra pages. The button
// only shows when the site has a page limit and gives pages for a friend,
// unless an extension sets its own offer (siteExtensions.setInviteOffer).
import { detectInAppBrowser } from './in-app-browser.js';

(function initFriendInvite() {
  'use strict';

  // The code waits here while the friend signs up. Google is a full redirect
  // and the confirm link opens a new tab, so it has to be localStorage. The
  // server only takes it from a day-old account, so it keeps for a day too.
  const PENDING_INVITE_KEY = 'pending_invite';
  const PENDING_INVITE_MS = 24 * 60 * 60 * 1000;
  const INVITE_PARAM = 'invite';
  const CODE_PATTERN = /^[0-9a-f]{10}$/;
  const COPIED_LABEL_MS = 2000;
  // After the first save, how long to wait before each check for the
  // reward. An extension's reward (a free week) is given just after the
  // save answers, so the first check can come too soon.
  const REWARD_CHECK_WAITS_MS = Object.freeze([0, 1500, 3000, 6000, 12000]);
  // A reward that never changes the limit (a page limit already gone, say)
  // would otherwise start a round on every save.
  const MAX_REWARD_ROUNDS = 2;
  const COPY_LABEL = 'Copy';
  const SHARE_LABEL = 'Share';
  // What the phone's share sheet shows above the link. Only a title and the
  // link go: iPhone Messages has dropped the link when text came with it.
  const SHARE_TITLE = 'Join me on LyricLike';
  // What Copy puts on the clipboard: a short line, then the link, so a
  // pasted invite says what it is.
  const COPY_MESSAGE = 'Come write songs with me on LyricLike:';
  // What Google Analytics hears, in the order a friend goes through it:
  // the inviter opens and copies, the friend lands, signs up, and saves.
  const EVENT = Object.freeze({
    OPEN: 'invite_open',
    COPY: 'invite_copy',
    SHARE: 'invite_share',
    LINK_VISIT: 'invite_link_visit',
    CLAIMED: 'invite_claimed',
    REWARDED: 'invite_rewarded',
  });
  const PLACE_CORNER = 'corner';
  const PLACE_HEADER = 'header';
  const COPIED_LABEL = 'Copied';
  // Made while this module runs, which is always before DOMContentLoaded.
  const modulesRun = new Promise(done => {
    document.addEventListener('DOMContentLoaded', done, { once: true });
  });

  const TEXT = Object.freeze({
    howItWorks: perFriend => `When a friend signs up with your link and saves a page, `
      + `you both get ${perFriend} more pages.`,
    NONE_YET: 'No friends have joined yet.',
    joined: (friends, pages) => `${friends} ${friends === 1 ? 'friend has' : 'friends have'} `
      + `joined. You've earned ${pages} more pages.`,
    allJoined: (friends, pages) => `${friends} friends have joined. You've earned ${pages} `
      + 'more pages, the most there is.',
    LOAD_FAILED: "Couldn't load your invite link. Try again.",
    WELCOME: 'A friend invited you to LyricLike. Sign up and save a page, '
      + "and you'll both get extra pages.",
    INVITE_WORKED: 'Your invite worked',
    REWARD_ARRIVED: 'Congratulations!',
    saveToEarn: perFriend => `Save your first page, and you and your friend `
      + `will both get ${perFriend} more pages.`,
    earned: perFriend => `You and your friend both got ${perFriend} more pages.`,
    OK: 'OK',
  });

  const byId = id => document.getElementById(id);
  const overlay = byId('invite-overlay');
  // One in the header for phones, one in the lyrics' corner for wider screens;
  // the stylesheet shows the right one.
  const inviteButtons = [byId('invite-btn'), byId('invite-btn-panel')].filter(Boolean);
  const copyButton = byId('invite-copy');
  const shareButton = byId('invite-share');
  const linkField = byId('invite-field');
  const seats = byId('invite-seats');
  const linkInput = byId('invite-link');
  let returnFocusTo = null;
  // Set after this account takes a code, until its first save brings the
  // extra pages, so the "3 of 5 pages" line can catch up without a reload.
  let isAwaitingReward = false;
  // The pages per friend the claim answered with, for the popup once the
  // reward lands.
  let awaitedPerFriend = 0;
  // True while the checks after a save run, so a second save doesn't start
  // another round.
  let isCheckingReward = false;
  let rewardRounds = 0;
  // An extension's offer: { isAlwaysShown, text }, already checked by
  // extensions.js. Null keeps the page-based words.
  let offer = null;

  // The extension's words for key when it set them, else the page-based ones.
  function offerText(key, fallback, ...args) {
    const custom = offer ? offer.text[key] : undefined;
    if (typeof custom === 'string') return custom;
    if (typeof custom !== 'function') return fallback;
    try {
      const text = custom(...args);
      return typeof text === 'string' ? text : fallback;
    } catch (error) {
      console.warn('Extension invite text failed:', key, error);
      return fallback;
    }
  }

  // extensions.js comes after this file, and the extension script loads after
  // the sign-in check, so a dialog that speaks for it waits for both.
  async function whenExtensionsSettled() {
    await modulesRun;
    const hooks = window.siteExtensions;
    if (hooks && typeof hooks.whenSettled === 'function') await hooks.whenSettled();
  }

  // ── The friend's side: remember the code, then hand it in once signed in ──

  function readCodeFromAddress() {
    const params = new URLSearchParams(location.search);
    const code = params.get(INVITE_PARAM);
    if (code === null) return null;
    // Inside Instagram and the like, Google sign-in needs a real browser, and
    // "Open in browser" takes the address as it is. It keeps the code there.
    if (detectInAppBrowser(navigator.userAgent) !== null) {
      return CODE_PATTERN.test(code) ? code : null;
    }
    // Out of the address bar, so a copied link doesn't pass the code on.
    params.delete(INVITE_PARAM);
    const rest = params.toString();
    const search = rest ? `?${rest}` : '';
    history.replaceState(history.state, '', location.pathname + search + location.hash);
    return CODE_PATTERN.test(code) ? code : null;
  }

  function rememberPendingInvite(code) {
    try {
      localStorage.setItem(PENDING_INVITE_KEY,
        JSON.stringify({ code, expires: Date.now() + PENDING_INVITE_MS }));
    } catch {
      // Without storage the invite is lost; the friend can still sign up.
    }
  }

  function readPendingInvite() {
    try {
      const pending = JSON.parse(localStorage.getItem(PENDING_INVITE_KEY));
      if (pending && CODE_PATTERN.test(pending.code) && pending.expires > Date.now()) {
        return pending.code;
      }
      localStorage.removeItem(PENDING_INVITE_KEY);
    } catch {
      // Unreadable storage holds no invite.
    }
    return null;
  }

  function forgetPendingInvite() {
    try { localStorage.removeItem(PENDING_INVITE_KEY); } catch {}
  }

  // Signed out, the sign-up window opens once with a line saying why.
  async function welcomeInvitedVisitor() {
    await whenExtensionsSettled();
    if (window.openAuthModal) {
      window.openAuthModal({ message: offerText('welcome', TEXT.WELCOME) });
    }
  }

  // The new limit is on the server; auth.js brings it to the line under the
  // notebook (notebook-list.js) and tells extensions, which redraw their own
  // label. Returns whether the limit changed.
  async function refreshPageLimit() {
    const user = window.currentUser;
    if (!user || typeof window.refreshCurrentUser !== 'function') return false;
    const before = user.page_limit;
    await window.refreshCurrentUser();
    return user.page_limit !== before;
  }

  function wait(ms) {
    return new Promise(done => { setTimeout(done, ms); });
  }

  function claimedMessage(data) {
    const perFriend = data.pages_per_friend;
    return data.rewarded ? offerText('earned', TEXT.earned(perFriend))
      : offerText('saveToEarn', TEXT.saveToEarn(perFriend));
  }

  async function showClaimed(data) {
    window.trackEvent(EVENT.CLAIMED);
    if (data.rewarded) window.trackEvent(EVENT.REWARDED);
    await whenExtensionsSettled();
    window.Dialog.open({
      heading: TEXT.INVITE_WORKED,
      message: claimedMessage(data),
      confirmLabel: TEXT.OK,
      noCancel: true,
    });
    if (data.rewarded) refreshPageLimit();
    awaitedPerFriend = data.pages_per_friend;
    isAwaitingReward = !data.rewarded;
    rewardRounds = 0;
  }

  // Any answer from the server is final, so the code is forgotten; only a
  // dropped connection keeps it for the next page load.
  async function claimPendingInvite() {
    const code = readPendingInvite();
    if (!code || !window.currentUser) return;
    try {
      const res = await fetch('/api/me/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      forgetPendingInvite();
      const data = res.ok ? await res.json() : null;
      if (data && data.claimed) showClaimed(data);
    } catch {
      // Tried again on the next load.
    }
  }

  // The friend saved their first page and the reward just landed, so they
  // hear it the moment it happens, not only at sign-up.
  function showRewardArrived() {
    window.Dialog.open({
      heading: TEXT.REWARD_ARRIVED,
      message: offerText('earned', TEXT.earned(awaitedPerFriend)),
      confirmLabel: TEXT.OK,
      noCancel: true,
    });
  }

  // The server gives extra pages as it creates the first page, but an
  // extension's reward lands a moment later, so this asks a few times.
  // Nothing changed after the last check leaves the next save to try again,
  // up to MAX_REWARD_ROUNDS rounds; then a reload shows it.
  async function onPageCreated() {
    if (!isAwaitingReward || isCheckingReward) return;
    rewardRounds += 1;
    if (rewardRounds >= MAX_REWARD_ROUNDS) isAwaitingReward = false;
    isCheckingReward = true;
    try {
      for (const ms of REWARD_CHECK_WAITS_MS) {
        await wait(ms);
        if (await refreshPageLimit()) {
          isAwaitingReward = false;
          window.trackEvent(EVENT.REWARDED);
          showRewardArrived();
          return;
        }
      }
    } finally {
      isCheckingReward = false;
    }
  }

  // ── The inviter's side: the button and the window ──

  function isInviteShown() {
    const user = window.currentUser;
    if (!user) return false;
    if (offer && offer.isAlwaysShown) return true;
    return typeof user.page_limit === 'number' && user.invite_pages_per_friend !== 0;
  }

  function showInviteButtons() {
    for (const button of inviteButtons) button.hidden = !isInviteShown();
  }

  function setInviteOffer(next) {
    offer = next;
    showInviteButtons();
  }

  function progressText(data) {
    if (data.friends_joined === 0) return TEXT.NONE_YET;
    const shown = Math.min(data.friends_joined, data.max_friends);
    const pages = shown * data.pages_per_friend;
    return shown >= data.max_friends
      ? offerText('allJoined', TEXT.allJoined(shown, pages), shown)
      : offerText('joined', TEXT.joined(shown, pages), shown);
  }

  // One mark per friend who can still bring pages, filled as they join.
  function showSeats(joined, max) {
    seats.replaceChildren();
    const count = Math.max(0, Math.min(max, 10));
    for (let i = 0; i < count; i += 1) {
      const seat = document.createElement('span');
      seat.className = i < joined ? 'invite-seat is-taken' : 'invite-seat';
      seats.append(seat);
    }
  }

  function showInvite(data) {
    byId('invite-subtext').textContent = offerText('howItWorks',
      TEXT.howItWorks(data.pages_per_friend));
    linkInput.value = data.url;
    byId('invite-progress').textContent = progressText(data);
    showSeats(data.friends_joined, data.max_friends);
    copyButton.disabled = false;
    shareButton.disabled = false;
  }

  function showLoadFailed() {
    byId('invite-subtext').textContent = '';
    linkInput.value = '';
    byId('invite-progress').textContent = TEXT.LOAD_FAILED;
    seats.replaceChildren();
    copyButton.disabled = true;
    shareButton.disabled = true;
  }

  // Phones open their own share sheet (Messages, AirDrop, Copy and the rest)
  // from one big Share button. Computers keep the link and Copy.
  function canShareSheet() {
    return typeof navigator.share === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
  }

  // Closing the share sheet without sending is fine. Any other failure
  // copies the link instead, as Copy would.
  async function shareInviteLink() {
    if (!linkInput.value) return;
    try {
      await navigator.share({ title: SHARE_TITLE, url: linkInput.value });
      window.trackEvent(EVENT.SHARE);
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      copyInviteLink();
    }
  }

  async function loadInvite() {
    try {
      const res = await fetch('/api/me/invite');
      if (!res.ok) throw new Error(`invite ${res.status}`);
      showInvite(await res.json());
    } catch {
      showLoadFailed();
    }
  }

  // place says which button it came from: the lyrics' corner or the header.
  async function openInviteDialog(event) {
    returnFocusTo = document.activeElement;
    copyButton.textContent = COPY_LABEL;
    const isSharing = canShareSheet();
    shareButton.hidden = !isSharing;
    linkField.hidden = isSharing;
    const isCorner = event.currentTarget.id === 'invite-btn-panel';
    window.trackEvent(EVENT.OPEN, { place: isCorner ? PLACE_CORNER : PLACE_HEADER });
    await loadInvite();
    overlay.hidden = false;
    overlay.classList.add('open');
    // No scroll: on a phone the sheet starts under the screen, so WebKit
    // scrolled the dim to show Copy, and the sheet jumped up whole and shook
    // as the slide undid that scroll.
    (isSharing ? shareButton : copyButton).focus({ preventScroll: true });
  }

  function closeInviteDialog() {
    overlay.classList.remove('open');
    setTimeout(() => {
      if (!overlay.classList.contains('open')) overlay.hidden = true;
    }, readMotionMs('--duration-base'));
    if (returnFocusTo && returnFocusTo.offsetParent !== null) returnFocusTo.focus();
    returnFocusTo = null;
  }

  // Says Copied on whichever button shows: on a phone, Share stands in for
  // Copy when the share sheet failed.
  async function copyInviteLink() {
    const button = shareButton.hidden ? copyButton : shareButton;
    const label = button === copyButton ? COPY_LABEL : SHARE_LABEL;
    if (!linkInput.value) return;
    try {
      await navigator.clipboard.writeText(`${COPY_MESSAGE} ${linkInput.value}`);
      button.textContent = COPIED_LABEL;
      setTimeout(() => { button.textContent = label; }, COPIED_LABEL_MS);
      window.trackEvent(EVENT.COPY);
    } catch {
      // Shown and selected instead, for copying by hand.
      linkField.hidden = false;
      linkInput.focus({ preventScroll: true });
      linkInput.select();
    }
  }

  // Only a visitor who arrived on the link this load is greeted, and once.
  let isFreshArrival = false;

  // The sign-up window opens once the sign-in check answers; the first-visit
  // tour waits for it.
  function awaitSignInCheck() {
    isFreshArrival = true;
    window.isTourHeld = true;
  }

  // Keeps a code the address holds. Returns whether there was one.
  function takeCodeFromAddress() {
    const arrived = readCodeFromAddress();
    if (!arrived) return false;
    window.trackEvent(EVENT.LINK_VISIT);
    rememberPendingInvite(arrived);
    return true;
  }

  // An invite link opened the app while it was running (native-shell.js
  // put the code in the address): the same as arriving on it, at once.
  function onInviteLink() {
    if (!takeCodeFromAddress()) return;
    if (window.currentUser) {
      claimPendingInvite();
    } else if (window.currentUser === null) {
      welcomeInvitedVisitor();
    } else {
      awaitSignInCheck();
    }
  }

  function onAuthChecked() {
    showInviteButtons();
    if (window.currentUser) {
      claimPendingInvite();
    } else if (isFreshArrival) {
      isFreshArrival = false;
      welcomeInvitedVisitor();
    }
  }

  if (takeCodeFromAddress()) awaitSignInCheck();

  window.setInviteOffer = setInviteOffer;
  // Sign-in sends the code to the server (auth.js, auth-forms.js), and a
  // confirm link that carried one keeps it here for the claim.
  window.pendingInviteCode = readPendingInvite;
  window.rememberInviteCode = code => {
    if (CODE_PATTERN.test(code)) rememberPendingInvite(code);
  };
  document.addEventListener('auth-checked', onAuthChecked);
  document.addEventListener('page-created', onPageCreated);
  document.addEventListener('invite-link', onInviteLink);
  // The sign-in check may have answered before this script ran.
  if (window.currentUser !== undefined) onAuthChecked();
  for (const button of inviteButtons) button.addEventListener('click', openInviteDialog);
  copyButton.addEventListener('click', copyInviteLink);
  shareButton.addEventListener('click', shareInviteLink);
  byId('invite-close').addEventListener('click', closeInviteDialog);
  linkInput.addEventListener('focus', () => linkInput.select());
  overlay.addEventListener('click', event => {
    if (event.target === overlay) closeInviteDialog();
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeInviteDialog(); }
  });
})();
