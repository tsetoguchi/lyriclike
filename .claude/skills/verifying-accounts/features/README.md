# Accounts feature map

One file per thing a person does with their account. Read this index, then
use the matching file as the recipe. Server bindings, the seed script and
common mistakes live in `../SKILL.md`.

## Baseline

- Site running on port 8788 with the password bindings from `../SKILL.md`.
- `seed-accounts.mjs` output loaded: `pat@local.test` (confirmed) and
  `sam@local.test` (pending). Password `lyric-test-pass-42`.
- Cookies and `localStorage` cleared, then `localStorage.tour_seen` and
  `localStorage.sidebar_open` set to `'1'`. Without `sidebar_open` a
  wide screen starts quiet with the sidebar folded, even after signing
  in, so "Create page" (`#new-lyric-btn`) sits off-screen and clicks
  time out.

## The account menu

- The account button, `#account-settings-btn`, is a row at the sidebar's
  foot with the initial and name. With the sidebar folded on a wide
  screen it moves to the bottom of the rail. Same id everywhere. (The
  phone start screen is switched off: `IS_ON` in `hub-gate.js`.)
- On a desktop the menu opens on its main view: the photo circle, name and
  email, then Settings with Send feedback (`#account-feedback-btn`), the
  Light mode switch (`#theme-toggle-btn`), Keyboard shortcuts, Notifications,
  Account and Legal. The last three each open their own view, and a view's
  items can't be clicked until it is open:
  - Notifications (`#notifications-page-btn`): the Song reminders switch.
  - Account (`#account-page-btn`): Change password, Log out and Delete
    account.
  - Legal (`#account-legal-btn`): a Privacy link only.
- On a phone the same button opens a full-screen page with everything on it
  at once. The three view buttons are hidden there, so skip those clicks
  (`phone-account-page.md`).
- "Rate LyricLike" shows only in the iPhone app, never on the web.

## Proof rules

- Capture the screen after each step, plus `/api/me` as a second view.
- Screenshots go in `.playwright-mcp/<feature>/`. Cleanup never deletes it.
- Rerun the seed between features that change a password or use a link.

## Features

- [Password log in](./password-log-in.md): email step, wrong and right
  password, mixed-case email, sign out.
- [Save a page](./save-a-page.md): create a page, name it, write, and see
  it again after logging back in.
- [Confirm email link](./confirm-email-link.md): finish a sign-up from the
  email link, and both used-link messages.
- [Reset password link](./reset-password-link.md): set a new password from
  the email link, and the used-link message.
- [Change password](./change-password.md): change it from the account
  menu.
- [Delete account](./delete-account.md): delete it from the account menu.
- [Song reminders](./song-reminders.md): turn the unfinished-song email
  off and on from the account menu.
- [Light mode](./light-mode.md): switch the page between light and dark
  from the account menu.
- [Account photo](./account-photo.md): pick, save and remove a photo.
- [Phone account page](./phone-account-page.md): the whole menu as one page
  on a phone, with pages that slide over it.

## Not coverable locally

- Sending the sign-up, reset and add-a-password emails, and Turnstile.
  Check on the real site.
- Google and Apple sign-in, which need the real providers.
