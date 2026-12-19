// Picks light or dark before the first paint, so a dark page never flashes
// white and a light one never flashes dark. The writer's saved choice wins;
// with none saved, the page follows the system and keeps following it.
// Dark is the page with no data-theme at all, so it stays exactly as it was.
// Signed out, the page is always dark: the switch lives in the account menu,
// so a visitor would have no way back from light. The session cookie can't be
// read here, so the first paint goes by the note splash.js leaves at sign-in,
// and auth.js's 'auth-checked' settles it.
(function pickThemeEarly() {
  'use strict';

  const THEME_STORAGE_KEY = 'theme';
  // Written by splash.js's rememberSignedIn, which auth.js calls.
  const SIGNED_IN_HINT_KEY = 'signed_in_hint';
  const LIGHT_QUERY = '(prefers-color-scheme: light)';
  // The browser bar's color, matching --desk in each theme.
  const BAR_COLOR = { dark: '#0a0d13', light: '#f9f7f2' };
  // The phone's clock and battery in the apps (@capacitor/status-bar). Its
  // DARK is light text for a dark page, and LIGHT is dark text for a light one.
  const STATUS_BAR_STYLE = { dark: 'DARK', light: 'LIGHT' };

  function savedTheme() {
    try {
      const value = localStorage.getItem(THEME_STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  // Hover fades on background and color would play on a theme change too, so
  // the elements that have one (rhyme group headers, chips) trailed the rest
  // of the page. They are off for the one style pass that flips the colors.
  const SWAP_CLASS = 'is-theme-swapping';

  // What Apple draws over the page (the glass bar, the glass buttons, the
  // clock) and the browser bar go by this one, not data-theme, so a reveal
  // (theme-switch.js) can hold them on the old theme until it has crossed
  // the screen.
  const NATIVE_THEME_ATTRIBUTE = 'data-native-theme';

  function apply(theme, { holdNative = false } = {}) {
    const root = document.documentElement;
    const changes = (root.getAttribute('data-theme') === 'light') !== (theme === 'light');
    if (changes) root.classList.add(SWAP_CLASS);
    if (theme === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    if (changes) {
      // Reading layout applies the new colors now, while nothing can fade.
      if (document.body) void root.offsetWidth;
      root.classList.remove(SWAP_CLASS);
    }
    if (!holdNative) applyNative(theme);
  }

  function applyNative(theme) {
    document.documentElement.setAttribute(NATIVE_THEME_ATTRIBUTE, theme);
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.setAttribute('content', BAR_COLOR[theme]);
    setStatusBar(theme);
  }

  // On the website, and in an app build without the plugin, this does
  // nothing. A refused call must not surface as an unhandled rejection.
  function setStatusBar(theme) {
    const plugins = window.Capacitor && window.Capacitor.Plugins;
    const statusBar = plugins && plugins.StatusBar;
    if (!statusBar || typeof statusBar.setStyle !== 'function') return;
    try {
      const result = statusBar.setStyle({ style: STATUS_BAR_STYLE[theme] });
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {
      // The clock keeps its last color; the page itself is still right.
    }
  }

  function hintsSignedIn() {
    try {
      return localStorage.getItem(SIGNED_IN_HINT_KEY) === '1';
    } catch {
      return false;
    }
  }

  let signedIn = hintsSignedIn();
  const system = window.matchMedia(LIGHT_QUERY);
  const systemTheme = () => (system.matches ? 'light' : 'dark');
  const current = () => savedTheme() || systemTheme();
  const shown = () => (signedIn ? current() : 'dark');
  apply(shown());
  system.addEventListener('change', () => apply(shown()));
  // auth.js sets window.currentUser before it sends this, on every answer.
  document.addEventListener('auth-checked', () => {
    signedIn = Boolean(window.currentUser);
    apply(shown());
  });

  function save(theme) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Private mode: the choice holds for this page only.
    }
  }

  // The account menu's Light mode switch (theme-switch.js) reads and sets it
  // here. Choosing saves the choice, so it no longer follows the system.
  // A reveal sets the page with setPage while the old one is still on
  // screen as a picture, then brings Apple's parts along with settleNative
  // once the new theme has covered it.
  window.AppTheme = {
    current,
    set(theme) {
      save(theme);
      apply(theme);
    },
    setPage(theme) {
      save(theme);
      apply(theme, { holdNative: true });
    },
    // Apple's parts take the theme the page shows now, whatever set it.
    settleNative() {
      applyNative(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
    },
  };
})();
