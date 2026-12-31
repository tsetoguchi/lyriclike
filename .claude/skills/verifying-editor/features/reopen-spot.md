# Reopen spot

A signed-in writer who leaves a saved page and comes back finds it where
they left it: the same scroll, the same picked word and, on a phone, the
rhymes still open if they were.

## Sub-features

- `spot-keep` leaving the page (`pagehide`, or the tab going hidden)
  writes `localStorage.reopen_spot`: `pageId`, `scrollTop`, `tab`
  (`'lyrics'` or `'rhymes'`), `word` and `at`, the time it was kept. Only
  for a page already in the notebook; a spot 6 hours old is dropped.
- `spot-scroll` the next load scrolls `.lyrics-area` back.
- `spot-word` the word's rhymes show again.
- `spot-tab` on a phone, a spot left with the rhymes open opens with the
  rhymes open. Only if a word was picked.

## How to get to it (user POV)

- Signed in, open a long page, scroll down, pick a word. Close the tab
  and open the site again.

## Driving it with Playwright MCP

Preconditions:

- Signed in as Ann (see `running-lyriclike-locally`), with
  `localStorage.tour_seen`, `sample_seen` and `theme = 'dark'` set.
- Open Solo from the sidebar and fill it with 60 lines
  (`'Line ' + n`), firing `input`.

- **Phone.** At 393×852, pick a word with `touchend`, blur the pad and
  click `#rhymes-chip`. `page.goto('about:blank')`, then load `/` again.
  The page is Solo, `.main` has `show-rhymes`, and `#rhymes-chip-word`
  (and the hidden `#tab-rhyme-word`) holds the word.
  `JSON.parse(localStorage.reopen_spot)` has `pageId: 'smoke-solo'`,
  `tab: 'rhymes'` and a number in `at`.
- **Phone scroll.** Pick a word, blur, `window.scrollTo(0, 400)`, leave and
  load `/`: `scrollY` is 400. Known bug (12-31): leave with the rhymes open
  instead, come back and close them, and `scrollY` is 0, not 400.
- **Desktop.** At 1440×900, set `.lyrics-area` `scrollTop = 400`, leave
  through `about:blank` and load `/`. `scrollTop` is 400 and
  `#selected-word` is the word picked before.
- **Linked word.** Leave again and load `/?rhymes=ocean`. The linked word
  wins: `#selected-word` is `ocean`, and only the scroll (400) comes back.
- **Proof.** Screenshot after the reload to
  `.playwright-mcp/reopen-spot/`.

## Gotchas

- Opening another page from the sidebar starts it at the top. Only coming
  back to the site brings the old scroll back.
- Leaving writes the spot again, so removing `reopen_spot` and then
  navigating brings it straight back. Start from a new browser context
  to test without one.
- In a phone's browser the page scrolls, not `.lyrics-area`; its `scrollTop`
  still answers for the page.
- Signed out, nothing is kept: the page isn't in a notebook.
- A linked word beats a saved spot's word (`window.cameForLinkedWord`):
  the spot then gives back only its scroll.
