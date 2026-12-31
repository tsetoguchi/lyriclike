# Password log in

A person with an account logs in with email and password, sees a clear
message on a wrong password, and can sign out.

## Sub-features

- `login-email` asks for the email, then the password.
- `login-wrong` shows the wrong-password message.
- `login-right` closes the box and signs in.
- `login-case` accepts the email in any capitals.
- `login-out` asks first, then logs out from the account menu. Cancel keeps
  you signed in.
- `login-ran-out` when the sign-in has run out, the next load says so.

## How to get to it (user POV)

- Click "Log in" in the top bar. A phone has no top bar: Log in is at the
  top right of the page (`#sign-in-btn-phone`) and at the foot of the
  sidebar (`#sidebar-sign-in`).
- Log out: the account row at the sidebar's foot (or the bottom of the
  rail when the sidebar is folded), then "Log out" (at the foot of the list,
  whatever section is open), then "Log out" again in the box that asks.

## Driving it with Playwright MCP

Preconditions:

- Baseline from the README.

- **Open.** Click `#sign-in-btn`. The box reads "Log in or sign up".
- **Email.** Fill `#auth-email` with `pat@local.test`, click
  `#auth-submit`. Title becomes "Enter your password".
- **Wrong.** Submit a wrong password. `#auth-error` reads "That password
  isn't right. Try again or reset it."
- **Right.** Submit `lyric-test-pass-42`. The box closes. `/api/me`
  returns Pat.
- **Log out, then Cancel.** Click `#account-settings-btn`, then
  `#settings-sign-out-btn`. A "Log out" box asks
  "Are you sure you want to log out?" and `/api/me` is still 200. Click
  `#dialog-cancel`: still signed in. On a wide screen the settings window has
  closed (it closes before the question); on a phone the account page stays.
- **Log out.** Open the menu again, click `#settings-sign-out-btn`, then
  `#dialog-confirm`. `/api/me` is 401 and the editor is empty. Loading `/`
  again shows no notice.
- **Mixed case.** Log in again as `PAT@Local.test`. `/api/me` returns Pat.
- **Ran out.** Still signed in, `context.clearCookies()` and load `/`.
  `#page-notice-text` reads "You were logged out. Log in to get back to your
  songs." Log in: it goes.
- **Server problem.** Answer the log out's `POST` with a 500 (`page.route` on
  `**/api/auth/**`): a box says "That didn't work" and `/api/me` is still 200.
- **Proof.** Screenshots of each box to
  `.playwright-mcp/password-log-in/`.

## Gotchas

- Every password wrong means the server pepper doesn't match the seed.
- 429 answers are rate limits. Rerun the seed.
- Only a Google button means `PASSWORD_AUTH_ENABLED` is missing, or
  `/api/auth/methods` is slow or failed. Wait a second before deciding.
