# Light mode

A signed-in person switches the page between light and dark from the
account menu. The choice is saved in the browser, not the account.

## Sub-features

- `follows-system` with no choice saved, the page follows the system's
  light or dark setting, and keeps following it.
- `switch` the Light mode switch flips the page at once and saves the
  choice, so it no longer follows the system.
- `kept` the choice survives a reload.
- `signed-out-dark` signed out, the page is always dark, whatever is
  saved.

## How to get to it (user POV)

- The account row at the sidebar's foot (or the bottom of the rail when
  the sidebar is folded), then "Light mode" on the menu's main view.

## Driving it with Playwright MCP

Preconditions:

- Logged in as Pat, `localStorage.theme` not set. The test browser reports
  a light system, so the page starts light.

Read the state with:

```js
const look = () => page.evaluate(() => ({
  on: document.getElementById('theme-toggle-btn').getAttribute('aria-checked'),
  theme: document.documentElement.dataset.theme || 'dark',
  saved: localStorage.theme ?? null,
  bar: document.querySelector('meta[name=theme-color]').content }));
```

- **Follows system.** Click `#account-settings-btn`. `look()` is
  `on: "true"`, `theme: "light"`, `saved: null`, `bar: "#f9f7f2"`.
  `page.emulateMedia({ colorScheme: 'dark' })` turns it to `on: "false"`,
  `theme: "dark"`, `bar: "#0a0d13"` with no reload. Set it back with
  `colorScheme: null`.
- **Switch.** Click `#theme-toggle-btn`. `on: "false"`, `theme: "dark"`,
  `saved: "dark"`. The menu stays open. Click again: light, `saved:
  "light"`.
- **Kept.** Load `/` again: still light. With `saved: "light"`,
  `emulateMedia({ colorScheme: 'dark' })` leaves it light.
- **Signed out.** Sign out (Account view, `#settings-sign-out-btn`): the
  page turns dark at once, no reload. Load `/`: `theme` is still `dark`
  while `saved` is still `"light"`.
- **Proof.** Screenshots of the open menu in both themes to
  `.playwright-mcp/light-mode/`.

## Gotchas

- Dark is the page with no `data-theme` attribute at all. Read
  `dataset.theme || 'dark'`, not the attribute alone.
- Other guides measure dark colours. They set `localStorage.theme = 'dark'`
  before a signed-in load; clear it before this feature. The live-editing
  guide sets it with `addInitScript` on the main window, which reruns on
  every load until the browser closes: `browser_close` first.
