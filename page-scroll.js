// In a phone's browser the whole page scrolls while the lyrics show, rather
// than a box inside a locked page: a browser shrinks its address bar only
// for a page that scrolls. styles.css (html.page-scrolls) lets the page grow
// and pins what floats to the screen. The rest of the site still asks the
// lyrics box how far it is scrolled, so meanwhile the box answers for the
// page. The iOS and Android apps have no address bar and keep the box, as
// does a phone on its side, where the rhymes sit beside the lyrics. So does
// typing: with the keyboard up, iOS slides a scrolling page about under what
// is pinned, and the rhymes chip shook trying to follow. Safari's bar is
// small then anyway.
(function definePageScroll(root) {
  'use strict';

  const CLASS = 'page-scrolls';
  const HOLD_FRAMES = 6;
  // While one of these is on .main, another screen shows over the lyrics.
  const OTHER_SCREENS = ['is-tab-swiping', 'has-side-panel', 'is-previewing'];
  const LYRICS_SHOWN = 'show-lyrics';
  // A drag that starts here moves the page. Anywhere else is the sidebar, a
  // sheet or a popup over it.
  const PAGE_SELECTOR = '.main, .bottom-nav';
  const FIELD_SELECTOR = 'input, textarea';
  const TYPED_SELECTOR = 'textarea, input, [contenteditable]:not([contenteditable="false"])';
  const KEYBOARD_CLASS = 'keyboard-up';
  const ANSWERED = ['scrollTop', 'clientHeight', 'scrollTo', 'getBoundingClientRect'];

  // Pure: whether the page itself scrolls now.
  function wantsPageScroll({ isApp, isMobile, isSideways, isTyping, isEditorHidden, mainClasses }) {
    return !isApp && isMobile && !isSideways && !isTyping && !isEditorHidden
      && mainClasses.includes(LYRICS_SHOWN)
      && !OTHER_SCREENS.some((name) => mainClasses.includes(name));
  }

  // Pure: whether a list has rows left for a finger moving dy (> 0 down).
  function hasRoom({ dy, scrollTop, scrollHeight, clientHeight }) {
    return dy > 0 ? scrollTop > 0 : scrollTop + clientHeight < scrollHeight - 1;
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { wantsPageScroll, hasRoom };
    return;
  }

  const area = document.querySelector('.lyrics-area');
  const main = document.querySelector('.main');
  const html = document.documentElement;
  const viewport = root.visualViewport;
  const nativeTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  const { Capacitor } = root;
  const isApp = Boolean(Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
  if (isApp || !viewport) return;

  let isOn = false;
  // Noted as it scrolls: once the lyrics hide, the page is short and has
  // already lost its spot.
  let lastTop = 0;
  let isFreshPage = true;
  let isTyping = false;

  function wantsNow() {
    return wantsPageScroll({
      isApp,
      isMobile: isMobileView(),
      isSideways: isSidewaysView(),
      isTyping,
      isEditorHidden: area.hidden,
      mainClasses: [...main.classList],
    });
  }

  // Not left to the scroll event alone: it comes a frame later, and the
  // lyrics can hide before that (reopen-spot.js opens the rhymes at once).
  function noteTop() {
    if (main.classList.contains(LYRICS_SHOWN)) lastTop = area.scrollTop;
  }

  function answerForPage() {
    Object.defineProperties(area, {
      scrollTop: {
        configurable: true,
        get: () => Math.max(0, viewport.pageTop),
        set: (top) => {
          root.scrollTo(0, top);
          noteTop();
        },
      },
      clientHeight: { configurable: true, get: () => Math.round(viewport.height) },
      scrollTo: { configurable: true, value: (options) => root.scrollTo(options) },
      getBoundingClientRect: {
        configurable: true,
        value: () => {
          const box = Element.prototype.getBoundingClientRect.call(area);
          return new DOMRect(box.left, viewport.offsetTop, box.width, viewport.height);
        },
      },
    });
  }

  function answerForItself() {
    for (const name of ANSWERED) delete area[name];
  }

  // A hidden box can't be scrolled, so it shows for the moment of it.
  function withPanelShown(run) {
    const panel = area.closest('.lyrics-panel');
    const isHidden = area.getClientRects().length === 0;
    if (isHidden) panel.style.display = 'flex';
    run();
    if (isHidden) panel.style.display = '';
  }

  // WebKit drops the first scroll of a page that just grew, a frame later.
  function holdSpot(top, framesLeft) {
    if (framesLeft === 0 || top === 0) return;
    requestAnimationFrame(() => {
      if (!isOn) return;
      if (root.scrollY === 0) root.scrollTo(0, top);
      holdSpot(top, framesLeft - 1);
    });
  }

  function sync() {
    const wants = wantsNow();
    if (wants === isOn) return;
    isOn = wants;
    if (wants) {
      // Its own spot was set if a new page opened behind the rhymes;
      // otherwise the noted one is where the writer was.
      const top = isFreshPage ? nativeTop.get.call(area) : lastTop;
      isFreshPage = false;
      html.classList.add(CLASS);
      answerForPage();
      fitAppToVisualViewport();
      root.scrollTo(0, top);
      lastTop = top;
      holdSpot(top, HOLD_FRAMES);
    } else {
      // The last scroll's event may still be on its way.
      const isShown = main.classList.contains(LYRICS_SHOWN) && area.getClientRects().length > 0;
      const top = isShown ? area.scrollTop : lastTop;
      lastTop = top;
      html.classList.remove(CLASS);
      answerForItself();
      fitAppToVisualViewport();
      withPanelShown(() => nativeTop.set.call(area, top));
    }
    publishBottomNavHeight();
  }

  root.addEventListener('scroll', () => {
    if (!isOn || !main.classList.contains(LYRICS_SHOWN)) return;
    noteTop();
    area.dispatchEvent(new Event('scroll'));
  }, { passive: true });

  // A finger on a menu or a sheet must not drag the page under it, as the
  // locked page never could. Lists in it with rows left still scroll.
  let touchY = null;

  function listUnder(target, dy) {
    for (let el = target; el && el !== document.body; el = el.parentElement) {
      const scrolls = /auto|scroll/.test(getComputedStyle(el).overflowY);
      const { scrollTop, scrollHeight, clientHeight } = el;
      if (scrolls && hasRoom({ dy, scrollTop, scrollHeight, clientHeight })) return el;
    }
    return null;
  }

  document.addEventListener('touchstart', (event) => {
    touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
  }, { passive: true });

  document.addEventListener('touchmove', (event) => {
    if (!isOn || touchY === null || !event.cancelable || event.touches.length !== 1) return;
    const { target } = event;
    if (!(target instanceof Element) || target.closest(PAGE_SELECTOR) || target.matches(FIELD_SELECTOR)) return;
    if (!listUnder(target, event.touches[0].clientY - touchY)) event.preventDefault();
  }, { passive: false });

  // From the focus rather than the keyboard, so the page is already locked
  // when iOS looks for how to bring the caret into view.
  function isField(target) {
    return target instanceof Element && target.matches(TYPED_SELECTOR);
  }

  function setTyping(next) {
    // The box may have scrolled while it was the one scrolling.
    if (!isOn && area.getClientRects().length > 0) lastTop = area.scrollTop;
    isTyping = next;
    sync();
  }

  document.addEventListener('focusin', (event) => {
    if (isField(event.target)) setTyping(true);
  });

  document.addEventListener('focusout', (event) => {
    if (!isField(event.relatedTarget)) setTyping(false);
  });

  // Android can put the keyboard away and bring it back with the caret
  // still in the words.
  const nav = document.getElementById('bottom-nav');
  let wasKeyboardUp = false;
  new MutationObserver(() => {
    const isUp = nav.classList.contains(KEYBOARD_CLASS);
    if (isUp === wasKeyboardUp) return;
    wasKeyboardUp = isUp;
    setTyping(isUp);
  }).observe(nav, { attributeFilter: ['class'] });

  // The browser would put a reloaded page back where the last song was;
  // reopen-spot.js puts back the right one.
  if ('scrollRestoration' in root.history) root.history.scrollRestoration = 'manual';

  document.addEventListener('page-changed', () => {
    lastTop = 0;
    isFreshPage = !isOn;
  });

  new MutationObserver(sync).observe(main, { attributeFilter: ['class'] });
  new MutationObserver(sync).observe(area, { attributeFilter: ['hidden'] });
  root.addEventListener('resize', sync);

  root.PageScroll = { isOn: () => isOn };
  sync();
})(typeof window !== 'undefined' ? window : globalThis);
