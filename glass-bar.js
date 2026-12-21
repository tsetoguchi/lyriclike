// In the iOS app on iOS 26 and later, Apple's own toolbar, with real Liquid
// Glass, stands in for the phone bar's two pills (NativeShell.glassBar, the
// GlassBar plugin). The page's bar stays laid out with its pills invisible,
// so its height, the rhymes chip's spot and the fade stay as they are. The
// native bar shows only while the page's bar would be on screen and
// uncovered: it floats over the whole page, so anything that opens over the
// bar must take it down. A native tap clicks the page's own button, so
// today's code runs. Older iPhones, Android and the website keep the page's
// own bar.
(function defineGlassBar(root) {
  'use strict';

  const BUTTON_IDS = {
    syllables: 'syllable-toggle',
    'rhyme-scheme': 'rhyme-scheme-toggle',
    'internal-rhymes': 'internal-rhyme-toggle',
    notebook: 'notebook-btn',
    create: 'create-btn',
  };
  const SWITCHES = ['syllables', 'rhyme-scheme', 'internal-rhymes'];
  const SWITCH_BUTTON_IDS = SWITCHES.map((id) => BUTTON_IDS[id]);
  // On <html> while the native bar stands in; styles.css hides the pills.
  const NATIVE_CLASS = 'glass-bar-native';
  // switch-look.js puts it on <html> while on switches are amber.
  const AMBER_CLASS = 'amber-switches';
  const HEIGHT_PROPERTY = '--glass-bar-height';
  const NAV_ID = 'bottom-nav';
  const PILL_IDS = ['bar-switches', 'bar-places'];
  // The tour's first step points at the switches, so while it is open the
  // page's own pills show and the native bar stays away.
  const TOUR_ID = 'coach-tour';
  const MAIN_SELECTOR = '.main';
  const LYRICS_SELECTOR = '.lyrics-panel';
  const LIGHT_THEME = 'light';
  // The classes under which styles.css hides or moves the page's bar.
  const NAV_HIDING = ['ducked', 'off-screen', 'keyboard-up', 'has-bar-slot'];
  const BODY_HIDING = ['quiet-bar', 'is-tab-swiping', 'sidebar-open', 'sidebar-dragging'];
  const MAIN_HIDING = ['is-side-panel-swiping', 'is-side-panel-settling', 'is-preview-swiping', 'is-preview-settling'];
  // The native pills don't sit exactly where the page's do, so the cover
  // check also looks just under the native bar's top edge, across it.
  const EDGE_DEPTH_PX = 4;
  const EDGE_SPOTS = [0.1, 0.5, 0.9];
  const WATCHED_ATTRIBUTES = ['class', 'hidden', 'open', 'inert', 'aria-pressed', 'data-native-theme'];
  const SETTLE_EVENTS = ['transitionend', 'transitioncancel', 'animationend'];
  // A quiet first visit's buttons pop in one at a time (quiet-start.js). The
  // page can't animate Apple's items, so it sends the plan: which button at
  // what delay. Apple's bar plays it when it first shows, if that is soon
  // enough for the plan still to line up with the rest of the ripple.
  const POP_EVENT = 'quiet-pop';
  const POP_SETTLE_EVENT = 'quiet-pop-settle';
  // app.js sends it when it changes the app's height. During a turn the
  // browser's resize comes while the app still has its old height, so the
  // look finds the bar's spot empty and the bar goes; without a second look
  // once the app is refitted it stayed gone, sideways above all.
  const APP_FITTED_EVENT = 'app-fitted';

  function hasAny(classes, names) {
    return names.some((name) => classes.contains(name));
  }

  // `uncovered` may be a function, so the costly look at the bar's spot runs
  // only once every class says the bar is up.
  function wantsNativeBar({ isMobile, nav, body, main, uncovered }) {
    if (!isMobile || !nav) return false;
    if (hasAny(nav, NAV_HIDING)) return false;
    if (body && hasAny(body, BODY_HIDING)) return false;
    if (main && hasAny(main, MAIN_HIDING)) return false;
    return Boolean(typeof uncovered === 'function' ? uncovered() : uncovered);
  }

  function readSwitches(document) {
    const on = {};
    for (const id of SWITCHES) {
      const button = document.getElementById(BUTTON_IDS[id]);
      on[id] = Boolean(button) && button.getAttribute('aria-pressed') === 'true';
    }
    return on;
  }

  // How far the bar's slide (its duck) has moved it from where it rests:
  // offsetTop ignores the slide, its box doesn't.
  function slideOffset(nav) {
    if (!nav || !nav.offsetParent) return 0;
    return nav.getBoundingClientRect().top - (nav.offsetParent.getBoundingClientRect().top + nav.offsetTop);
  }

  // The bar's spot is uncovered when what is there is the lyrics: the page's
  // pills are invisible and its bar takes no taps, so a popup, a sheet, the
  // sidebar or the rhymes screen is what a look finds when one is open. It
  // looks where the pills rest, so a bar still sliding back in counts as back.
  function isUncovered(document, nativeHeight) {
    const view = document.defaultView;
    const slide = slideOffset(document.getElementById(NAV_ID));
    const spots = [];
    for (const id of PILL_IDS) {
      const pill = document.getElementById(id);
      if (!pill) continue;
      const box = pill.getBoundingClientRect();
      spots.push([box.left + box.width / 2, box.top + box.height / 2 - slide]);
    }
    if (nativeHeight > 0) {
      const y = view.innerHeight - nativeHeight + EDGE_DEPTH_PX;
      for (const spot of EDGE_SPOTS) spots.push([view.innerWidth * spot, y]);
    }
    return spots.every(([x, y]) => {
      const found = document.elementFromPoint(x, y);
      return Boolean(found && found.closest(LYRICS_SELECTOR));
    });
  }

  function isInLyrics(node) {
    const element = node && node.closest ? node : node && node.parentElement;
    return Boolean(element && element.closest(LYRICS_SELECTOR));
  }

  function sameState(a, b) {
    return a.visible === b.visible && a.dark === b.dark
      && SWITCHES.every((id) => a.on[id] === b.on[id]);
  }

  function createController({ document, window, glassBar }) {
    const html = document.documentElement;
    let running = false;
    let tapsHeard = false;
    let observer = null;
    let frame = 0;
    let lastSent = null;
    let nativeHeight = 0;
    // The pop plan waiting for the bar to show: when it came and its steps.
    let pendingPop = null;
    let popPlaying = false;
    // Native calls go one at a time, in order. Each catches its own failure,
    // so the chain always runs the next one.
    let chain = Promise.resolve();

    function isMobile() {
      return typeof window.isMobileView === 'function' && window.isMobileView();
    }

    function isTourOpen() {
      const tour = document.getElementById(TOUR_ID);
      return Boolean(tour) && !tour.hidden;
    }

    // An on switch's look (switch-look.js): amber, or Apple's gray. Apple
    // takes it with the bar's first show, as its tint can't change later.
    function isAmberLook() {
      return html.classList.contains(AMBER_CLASS);
    }

    function currentState() {
      const nav = document.getElementById(NAV_ID);
      const main = document.querySelector(MAIN_SELECTOR);
      const visible = !isTourOpen() && wantsNativeBar({
        isMobile: isMobile(),
        nav: nav && nav.classList,
        body: document.body && document.body.classList,
        main: main && main.classList,
        uncovered: () => isUncovered(document, nativeHeight),
      });
      return { visible, on: readSwitches(document), dark: html.getAttribute('data-native-theme') !== LIGHT_THEME };
    }

    function queue(call, { isHide = false } = {}) {
      chain = chain.then(call).catch(() => giveBack({ hideNative: !isHide }));
      return chain;
    }

    function send(state) {
      const last = lastSent;
      if (last && sameState(last, state)) return;
      lastSent = state;
      const nativeState = { on: state.on, dark: state.dark, amber: isAmberLook() };
      if (!state.visible) {
        popPlaying = false;
        if (!last || last.visible) queue(() => glassBar.hide(), { isHide: true });
      } else if (!last || !last.visible) {
        const plan = pendingPop;
        pendingPop = null;
        popPlaying = Boolean(plan);
        // The delays are counted when the call goes out, after any call still
        // ahead of it, so Apple's bubbles land with the page's taps.
        queue(() => {
          const pop = plan && timedPop(plan);
          return glassBar.show(pop ? { ...nativeState, pop } : nativeState).then(heightArrived);
        });
      } else {
        queue(() => glassBar.update(nativeState));
      }
    }

    // The plan's steps for Apple's buttons, with each delay counted from now.
    // A plan whose last bubble is already due is too late to play.
    function timedPop(plan) {
      const elapsed = Date.now() - plan.at;
      const steps = plan.steps.map(({ id, delay }) => ({ id, delay: Math.max(0, delay - elapsed) }));
      if (!steps.length || plan.end - elapsed <= 0) return null;
      return { steps, duration: plan.duration };
    }

    function onPop(event) {
      const detail = event && event.detail;
      if (!running || !detail || !Array.isArray(detail.steps)) return;
      const steps = [];
      for (const step of detail.steps) {
        const id = Object.keys(BUTTON_IDS).find((key) => BUTTON_IDS[key] === step.id);
        if (id) steps.push({ id, delay: Number(step.delay) || 0 });
      }
      const duration = Number(detail.duration) || 0;
      const end = steps.reduce((latest, step) => Math.max(latest, step.delay), 0) + duration;
      pendingPop = { at: Date.now(), steps, duration, end };
      schedule();
    }

    // Typing or tapping mid-pop puts every button in place at once, on
    // Apple's bar as on the page.
    function onPopSettle() {
      pendingPop = null;
      if (!running || !popPlaying || !lastSent || !lastSent.visible) return;
      popPlaying = false;
      const state = { on: lastSent.on, dark: lastSent.dark, amber: isAmberLook(), settle: true };
      queue(() => glassBar.update(state));
    }

    // With the native height known, the cover check can look under its top
    // edge, and the page's bar is kept at least that tall.
    function heightArrived(answer) {
      const height = Number(answer && answer.height) || 0;
      if (!running || height <= 0) return;
      nativeHeight = height;
      html.style.setProperty(HEIGHT_PROPERTY, `${height}px`);
      schedule();
    }

    function refresh() {
      frame = 0;
      if (!running) return;
      html.classList.toggle(NATIVE_CLASS, !isTourOpen());
      send(currentState());
    }

    function schedule() {
      if (running && !frame) frame = window.requestAnimationFrame(refresh);
    }

    // Typing changes the editor's marks on every key: those changes, and
    // its transitions, are left out, except the switches themselves.
    function onMutations(records) {
      if (records.some((record) => SWITCH_BUTTON_IDS.includes(record.target.id) || !isInLyrics(record.target))) {
        schedule();
      }
    }

    function onSettled(event) {
      if (!isInLyrics(event.target)) schedule();
    }

    function watch() {
      observer = new window.MutationObserver(onMutations);
      observer.observe(html, {
        subtree: true, childList: true, attributes: true, attributeFilter: WATCHED_ATTRIBUTES,
      });
      for (const type of SETTLE_EVENTS) document.addEventListener(type, onSettled, true);
      document.addEventListener(POP_EVENT, onPop);
      document.addEventListener(POP_SETTLE_EVENT, onPopSettle);
      window.addEventListener('resize', schedule);
      window.addEventListener(APP_FITTED_EVENT, schedule);
    }

    function unwatch() {
      if (observer) observer.disconnect();
      observer = null;
      for (const type of SETTLE_EVENTS) document.removeEventListener(type, onSettled, true);
      document.removeEventListener(POP_EVENT, onPop);
      document.removeEventListener(POP_SETTLE_EVENT, onPopSettle);
      window.removeEventListener('resize', schedule);
      window.removeEventListener(APP_FITTED_EVENT, schedule);
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
    }

    function stopRunning() {
      running = false;
      unwatch();
      lastSent = null;
      nativeHeight = 0;
      pendingPop = null;
      popPlaying = false;
      html.classList.remove(NATIVE_CLASS);
      html.style.removeProperty(HEIGHT_PROPERTY);
    }

    // A native call failed: the page's own bar comes back, and the native
    // one is asked once to go, unless going was what failed.
    function giveBack({ hideNative }) {
      stopRunning();
      if (hideNative) chain = chain.then(() => glassBar.hide()).catch(() => {});
    }

    function clickButton(id) {
      if (!running || !Object.prototype.hasOwnProperty.call(BUTTON_IDS, id)) return;
      const button = document.getElementById(BUTTON_IDS[id]);
      if (button) button.click();
    }

    function start() {
      if (running) return chain;
      running = true;
      if (!tapsHeard) {
        tapsHeard = true;
        glassBar.onTap(clickButton);
      }
      html.classList.add(NATIVE_CLASS);
      watch();
      refresh();
      return chain;
    }

    function stop() {
      stopRunning();
      return queue(() => glassBar.hide(), { isHide: true });
    }

    return { start, stop };
  }

  // Starts the bar where it can show: iOS 26 or later, in the app.
  async function startWhereAvailable({ glassBar, controller }) {
    if (await glassBar.available()) await controller.start();
  }

  const GlassBar = {
    BUTTON_IDS, NATIVE_CLASS, wantsNativeBar, readSwitches, isUncovered, createController, startWhereAvailable,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = GlassBar;
    return;
  }
  root.GlassBar = GlassBar;
  // Only the app's shell has a glass bar; the website and Android give null.
  const shell = root.NativeShell;
  if (shell && shell.glassBar) {
    startWhereAvailable({
      glassBar: shell.glassBar,
      controller: createController({ document: root.document, window: root, glassBar: shell.glassBar }),
    }).catch(() => {});
  }
})(this);
