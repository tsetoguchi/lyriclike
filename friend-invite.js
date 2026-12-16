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
  const COPY_LABEL = 'Copy';
  const SHARE_LABEL = 'Share';
  // What the phone's share sheet shows above the link. Only a title and the
  // link go: iPhone Messages has dropped the link when text came with it.
  const SHARE_TITLE = 'Join me on LyricLike';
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
  const linkInput = byId('invite-link');
  let returnFocusTo = null;
  // The invite as the server last gave it, so a second tap can open the
  // share sheet at once, while the tap still counts as the writer's own.
  let invite = null;
  let inviteLoading = null;
  // Set after this account takes a code, until its first save brings the
  // extra pages, so the "3 of 5 pages" line can catch up without a reload.
  let isAwaitingReward = false;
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

  // The new limit is on the server; this brings it to the line under the
  // notebook (notebook-list.js).
  async function refreshPageLimit() {
    try {
      const res = await fetch('/api/me');
      if (!res.ok || !window.currentUser) return false;
      const { page_limit: pageLimit } = await res.json();
      const isRaised = pageLimit !== window.currentUser.page_limit;
      window.currentUser.page_limit = pageLimit;
      if (window.NotebookList) window.NotebookList.refreshPageCount();
      return isRaised;
    } catch {
      return false;
    }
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
    isAwaitingReward = !data.rewarded;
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

  // The server rewards the invite as it creates the first page, so the new
  // limit is there by the time this hears of it.
  async function onPageCreated() {
    if (!isAwaitingReward) return;
    if (!(await refreshPageLimit())) return;
    isAwaitingReward = false;
    window.trackEvent(EVENT.REWARDED);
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

  function showInvite(data) {
    byId('invite-subtext').textContent = offerText('howItWorks',
      TEXT.howItWorks(data.pages_per_friend));
    linkInput.value = data.url;
    byId('invite-progress').textContent = progressText(data);
    copyButton.disabled = false;
  }

  function showLoadFailed() {
    byId('invite-subtext').textContent = '';
    linkInput.value = '';
    byId('invite-progress').textContent = TEXT.LOAD_FAILED;
    copyButton.disabled = true;
  }

  // Phones open their own share sheet (Messages, AirDrop, Copy and the rest),
  // like other apps' invite screens. Computers keep the field and Copy.
  function canShareSheet() {
    return typeof navigator.share === 'function'
      && window.matchMedia('(pointer: coarse)').matches;
  }

  // Asks once, and keeps the answer: the code never changes, and the friends
  // count is fetched again on each open.
  function fetchInvite() {
    if (!inviteLoading) {
      inviteLoading = fetch('/api/me/invite')
        .then(res => {
          if (!res.ok) throw new Error(`invite ${res.status}`);
          return res.json();
        })
        .then(data => { invite = data; return data; })
        .finally(() => { inviteLoading = null; });
    }
    return inviteLoading;
  }

  async function loadInvite() {
    try {
      showInvite(await fetchInvite());
      return true;
    } catch {
      // A link from an earlier open still works; only the count is old.
      if (invite) showInvite(invite);
      else showLoadFailed();
      return false;
    }
  }

  // The phone's share sheet, over the Invite sheet. Closing it without
  // sending is fine; any other failure copies the link instead.
  async function shareInviteLink() {
    const url = invite && invite.url;
    if (!url) return;
    window.trackEvent(EVENT.SHARE);
    try {
      await navigator.share({ title: SHARE_TITLE, url });
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      copyInviteLink();
    }
  }

  function onActionClick() {
    if (canShareSheet()) shareInviteLink();
    else copyInviteLink();
  }

  // place says which button it came from: the lyrics' corner or the header.
  async function openInviteDialog(event) {
    returnFocusTo = document.activeElement;
    const isSharing = canShareSheet();
    copyButton.textContent = isSharing ? SHARE_LABEL : COPY_LABEL;
    const isCorner = event.currentTarget.id === 'invite-btn-panel';
    window.trackEvent(EVENT.OPEN, { place: isCorner ? PLACE_CORNER : PLACE_HEADER });
    // The share sheet needs the tap itself, so with the link already here it
    // opens before anything waits. The first time, it opens once the link
    // comes; if the phone says the tap is too old by then, Share is there.
    const hadLink = Boolean(invite);
    if (hadLink) {
      if (isSharing) shareInviteLink();
      showInvite(invite);
      showInviteSheet();
      loadInvite();
      return;
    }
    const loaded = await loadInvite();
    if (isSharing && loaded) shareInviteLink();
    showInviteSheet();
  }

  function showInviteSheet() {
    overlay.hidden = false;
    overlay.classList.add('open');
    // No scroll: on a phone the sheet starts under the screen, so WebKit
    // scrolled the dim to show Copy, and the sheet jumped up whole and shook
    // as the slide undid that scroll.
    copyButton.focus({ preventScroll: true });
  }

  function closeInviteDialog() {
    overlay.classList.remove('open');
    setTimeout(() => {
      if (!overlay.classList.contains('open')) overlay.hidden = true;
    }, readMotionMs('--duration-base'));
    if (returnFocusTo && returnFocusTo.offsetParent !== null) returnFocusTo.focus();
    returnFocusTo = null;
  }

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(linkInput.value);
      copyButton.textContent = COPIED_LABEL;
      setTimeout(() => {
        copyButton.textContent = canShareSheet() ? SHARE_LABEL : COPY_LABEL;
      }, COPIED_LABEL_MS);
      window.trackEvent(EVENT.COPY);
    } catch {
      // Selected instead, for copying by hand.
      linkInput.focus();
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
  copyButton.addEventListener('click', onActionClick);
  // Fetched as a finger lands on Invite, so the share sheet can open on the
  // first tap too.
  for (const button of inviteButtons) {
    button.addEventListener('pointerdown', () => { if (!invite) fetchInvite().catch(() => {}); });
  }
  byId('invite-close').addEventListener('click', closeInviteDialog);
  linkInput.addEventListener('focus', () => linkInput.select());
  overlay.addEventListener('click', event => {
    if (event.target === overlay) closeInviteDialog();
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); closeInviteDialog(); }
  });
})();
