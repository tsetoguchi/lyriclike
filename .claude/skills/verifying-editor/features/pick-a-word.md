# Pick a word

A writer clicks a word in their lyrics and the rhyme panel shows rhymes for
it, which they can sort and click to see what each one means.

## Sub-features

- `pick-select` picks the word under the caret and highlights it.
- `pick-rhymes` shows grouped rhyme chips. The groups, in order:
  Perfect, Almost perfect, Extra sound, Dropped sound, Same vowel, Ending
  only (`.rhyme-group-header .name`). Each chip is a
  `button.rhyme-word`. A group shows 30, then a "+N more"
  chip (`.show-more-btn`), where N is how many are still hidden.
- `pick-sort` reorders chips: Closest, Popular, A–Z, Random.
- `pick-meaning` opens a chip's meaning; the lyrics do not change.
- `pick-close` (desktop) the ✕ on the rhymes panel closes it. A chip at
  the top centre of the lyrics shows the picked word and its perfect
  rhyme count, and reopens the panel.
- `pick-search` the Search box at the top of the panel (`#rhyme-lookup`)
  shows rhymes for any typed word, without touching the lyrics.
- `pick-fold` a click on a group's header folds or opens it. A new word opens
  the first group again.
- `pick-hide` (desktop, signed in) with "Rhymes button" off in the settings
  window, closing the panel shows "Rhymes hidden" with Undo and no chip.
- `pick-keys` Ctrl (⌘ on a Mac) and the period key open and close the panel.
- `pick-empty` before any pick, the panel says "Click a word to see its
  rhymes" ("Tap a word in your lyrics / and its rhymes appear here" on a
  touch screen).

## How to get to it (user POV)

- Click a word in the lyrics (desktop) or tap it (phone).
- Use the sort button above the chips.
- Click a chip.
- Click the ✕ at the top of the rhymes panel. Click the chip over the
  lyrics to bring it back.

## Driving it with Playwright MCP

Preconditions:

- The three lines from `counts-and-scheme.md` are typed.
- `rhymeSort` unset (Closest).

- **Pick.** `pickWord(page, 'night')` (helper in `../SKILL.md`).
  `#selected-word` = `night`, `#selected-context` = the whole line.
- **Chips.** Six groups, Perfect to Ending only. Perfect is open with 30
  chips starting `right, might, quite, fight, light`, then "+176 more".
  Click that: all 206 show.
  "night" is amber (`#lyrics-highlight .highlight-word`).
- **Sort.** Click `#rhyme-sort-btn`, then
  `#rhyme-sort-menu [data-order="alphabetical"]`. Chips start
  `airtight, albright, alight, alright`, and the menu closes.
- **Search.** Fill `#rhyme-lookup` with `day` and wait 900ms:
  `#selected-word` is `day`. `Escape` in the box clears it, `night` is back
  and the panel stays open.
- **Meaning.** Click a chip. `.def-popup` opens with a meaning, and the
  line still says "night". Close it by clicking outside it.
- **Escape over a meaning.** Open a meaning with a mouse click and press
  `Escape`: `.def-popup` is gone and `RhymesPanel.isOpen()` is still
  `true`. Open one from the keyboard (focus a chip, `Enter`): focus is
  in `.def-popup`, and `Escape` sends it back to the chip.
- **Proof.** Screenshot the open meaning to
  `.playwright-mcp/pick-a-word/`.
- **Close.** Click `#rhymes-close-btn`. `.main` gains `rhymes-closed`,
  `#rhymes-panel` and `#resize-handle` are `display: none`,
  `localStorage.rhymes_panel_open` is `'0'`, and focus is on `#lyrics`.
  `#rhymes-chip` shows, centred over the lyrics panel, with
  `#rhymes-chip-word` = `night`, `#rhymes-chip-note` = `206 perfect
  rhymes` and `aria-label` "Open rhymes for night".
- **Pick while closed.** `pickWord(page, 'light')`. The panel stays closed
  and the chip word turns to `light`.
- **Reopen.** Click `#rhymes-chip`. `rhymes-closed` goes, `rhymes-opening`
  stays on, storage is `'1'`, the chip hides, focus is on the ✕, and
  `#selected-word` is `light`.
- **Escape.** With focus on the ✕, `Escape` closes the panel again.
  Click the chip to reopen.
- **Reload.** Closed stays closed after `page.goto`. Signed out, the chip
  then reads "Rhymes" with class `is-empty`, since the pick isn't kept.
  Click it: the panel shows the empty hint until a word is picked. A
  saved page signed in brings its word back instead (`reopen-spot.md`).
- **Proof.** Screenshot the closed panel with the chip to
  `.playwright-mcp/pick-a-word/`.
- **Keys.** With the panel closed, `Control+.` opens it.
- **Fold.** Click the first `.rhyme-group-header`: its `.rhyme-group` loses
  `open`. Pick another word: the first group is open.
- **Accents.** Type "I sit in the café" and pick "café": the whole word is lit
  and `#selected-word` is `café`.
- **Cursor.** Signed in with `localStorage.theme = 'light'`, pick a word:
  `#lyrics` has `is-caret-on-pick` and its `caretColor` is dark,
  `rgb(20, 25, 34)`.
- **Hidden button.** Signed in, turn off `#rhymes-button-toggle-btn` (settings
  window, General) and close the window. Click `#rhymes-close-btn`:
  `#rhymes-button-note` reads "Rhymes hidden" with Undo. Click
  `#rhymes-button-undo`: the chip is back, with focus.
- **Reset.** Pick `[data-order="closest"]` to set the sort back, and make
  sure the panel is open (`rhymes_panel_open` not `'0'`).

## Gotchas

- A Playwright click can't aim at one word. Use `pickWord`.
- Words under 2 letters don't pick.
- The sort choice is saved in `localStorage.rhymeSort` and leaks into the
  next run. So does a closed panel (`localStorage.rhymes_panel_open`).
- This ✕ and chip are the desktop ones. A phone has no tabs: its own
  `#rhymes-chip` sits under the lyrics and opens rhymes full screen
  (`phone-layout.md`).
- An open meaning's `.def-overlay` blocks every later click. Close it
  first, by clicking outside the sheet or with `Escape`. `Escape` takes
  only the meaning, even when a mouse click left focus on the chip; a
  second `Escape` then closes the panel.
