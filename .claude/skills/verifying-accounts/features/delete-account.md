# Delete account

A signed-in person asks to delete their account from the account menu. With
a password they give it again, and a wrong one asks again. The account is
signed out at once and wiped 14 days later by the reminders Worker's nightly
run; signing in before then keeps it.

## Sub-features

- `delete-ask` asks for the password before deleting.
- `delete-wrong` asks again, with a note, on a wrong password.
- `delete-done` signs out everywhere and shows the deletion date.
- `delete-kept` signing back in within the 14 days keeps the account and
  says so once.

## How to get to it (user POV)

- The account row at the sidebar's foot (or the bottom of the rail when
  the sidebar is folded), then Account, then "Delete account". An account
  with no password types its email instead (or DELETE, with Sign in with
  Apple).
- `/delete-account/` is a public page that explains these steps (Google
  Play links to it). It is not part of the in-app flow.

## Driving it with Playwright MCP

Preconditions:

- Fresh seed, logged in as Pat.

- **Ask.** Click `#account-settings-btn`, then `#settings-tab-account`, then
  `#settings-delete-account-btn`. A "Delete account" dialog says "This
  deletes your account and every page saved to it in 14 days. Sign in
  before then to keep it. Enter your password to confirm."
- **Wrong.** Fill `#dialog-input` with a wrong password and click
  `#dialog-confirm`. `DELETE /api/account` answers 403 and the dialog
  closes and opens again, now starting "That password isn't right." Wait
  for `#dialog-input` again before filling it; it is a new dialog.
- **Done.** Fill the right password and confirm. `/api/me` is 401, "Log
  in" shows, and the notice under the title reads "Your account will be
  deleted on <date 14 days out>. Sign in before then to keep it."
- **Kept.** Log in as Pat again. The notice reads "Welcome back. Your
  account won't be deleted." and Pat's pages are all there. Reloading does
  not show it again.
- **Proof.** Screenshots to `.playwright-mcp/delete-account/`.

## Gotchas

- These steps are the desktop ones. On a phone it is a page of its own with
  its own ids (`phone-account-page.md`).
- Pat is only gone once the wipe runs. To check it, run
  `purgeDueAccounts` with a time past the date (test/support/account-purge.mjs),
  or set `users.delete_after` to the past and run the reminders Worker.
