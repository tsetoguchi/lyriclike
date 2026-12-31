# Phone layout

On a phone the lyrics fill the screen. There are no Lyrics and Rhymes
tabs: a rhymes chip floats over the bottom bar, and tapping it opens the
rhymes full screen. Picking a word updates the chip but keeps the writer
on their lyrics.

## Sub-features

- `phone-start` lyrics only: rhymes hidden, the tab bar hidden, the chip
  and the bottom bar showing.
- `phone-pick` puts the picked word on the chip: "Rhymes for night".
- `phone-rhymes` opens the rhymes full screen from the chip.
- `phone-back` the ✕, a tap on blank space in the rhymes, `Escape`, or a
  swipe right (`phone-gestures.md`) goes back to the lyrics.
- `phone-peek` holding the chip shows the rhymes until the finger lifts
  (`phone-gestures.md`).
- `phone-page-scroll` in a browser the page itself scrolls
  (`html.page-scrolls`), so Safari shrinks its address bar. Not in the apps,
  not sideways, and not while the rhymes show or a field has focus.
- `phone-nav` shows the bottom bar on the lyrics: a capsule with the
  Syllables, Rhyme Scheme and Internal Rhymes icons, and Notebook and
  Create as icons.

## How to get to it (user POV)

- Open the site on a phone. Tap a word. Tap the chip above the bottom bar.

## Driving it with Playwright MCP

Preconditions:

- A 393×852 touch window (`running-lyriclike-locally`). Check `innerWidth`
  is 393.
- `localStorage.sample_seen = '1'` (and `tour_seen = '1'`) before the
  load. Without it a first visit starts quiet and the chip and bar stay
  hidden until a 1.5s typing pause (`sample-verse.md`).

- **Start.** `#mobile-tabs` is `display: none`. `.main` has `show-lyrics`
  and `#rhymes-panel` is `display: none`. `#rhymes-chip` shows only
  "Tap a word for rhymes" (`#rhymes-chip-note`).
- **Nav.** `#bottom-nav` has opacity 1 and no `ducked` or `off-screen`
  class. Its children are `#bar-switches` (holding `#switch-name`,
  `#syllable-toggle`, `#rhyme-scheme-toggle` and `#internal-rhyme-toggle`)
  and `#bar-places` (holding `#notebook-btn` and `#create-btn`). Every
  `.nav-label` in the bar is 1×1px, for screen readers.
- **Pick.** `pickWord(page, 'night', 'touchend')`. The chip reads
  "Rhymes for night". "Rhymes for" is drawn by CSS, so `innerText` is only
  `night`. `#rhymes-chip-note` holds "206 perfect rhymes" but is hidden on
  phones. The view stays on the lyrics, on purpose.
  The hidden `#tab-rhyme-word` still holds the word.
- **Open rhymes.** Blur the pad, then click `#rhymes-chip`. `.main` has
  `show-rhymes`, `#rhymes-panel` is `display: flex`, the first group shows
  30 chips, `#bottom-nav` has `off-screen`, the chip is hidden and focus
  is on `#rhymes-close-btn`, with no ring after a tap: it doesn't match
  `:focus-visible`. Enter on the chip keeps the ring.
- **Back.** Click `#rhymes-close-btn`: `show-lyrics` and the bar are back.
  Open again and tap a blank point of the list, where
  `document.elementFromPoint` returns `#rhyme-results` or
  `#rhymes-panel`: back to the lyrics after a short fade (wait 900ms). `Escape` inside the rhymes does the
  same.
- **Page scroll.** Fill the page with 60 lines and blur. `<html>` has
  `page-scrolls`. `window.scrollTo(0, 300)`: `scrollY` and `.lyrics-area`'s
  `scrollTop` are both 300 and `#bottom-nav` has `ducked`. Focus `#lyrics` with
  `{ preventScroll: true }`: the class goes and `.lyrics-area` stays at 300.
  Blur: the class is back, `scrollY` 300. Open and close the rhymes: still 300.
  Turn to 852×393: the class goes; turned back, it returns.
- **Proof.** Screenshots to `.playwright-mcp/phone-layout/`.

## Gotchas

- `innerWidth` sometimes reports the old width after a resize. Measure at
  the width you meant.
- Phone layout is anything 768px wide or less, or a touch screen on its side
  up to 500px tall (`sideways-phone.md`).
- A tap on a group header or a chip is not a blank tap. Search for a
  blank point with `elementFromPoint` rather than guessing one, and make
  sure 14px around it is blank too: Chrome moves a near miss onto the
  closest chip. Folding the open group leaves plenty of room.
- Signed in, a reload can reopen on the rhymes (`reopen-spot.md`).
  Clear `localStorage` before a run that expects the lyrics first.
- Upright, the bar leaves while the rhymes are open and ducks once the lyric
  scrolls, but only if the words reach down to the bar. A short lyric keeps it. A visibility check can still pass at opacity 0; read the class.
- `pickWord` focuses the pad. Blur it before you expect `page-scrolls`.
- An iPhone tap doesn't focus the button tapped, so code that moves focus
  after a tap can draw the keyboard ring there. Chrome here focuses the
  button and hides that. Copy the tap with a `MouseEvent('click',
  { detail: 1 })` sent by script, in WebKit. `element.click()` has
  detail 0, which reads as the keyboard.
- Caret, keyboard and scroll behaviour on iPhone can't be checked here. Ask
  the user.
