# Sideways phone

A phone turned on its side keeps the phone's buttons, but the rhymes open
beside the lyrics instead of over them. The edge between the two can be
dragged.

The phone apps are locked upright (`Info.plist`, `AndroidManifest.xml`), so
this shows only in a phone's browser. The layout is kept for later.

## Sub-features

- `side-start` lyrics only, with the bottom bar and the rhymes chip.
- `side-rhymes` the chip opens the rhymes in a panel on the right. The bar
  stays, under the lyrics only.
- `side-drag` the panel's edge drags from 280px to 60% of the screen.
- `side-bar` the bar never ducks when the lyrics scroll.
- `side-sidebar` the sidebar fills the screen in two columns.
- `side-turn` turning the phone back up keeps the rhymes open, full screen.

## How to get to it (user POV)

- Open the site on a phone and turn it sideways. Tap the rhymes chip.

## Driving it with Playwright MCP

Preconditions:

- A touch window (`running-lyriclike-locally`) with a long page typed and
  "night" picked. A window with no touch gets the desktop layout at this
  size, so check first that
  `matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)').matches`
  is `true`.

- **Turn.** `setViewportSize({ width: 852, height: 393 })`, wait a second.
  `.main` has `show-lyrics`, `#rhymes-chip` and `#bottom-nav` show.
- **Rhymes.** Tap `#rhymes-chip`. `#rhymes-panel` runs from x 472 to 852 and
  `#lyrics` ends left of it. `#bottom-nav` has no `off-screen` class, and
  `#bar-places` ends left of the panel.
- **Drag.** Press the mouse on `#resize-handle` and drag to x 100: the panel
  is 511px wide (60%). Drag to x 800: 280px.
- **Scroll.** `.lyrics-area` `scrollTop = 300`: `#bottom-nav` has no
  `ducked` class.
- **Turn back.** 393×852 with the rhymes open: `#rhymes-panel` fills the
  screen and `#bottom-nav` has `off-screen`.
- **Sidebar.** Close the rhymes, turn sideways, tap `#notebook-btn`.
  `#sidebar` is 852px wide, `display: grid`, with two columns.
- **Proof.** Screenshots to `.playwright-mcp/sideways-phone/`.

## Gotchas

- There is no swipe between lyrics and rhymes here, and only the left edge
  opens the sidebar by swipe.
- With the rhymes button hidden (`chip-flick` in `phone-gestures.md`), a
  sideways phone has no way to open the rhymes: the chip is 1×1px and there is
  no swipe. Turn it upright. Reported 12-31, not fixed.
- The notch's side margins show only on a real iPhone, in Safari. Ask the
  user to turn theirs.
