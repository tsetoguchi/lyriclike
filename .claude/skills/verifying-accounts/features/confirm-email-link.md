# Confirm email link

A person who signed up opens the link from their email, enters the
password they chose, and is signed in. Opening the link again says it was
already used.

## Sub-features

- `confirm-open` shows "Almost done" from the link.
- `confirm-wrong` refuses a password that isn't the sign-up one.
- `confirm-submit` signs the person in.
- `confirm-welcome` asks the new person "What brings you to LyricLike?" once.
- `confirm-used` explains an already-used link, signed in or out.

## How to get to it (user POV)

- Click the confirm link in the sign-up email.

## Driving it with Playwright MCP

Preconditions:

- Fresh seed (Sam pending). Cookies cleared.

- **Open.** Go to `/#signup_token=` followed by 64 `c`s. The fragment
  leaves the address bar. `#auth-title` reads "Almost done",
  `#auth-message` "Enter your password to finish signing up.", and
  `#auth-submit` "Finish signing up".
- **Wrong.** Submit any other password. `#auth-error` reads "That isn't
  the password you signed up with."
- **Submit.** Enter `lyric-test-pass-42`. The box closes. `/api/me` is
  Sam.
- **Welcome.** Within about 3 seconds a box opens: "What brings you to
  LyricLike?" with four answers and Skip. Click `#dialog-cancel` (Skip). It
  covers the page, so later clicks time out until it is closed.
- **Used, signed in.** Stay signed in, open the same link again, type any
  password and submit (an empty one is refused first: "Enter your password."). The form hides and `#auth-message` reads "That link was already
  used. You're signed in."
- **Used, signed out.** Clear cookies, load `/` fresh (`page.goto`). It says
  "You were logged out." (`password-log-in.md`), which is right. Then
  open the link again, type any password and submit. It reads
  "That link has expired or was already used. Sign up again." with a
  "Sign up again" button (`[data-auth-link=sign-up-again]`).
- **Proof.** Screenshots to `.playwright-mcp/confirm-email-link/`.

## Gotchas

- The real sign-up form can't finish locally (Turnstile test keys fail the
  hostname check). Use the seeded pending sign-up.
- "Confirm your email" is the heading in the email, not the dialog's title.
- Five wrong passwords delete the pending sign-up. Rerun the seed.
- Clearing cookies isn't enough for "Used, signed out". The open page
  still remembers who was signed in, and changing only the link's `#` part
  doesn't reload it, so it says "You're signed in." Load the page fresh.
