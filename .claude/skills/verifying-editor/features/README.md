# Editor feature map

One file per thing a writer does in the editor. Read this index, then use
the matching file as the recipe. Setup, the `pickWord` helper and common
mistakes live in `../SKILL.md`.

## Baseline

- Site running on `http://localhost:8788` per `running-lyriclike-locally`.
- Signed out, `localStorage` and `sessionStorage` cleared, so `rhymeSort`
  and `rhymes_panel_open` are unset. The toggles live in `sessionStorage`.
- On a desktop that cleared state is a first visit, which starts quiet:
  no rhymes panel, no bar under the lyrics, sidebar folded, until the
  writer pauses typing for 1.5s or leaves the pad (`sample-verse.md`).
  A phone starts quiet too: no rhymes chip and no bottom bar. Set
  `localStorage.sample_seen = '1'` to skip it when a recipe needs the
  bar at once.
- Desktop 1440×900 unless the file says phone.
- Wording and focus follow the pointer. With a mouse it says "Click a word…"
  and a first visit focuses `#lyrics` by itself. On a touch screen it says
  "Tap a word…" and focuses nothing. The main test window can be either, so
  check `matchMedia('(pointer: coarse)').matches`. Phone files want the touch
  window from `running-lyriclike-locally`.
- Signed in, the test browser comes up in light mode. Every colour in
  these files is the dark theme, so set `localStorage.theme = 'dark'`
  before a signed-in load (`running-lyriclike-locally`).

## Proof rules

- Capture the action and the state after it, not only the final screen.
- Screenshots go in `.playwright-mcp/<feature>/`. Cleanup never deletes it.
- A journey that can't run says why. Never swap in an easier path.

## Features

- [Sample verse](./sample-verse.md): what a first visit shows.
- [Counts and scheme](./counts-and-scheme.md): syllable gutter, rhyme
  scheme letters, internal rhyme marks.
- [Pick a word](./pick-a-word.md): picking, rhyme chips, sort menu,
  a rhyme's meaning, closing and reopening the rhymes panel.
- [Draft saving](./draft-saving.md): signed-out text survives a reload.
- [Phone layout](./phone-layout.md): lyrics full screen at 393px, a
  rhymes chip that opens the rhymes full screen.
- [Sideways phone](./sideways-phone.md): lyrics and rhymes side by side on a
  phone turned on its side, with an edge to drag.
- [Phone page head](./phone-page-head.md): the title scrolls away; Share and
  Invite stay in one pill in the corner.
- [Phone gestures](./phone-gestures.md): swipes to the sidebar and between
  lyrics and rhymes, tap blank rhymes to go back, hold the chip to peek,
  hold a bar switch to see its name, hold a sidebar page to pick from its
  menu.
- [Bar switches](./bar-switches.md): three icon switches in the phone's
  bottom bar, a soft grey pill behind the on ones; word switches with a chip
  behind the on ones in the desktop bar under the lyrics.
- [Edge fades](./edge-fades.md): top and bottom of the lyrics fade while
  there is more past them, except where a phone browser scrolls the page.
- [Tap targets](./tap-targets.md): unseen 44px strips on small sidebar
  controls under a fingertip.
- [Reopen spot](./reopen-spot.md): a saved page reopens at the same
  scroll, word and phone tab.
