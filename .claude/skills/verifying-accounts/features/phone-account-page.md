# Phone account page

On a phone the account menu is a full-screen page with everything on it.
Send feedback, Change password and Delete account slide in as pages over it,
each with a back arrow.

## Sub-features

- `page-all` shows every group at once: Settings, Notifications, Account and
  Legal.
- `page-rhymes-button` hides or shows the rhymes button over the lyrics.
- `page-password` changes the password with no box at the end, only a line.
- `page-delete` asks for the password on its own page.
- `page-feedback` opens Send feedback as a page.

## How to get to it (user POV)

- Signed in on a phone, open the sidebar (Notebook in the bottom bar) and
  tap the account row at its foot.

## Driving it with Playwright MCP

Preconditions:

- Fresh seed, logged in as Pat, 393x852.

- **Open.** Click `#notebook-btn`, then `#account-settings-btn`. The page
  shows Send feedback, Light mode, Rhymes button, Song reminders, Change
  password, Log out, Delete account and Privacy. `#settings-window`, the
  desktop window, stays hidden.
- **Rhymes button.** Tap `#rhymes-button-toggle-btn`: `<html>` has
  `rhymes-button-hidden` and `localStorage.rhymes_button_hidden` is `'1'`. Tap
  again to put it back.
- **Password.** Click `#change-password-btn`: `#password-overlay` has
  `is-page open`. Fill `#current-password` and `#new-password`, click
  `#save-password-btn`. The page slides away, `#security-status` reads
  "Password changed. Any other devices were signed out." and no box opens.
- **Delete.** Click `#settings-delete-account-btn`: `#delete-overlay` has
  `is-page open`. A wrong password in `#delete-input` and `#delete-confirm`
  keeps the page open, and `#delete-error` reads "That password isn't
  right." `#delete-page-back` goes back.
- **Feedback.** Click `#account-feedback-btn`: `#feedback-overlay` has
  `is-page open`. `#feedback-page-back` goes back.
- **Log out, then Cancel.** `#settings-sign-out-btn` asks first.
  `#dialog-cancel` keeps you signed in, and the account page stays open.
- **Close.** `#account-page-close` (✕) closes the page.
- **Proof.** Screenshots to `.playwright-mcp/phone-account-page/`.

## Gotchas

- The delete page has its own ids (`#delete-*`), not the desktop box's
  `#dialog-*`.
- This changes Pat's password. Rerun the seed before other features.
- A swipe right on one of these pages goes back too. Check that on an
  iPhone.
