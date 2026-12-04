// Picks light or dark before the first paint, so a dark page never flashes
// white and a light one never flashes dark. The writer's saved choice wins;
// with none saved, the page follows the system and keeps following it.
// Dark is the page with no data-theme at all, so it stays exactly as it was.
(function pickThemeEarly() {
  'use strict';

  const THEME_STORAGE_KEY = 'theme';
  const LIGHT_QUERY = '(prefers-color-scheme: light)';
  // The browser bar's color, matching --desk in each theme.
  const BAR_COLOR = { dark: '#0a0d13', light: '#f9f7f2' };

  function savedTheme() {
    try {
      const value = localStorage.getItem(THEME_STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  function apply(theme) {
    const root = document.documentElement;
    if (theme === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.setAttribute('content', BAR_COLOR[theme]);
  }

  const system = window.matchMedia(LIGHT_QUERY);
  const systemTheme = () => (system.matches ? 'light' : 'dark');
  const current = () => savedTheme() || systemTheme();
  apply(current());
  system.addEventListener('change', () => {
    if (!savedTheme()) apply(systemTheme());
  });

  // The account menu's Light mode switch (theme-switch.js) reads and sets it
  // here. Choosing saves the choice, so it no longer follows the system.
  window.AppTheme = {
    current,
    set(theme) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch {
        // Private mode: the choice holds for this page only.
      }
      apply(theme);
    },
  };
})();
