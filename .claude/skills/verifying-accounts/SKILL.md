---
name: verifying-accounts
description: Use when a change touches LyricLike sign-in, sign-up, email confirm links, password reset, sign-out, account settings, or saving pages to an account, and needs checking in a real browser before a PR
---

# Verifying accounts

## Overview

Locally, the sign-up form can't finish: Cloudflare's Turnstile test keys
always fail the server's hostname check, and no email is sent. So
`seed-accounts.mjs` writes the rows a real sign-up and email would make,
with known tokens. Then the browser tests everything after the email.

**REQUIRED:** follow `running-lyriclike-locally` first, but start the server
with password accounts on (below).


## Feature map

`features/README.md` lists every feature this guide covers, one file each:
how a user reaches it, how to drive it, and what proves it works. Use it to
cover every entry point, not just the handy one. Keep it in step with the
app.

## Set up

1. Write and load the test accounts. Put the SQL in your scratchpad:
   ```bash
   node .claude/skills/verifying-accounts/seed-accounts.mjs <scratchpad>/accounts-seed.sql
   npx --yes wrangler@4.131.2 d1 execute lyricalmiracle_db --local --file <scratchpad>/accounts-seed.sql
   ```
   It prints the password (`lyric-test-pass-42`) and both links. Rerun both
   commands to reset; it also clears local rate limits.
2. Start the site with these bindings. The pepper must match the script's
   `LOCAL_PEPPER`, or every password is "wrong":
   ```bash
   npx --yes wrangler@4.131.2 pages dev . --port 8788 \
     --binding PASSWORD_AUTH_ENABLED=true \
     --binding PASSWORD_PEPPER=local-test-pepper-not-a-secret \
     --binding APP_BASE_URL=http://localhost:8788 \
     --binding TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA \
     --binding TURNSTILE_SITE_KEY=1x00000000000000000000AA
   ```
3. `/api/auth/methods` should answer `{"password":true,...}`.

| Account | State |
|---|---|
| `pat@local.test` | Confirmed, has a password, no pages |
| `sam@local.test` | Pending: signed up, email not confirmed |

## Run through

Start with cookies and `localStorage` cleared, then set
`localStorage.tour_seen = '1'` and `localStorage.sidebar_open = '1'` and
reload. Without `sidebar_open` a first visit on a wide screen keeps the
sidebar folded, and clicks on "Create page" time out.

1. **Log in.** `#sign-in-btn` opens "Log in or sign up". Fill `#auth-email`
   with `pat@local.test`, click `#auth-submit`. Title becomes "Enter your
   password".
2. **Wrong password.** `#auth-error` reads "That password isn't right. Try
   again or reset it."
3. **Right password.** The box closes. `/api/me` returns Pat.
4. **Save a page.** Signed in, "Create page" (`#new-lyric-btn`) opens a
   blank page with the title `#lyrics-panel-title` focused; no dialog. Type
   a title, press Enter, type a line, wait 2-3s. `/api/lyrics` lists the
   page, and `/api/lyrics/<id>` has the line as its `body`.
5. **Log out.** `#account-settings-btn`, then "Account" (`#account-page-btn`),
   then `#settings-sign-out-btn`. A box asks "Are you sure you want to log
   out?"; click `#dialog-confirm`. `/api/me` is 401 and the editor is empty.
   The account button is the row at the sidebar's foot, or the bottom of
   the rail when the sidebar is folded (see the README's account menu note).
6. **Log in again** as `PAT@Local.test` (mixed case). The saved page and its
   text come back.
7. **Confirm link.** Sign out, open
   `/#signup_token=` + 64 `c`s. Title "Almost done", "Enter your password
   to finish signing up." Submit the sign-up password: the box closes and
   `/api/me` is Sam. "What brings you to LyricLike?" opens a second or two
   later; click Skip (`#dialog-cancel`).
8. **Used link.** Still signed in, open the same link again and submit. It
   says "That link was already used. You're signed in."
9. **Reset link.** Clear cookies, open `/#reset_token=` + 64 `e`s. Title
   "Set a new password". Submit `fresh-reset-pass-77-xq`: signed in as
   Pat. A login POST with the old password gets 401; the new one gets 200.
10. **Change password and delete account.** Rerun the seed, log in as Pat,
   and follow `features/change-password.md`, then
   `features/delete-account.md`.
11. **Song reminders.** Rerun the seed, log in as Pat, and follow
   `features/song-reminders.md`.
12. **Light mode.** Logged in as Pat, follow `features/light-mode.md`.
13. **Account photo.** Logged in as Pat, follow `features/account-photo.md`.
14. **Phone.** Rerun the seed, log in as Pat at phone width, and follow
   `features/phone-account-page.md`.

Screenshot each new screen into `.playwright-mcp/`.

## Common mistakes

| Symptom | Cause |
|---|---|
| Every password is wrong | Server pepper doesn't match `LOCAL_PEPPER` |
| Sign-up form says the security check failed | Expected locally. Use the seeded pending sign-up |
| Click on `#new-lyric-btn` times out, "element is not visible" | First visit on a wide screen: the sidebar stays folded. Set `localStorage.sidebar_open = '1'` and reload |
| Every click after logging in times out | The "What brings you to LyricLike?" box is open. It shows once in an account's first week. The seed marks Pat as already asked, so only Sam gets it. Click Skip (`#dialog-cancel`) |
| The reset link says "expired" after a password change | Changing the password kills Pat's reset links. Rerun the seed |
| 429 answers | Rate limits. Rerun the seed |
| The confirm or reset link says "expired or was already used" on its first try | The seed file's links expire an hour after the file is written. Rerun `seed-accounts.mjs` to write a fresh file, then load it; reloading an old file gives dead links |
| Click on Sign out, Change password or Delete account times out | They are in the menu's Account view. Click `#account-page-btn` first; the menu opens on its main view every time. On a phone it is the other way round: there is no `#account-page-btn`, and everything is on one page |
| Only Google shows | `PASSWORD_AUTH_ENABLED` binding missing |
| Seed fails with `FOREIGN KEY constraint failed` | An older copy of the seed script. The current one clears every row that points at either test account |
| The extension script 404s in the console, then "Refused to execute script" | A `.dev.vars` copied from the main folder sets `EXTENSION_SCRIPT_URL`. Harmless here. So are the 400 and 403 lines from steps that send a wrong password on purpose |

## Hand to the user

Local runs can't check Turnstile or email delivery. If a change touches
either, ask the user to sign up on lyriclike.com with a real inbox after it
deploys, and say what to look for.
