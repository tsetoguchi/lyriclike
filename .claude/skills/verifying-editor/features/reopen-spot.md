# Reopen spot

A signed-in writer who leaves a saved page and comes back finds it where
they left it: the same scroll, the same picked word and, on a phone, the
same tab.

## Sub-features

- `spot-keep` leaving the page (`pagehide`, or the tab going hidden)
  writes `localStorage.reopen_spot`: `pageId`, `scrollTop`, `tab` and
  `word`. Only for a page already in the notebook.
- `spot-scroll` the next load scrolls `.lyrics-area` back.
- `spot-word` the word's rhymes show again.
- `spot-tab` on a phone, a spot left on Rhymes opens on Rhymes.

## How to get to it (user POV)

- Signed in, open a long page, scroll down, pick a word. Close the tab
  and open the site again.

## Driving it with Playwright MCP

Preconditions:

- Signed in as Ann (see `running-lyriclike-locally`), with
  `localStorage.tour_seen`, `sample_seen` and `theme = 'dark'` set.
- Open Solo from the sidebar and fill it with 60 lines
  (`'Line ' + n`), firing `input`.

- **Phone.** At 393×852, pick a word with `touchend` and click
  `#tab-rhyme-word`. `page.goto('about:blank')`, then load `/` again.
  The page is Solo, `.main` has `show-rhymes`, and `#tab-rhyme-word`
  holds the word. `JSON.parse(localStorage.reopen_spot)` has
  `pageId: 'smoke-solo'` and `tab: 'rhymes'`.
- **Desktop.** At 1440×900, set `.lyrics-area` `scrollTop = 400`, leave
  through `about:blank` and load `/`. `scrollTop` is 400 and
  `#selected-word` is the word picked before.
- **Proof.** Screenshot after the reload to
  `.playwright-mcp/reopen-spot/`.

## Gotchas

- Leaving writes the spot again, so removing `reopen_spot` and then
  navigating brings it straight back. Start from a new browser context
  to test without one.
- Signed out, nothing is kept: the page isn't in a notebook.
- A saved spot beats a linked word: `/?rhymes=ocean` shows the spot's
  word, not "ocean". Reported as a bug; don't write it into a recipe as
  expected.
