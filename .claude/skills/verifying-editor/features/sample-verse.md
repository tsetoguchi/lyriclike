# Sample verse

A first-time visitor lands on their own blank page, not the sample. Under
the empty first line sits "Or start from an example" and a "Nobody Home"
card. The first-visit tour opens over the page; the page and the card
still take taps while it is open.

## Sub-features

- `first-blank` shows "Write your first line" over the empty pad, and the
  example card (`#start-example`) with the verse's first two sung lines and
  their letters `A` and `B`.
- `first-tour` opens the tour on "This page is yours". It ends itself on
  the first typed letter (trigger `wrote`), or on a touch screen when the
  line is tapped (trigger `tapped_line`).
- `first-write` fades the card on the first letter and takes it away for
  good; `first_write` is sent with `start: 'blank'`.
- `sample-show` (via the card) loads the verse, with "Nobody Home" as the
  title placeholder and rhymes for "you". There is no "Start your own"
  button; the first edit makes the page theirs.
- `sample-pointer` shows the "Click a word to explore rhymes" hint after
  the card is opened with the tour already gone.

## How to get to it (user POV)

- Open `lyriclike.com` for the first time (no saved draft).

## Driving it with Playwright MCP

Preconditions:

- Fresh first visit: `page.evaluate(() => localStorage.clear())`, then
  `page.goto('http://localhost:8788/')`. Wait about 2.5s for the
  dictionary and the tour.

- **Load.** `#lyrics` is empty. `#blank-greeting-title` reads "Write your
  first line" and `#start-example` is not hidden. On a desktop
  `document.activeElement.id === 'lyrics'`, so typing needs no click.
- **Tour.** `window.isCoachTourOpen()` is `true` and `#coach-title` reads
  "This page is yours". Typing one letter closes it; `#start-example`
  is hidden about 200ms later, and stays hidden if the page is wiped.
- **Example.** Fresh again, click `#start-example-btn`. `#lyrics` holds 5
  lines starting "(This is a sample verse.)", the tour moves to
  "Syllables and rhymes" with no Back button, and `#sample-clear` stays
  hidden. `localStorage.swag_draft` is still null until an edit.
- **Pointer.** Fresh again, press `Escape`, then click
  `#start-example-btn`. `#sample-pointer` has `.is-shown`.
- **Proof.** Screenshot to `.playwright-mcp/sample-verse/first-visit.png`.

## Gotchas

- Any saved `swag_draft`, or `sample_seen`, stops the first-visit page.
  Clear all of `localStorage` first, not just the draft.
- Arriving with `?rhymes=<word>` gets the word tour and no example card.
- Coming back without having written shows the card again, without the
  tour.
- "Create page" while signed out opens the sign-up box, not a blank page.
