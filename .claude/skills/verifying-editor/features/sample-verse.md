# Sample verse

A first-time visitor lands on their own blank page, not the sample. It
says "Write your first line", and under it "Or try an example" with a
quiet "Nobody Home" card. Nothing else talks: no tour, no rhymes tip.
The tour opens only when the example is opened. The visit also starts
quiet: on a desktop no rhymes panel, no bar under the lyrics and the
sidebar folded; on a phone no rhymes chip and no bottom bar. They come
back once the writer pauses.

## Sub-features

- `first-blank` shows "Write your first line" over the empty pad, and the
  example card (`#start-example`) with the verse's first sung line. The
  greeting's rhymes tip (`#blank-greeting-hint`) is hidden on this visit.
- `first-write` fades the card on the first letter and takes it away for
  good; `first_write` is sent with `start: 'blank'`.
- `sample-show` (via the card) loads the verse, with "Nobody Home" as the
  title placeholder and rhymes for "you". There is no "Start your own"
  button; the first edit makes the page theirs.
- `sample-tour` opens over the example on a first open: 3 steps
  (syllables, try a rhyme, rhymes).
- `sample-pointer` shows the "Click a word to see its rhymes" hint ("Tap
  a word…" on a touch screen) instead
  when the tour has been seen and no word has been picked in the sample
  yet (`sample_hint_seen` unset). It points at the rhymes panel, so a phone,
  where the panel is hidden, shows nothing.
- `tour-replay` "Take the tour" in the sidebar (`#tutorial-btn`) plays the
  tour again, even once seen. On the writer's own page it is a different tour
  of 4 steps, starting "Write here".
- `sample-tag` signed out, the notebook lists the open example as
  "Nobody Home" with an "Example" tag.
- `quiet-start` `body` has `quiet-start quiet-bar quiet-rail`. Typing
  keeps all three. A 1.5s pause in typing, or leaving the pad, removes
  `quiet-start` and `quiet-bar` together, and the buttons pop in one at a
  time. `quiet-rail` goes when the sidebar opens or on sign-in. A page
  that loads with words already in it shows everything at once.

## How to get to it (user POV)

- Open `lyriclike.com` for the first time (no saved draft).

## Driving it with Playwright MCP

Preconditions:

- Fresh first visit: `page.evaluate(() => localStorage.clear())`, then
  `page.goto('http://localhost:8788/')`. Wait about 2.5s for the
  dictionary.

- **Load.** `#lyrics` is empty. `#blank-greeting-title` reads "Write your
  first line", `#start-example` is not hidden, `#blank-greeting-hint` is
  not shown, and `window.isCoachTourOpen()` is `false`. On a desktop
  with a mouse `document.activeElement.id === 'lyrics'`, so typing needs
  no click. In a touch window it is not focused: tap `#lyrics` first. `#rhymes-panel` and `#lyric-bar` are
  not shown (quiet start).
- **Write.** Type one letter. `#start-example` is hidden about 200ms
  later, and stays hidden if the page is wiped. Right after typing,
  `body` still has all three quiet classes; 2s later only `quiet-rail`
  is left.
- **Example.** Fresh again, click `#start-example-btn`. `#lyrics` holds 5
  lines starting "(Words in brackets don't count.)", the tour opens on
  "Syllables and rhymes" with 3 steps, and `#sample-clear` stays hidden.
  `localStorage.swag_draft` is still null until an edit. The notebook row
  reads "Nobody Home" with `.lyrics-list-owner` "Example".
- **Replay.** Press `Escape`, open the sidebar with `#rail-open-btn` and
  click `#tutorial-btn`. The tour is back on "Step 1 of 3".
- **Pointer.** Fresh again, set `localStorage.tour_seen = '1'`, reload,
  click `#start-example-btn`. `#sample-pointer` has `.is-shown` and
  reads "Click a word to see its rhymes" ("Tap a word to see its rhymes"
  on a wide touch screen). At 393×852 it has no `.is-shown`.
- **Proof.** Screenshot to `.playwright-mcp/sample-verse/first-visit.png`.

## Gotchas

- Any saved `swag_draft`, or `sample_seen`, stops the first-visit page.
  Clear all of `localStorage` first, not just the draft. The quiet start
  also needs `first_write_tracked`, `sidebar_open`, `signed_in_hint`,
  `first_sign_in_tracked` and `first_save_tracked` unset.
- The tour has a 4th step, "Your turn", aimed at `#sample-clear`. That
  button is still in the page but never shown, so the step is skipped.
- Arriving with `?rhymes=<word>` gets the word tour and no example card.
- Coming back without having typed anything shows the card again. Typing and
  then wiping the page does not: an empty draft is kept, and the page says
  "Write your lyrics" with no card.
- "Create page" while signed out opens the sign-up box, not a blank page.
