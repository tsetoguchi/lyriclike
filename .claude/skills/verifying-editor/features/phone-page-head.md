# Phone page head

On a phone the page title scrolls away with the words, so a long lyric gets
the whole screen. Share and Invite stay pinned in the top right corner the
whole time, as icons in one glass pill.

## Sub-features

- `head-scroll` the title lives inside the lyric's scroller (`#page-head`
  is a child of `.lyrics-area`), so it scrolls away with the words. In a
  browser it is the page that scrolls; setting `.lyrics-area`'s `scrollTop`
  moves it all the same. Signed
  in, it starts below the pill.
- `head-pill` keeps Share (`#share-btn-phone`) and Invite
  (`#invite-btn-panel`) on screen in `#corner-pill` at every scroll
  position. Each is a 44×44 icon with no word showing. A page's own extra
  buttons (`#page-actions-phone`) join the same pill. After a failed save
  "Not saved. Try again" (`#save-pill-btn`) takes its place (`save-a-page.md`
  in the accounts guide).
- `head-title-tap` a tap on the title puts the cursor where you tapped and
  selects nothing. Enter moves to the words.
- `head-invite-single` never shows the row's own Invite (`#invite-btn`) on
  phones.

## How to get to it (user POV)

- Sign in on a phone, open a long page, scroll the words.

## Driving it with Playwright MCP

Preconditions:

- Signed in as Ann (`smoke-token-ann`, see `running-lyriclike-locally`).
  Invite only shows signed in with limits on: `window.currentUser.page_limit`
  is a number. The seeded Ann gets 5 from `DEFAULT_PAGE_LIMIT` in
  `.dev.vars`, so copy `.dev.vars` into a new worktree first.
- A 393×852 touch window (`running-lyriclike-locally`), `innerWidth` is 393.
  `check-duplicates.js` runs on the main window, so set that one to 393×852
  and signed in as Ann for the check.
- A long page. Fill `#lyrics` with 60 lines and fire `input`:
  ```js
  const ta = document.getElementById('lyrics');
  ta.value = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}`).join('\n');
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  ```

- **Top.** Run `check-duplicates.js`. `ok` is true. `#invite-btn` has
  computed `display: none`; `#invite-btn-panel` and `#share-btn-phone` show
  inside `#corner-pill`, 12px from the top. The title's top is below the
  pill's bottom.
- **Small scroll.** `document.querySelector('.lyrics-area').scrollTop = 30`.
  Run the check again. `ok` is true.
- **Long scroll.** Set `scrollTop = 1500`. The title is gone, the pill has
  not moved, and the check passes.
- **Title tap.** Back at the top, tap the middle of `#lyrics-panel-title`:
  it has focus and the selection is collapsed. Enter: focus is on `#lyrics`.
- **Proof.** Screenshot each scroll position to
  `.playwright-mcp/phone-page-head/`, and keep each check result.

## Gotchas

- PR #345 shipped two Invites here. A rule showing every button in the row
  (`.page-meta .toggle-btn:not([hidden])`) outranked the phone hide rule.
  Screenshots looked fine; only measuring caught it.
- After a long scroll the extra Invite is off screen, so the check passes
  even with the bug. The top and the small scroll are the ones that catch it.
- The corner Invite shows only an icon; its word is hidden. The check falls
  back to that hidden word, so it still pairs it with a row Invite that says
  "Invite". To prove the check works, force `#invite-btn` and its parents up
  to `#page-head` to `display: flex`: it must fail.
