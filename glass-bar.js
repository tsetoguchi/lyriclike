// A test in the iOS app: Apple's own toolbar, with real Liquid Glass, stands
// in for the phone bar's two pills (NativeShell.glassBar, the GlassBar
// plugin). The page's bar stays laid out with its pills invisible, so its
// height, the rhymes chip's spot and the fade stay as they are. The native
// bar shows only while the page's bar would be on screen and uncovered: it
// floats over the whole page, so anything that opens over the bar must take
// it down. A native tap clicks the page's own button, so today's code runs.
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
  const WATCHED_ATTRIBUTES = ['class', 'hidden', 'open', 'inert', 'aria-pressed', 'data-theme'];
  const SETTLE_EVENTS = ['transitionend', 'transitioncancel', 'animationend'];
  // The Settings row that turns the test on and off, kept on the phone:
  // missing or 'on' is on, so the test shows at once.
  const ROW_ID = 'glass-bar-toggle-btn';
  const STORAGE_KEY = 'glassBarTest';
  const ON = 'on';
  const OFF = 'off';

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
      return { visible, on: readSwitches(document), dark: html.getAttribute('data-theme') !== LIGHT_THEME };
    }

    function queue(call, { isHide = false } = {}) {
      chain = chain.then(call).catch(() => giveBack({ hideNative: !isHide }));
      return chain;
    }

    function send(state) {
      const last = lastSent;
      if (last && sameState(last, state)) return;
      lastSent = state;
      const nativeState = { on: state.on, dark: state.dark };
      if (!state.visible) {
        if (!last || last.visible) queue(() => glassBar.hide(), { isHide: true });
      } else if (!last || !last.visible) {
        queue(() => glassBar.show(nativeState).then(heightArrived));
      } else {
        queue(() => glassBar.update(nativeState));
      }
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
      window.addEventListener('resize', schedule);
    }

    function unwatch() {
      if (observer) observer.disconnect();
      observer = null;
      for (const type of SETTLE_EVENTS) document.removeEventListener(type, onSettled, true);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
    }

    function stopRunning() {
      running = false;
      unwatch();
      lastSent = null;
      nativeHeight = 0;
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

  function isSettingOn(storage) {
    try {
      return !storage || storage.getItem(STORAGE_KEY) !== OFF;
    } catch (error) {
      return true;
    }
  }

  function storeSetting(storage, isOn) {
    try {
      if (storage) storage.setItem(STORAGE_KEY, isOn ? ON : OFF);
    } catch (error) {
      // Not kept; the switch still works until the app closes.
    }
  }

  // Shows the row only where the native bar can show (iOS 26 and a
  // TestFlight or developer build), and starts the bar if it is on.
  async function installSettingsRow({ document, storage, glassBar, controller, haptics }) {
    const row = document.getElementById(ROW_ID);
    if (!row || !(await glassBar.available())) return;
    let isOn = isSettingOn(storage);
    const showState = () => row.setAttribute('aria-checked', String(isOn));
    // The light tap the system's own switches play, readied at the touch.
    row.addEventListener('pointerdown', () => {
      if (haptics) haptics.prepareTap();
    });
    row.addEventListener('click', () => {
      isOn = !isOn;
      storeSetting(storage, isOn);
      showState();
      if (haptics) haptics.tap();
      if (isOn) controller.start();
      else controller.stop();
    });
    showState();
    row.hidden = false;
    if (isOn) await controller.start();
  }

  function pageStorage() {
    try {
      return root.localStorage;
    } catch (error) {
      return null;
    }
  }

  const GlassBar = {
    BUTTON_IDS, NATIVE_CLASS, STORAGE_KEY, wantsNativeBar, readSwitches, isUncovered, createController,
    isSettingOn, installSettingsRow,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = GlassBar;
    return;
  }
  root.GlassBar = GlassBar;
  // Only the app's shell has a glass bar; the website and Android give null.
  const shell = root.NativeShell;
  if (shell && shell.glassBar) {
    installSettingsRow({
      document: root.document,
      storage: pageStorage(),
      glassBar: shell.glassBar,
      controller: createController({ document: root.document, window: root, glassBar: shell.glassBar }),
      haptics: root.AppHaptics,
    }).catch(() => {});
  }
})(this);
