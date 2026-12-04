# Delete account

A signed-in person deletes their account from the account menu. With a
password they give it again, and a wrong one asks again.

## Sub-features

- `delete-ask` asks for the password before deleting.
- `delete-wrong` asks again, with a note, on a wrong password.
- `delete-done` deletes the account and signs out.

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

- **Ask.** Click `#account-settings-btn`, then `#account-page-btn`, then
  `#settings-delete-account-btn`. A "Delete account" dialog says "This
  deletes your account and every page saved to it. It cannot be undone.
  Enter your password to confirm."
- **Wrong.** Fill `#dialog-input` with a wrong password and click
  `#dialog-confirm`. `DELETE /api/account` answers 403 and the dialog
  closes and opens again, now starting "That password isn't right." Wait
  for `#dialog-input` again before filling it; it is a new dialog.
- **Done.** Fill the right password and confirm. `/api/me` is 401, "Log
  in" shows, and a login POST as Pat gets 401.
- **Proof.** Screenshots to `.playwright-mcp/delete-account/`.

## Gotchas

- Pat is gone afterwards. Rerun the seed to bring Pat back.
