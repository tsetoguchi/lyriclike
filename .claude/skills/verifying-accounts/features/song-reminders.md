# Song reminders

A signed-in person turns the "your song is waiting" email off or on from
the account menu. The same switch also covers the one "Your first song
starts with one line" email a new account gets if it hasn't written. The
choice is saved to the account.

## Sub-features

- `reminders-on` shows the switch on for a new account.
- `reminders-off` turns it off, and it stays off after a reload.
- `reminders-back-on` turns it on again.

## How to get to it (user POV)

- The account row at the sidebar's foot (or the bottom of the rail when
  the sidebar is folded), then General, then "Song reminders". On a phone the
  switch is already on the account page, under "Notifications".
- The turn-off link in either email opens a box that asks first; only its
  button turns the emails off (`confirmStop` in `sharing.js`). It needs a
  signed token, so it isn't driven here.

## Driving it with Playwright MCP

Preconditions:

- Fresh seed, logged in as Pat.

- **On.** Click `#account-settings-btn`, then `#settings-tab-general`.
  `#reminders-toggle-btn` shows with `aria-checked="true"`, and `/api/me`
  has `reminders_on: true`.
- **Off.** Click the switch. `PUT /api/me/reminders` answers 200,
  `aria-checked` is `"false"` and `/api/me` has `reminders_on: false`.
  Load `/` again and reopen General: still off.
- **Back on.** Click it again. `aria-checked` and `reminders_on` are true.
- **Bad request.** A `PUT /api/me/reminders` with `{"on":"x"}` gets 400.
- **Failed save.** Make the save fail with `page.route('**/api/me/reminders', r =>
  r.fulfill({ status: 500, body: '{}' }))` and click the switch. It slides
  back, and `#reminders-error` reads "Couldn't save. Try again." Drop the
  route and click again: it saves and the line empties (`display: none`).
- **Proof.** Screenshots to `.playwright-mcp/song-reminders/`.

## Gotchas

- The switch is hidden until `/api/me` answers with `reminders_on`. Wait
  for the sign-in to finish before opening the menu.
- If a save fails, the switch slides back and a red line shows under it.
  Read `/api/me`, not only the switch.
- The seed leaves reminders on. Rerun it to reset.
