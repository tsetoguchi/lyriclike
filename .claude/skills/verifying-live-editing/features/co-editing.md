# Co-editing

Two people open the same shared page, see who else is there, and see each
other's typing and carets within a second. The text reaches the database
a little later.

## Sub-features

- `live-open` lists the page for both people and opens it.
- `live-presence` shows who is here now, by name.
- `live-typing` shows each person's typing to the other.
- `live-caret` shows the other person's coloured caret and what they select.
- `live-colour` gives each writer one colour, for their name's dot, caret and
  selection. The owner is `data-writer="0"`, the first co-writer `"1"`.
- `live-full` a page at its limit (500,000 characters) takes deletes only.
- `live-persist` saves the joined text to the database.

## How to get to it (user POV)

- Owner: pick the page in the sidebar list.
- Co-writer: pick it under "Shared with me".

## Driving it with Playwright MCP

Preconditions:

- Site started with `--binding LIVE_EDITING=on`; its startup table shows
  `env.PAGE_ROOM ... [connected]`.
- Fresh reset (see `../SKILL.md`): both editors start at `hello`.

- **Open.** Both go to `/`. Ann's list shows Smoke and Solo; Bo's shows
  "You have no pages", then "Shared with me", Smoke, Ann. Both click
  Smoke in `#lyrics-list-items`.
  Both editors read `hello`.
- **Wait for the room.** Before anyone types, poll until both windows'
  `#presence-header` has a name. On a cold room this takes up to a
  minute: the first sockets fail and the retries back off. Typing before
  then still syncs later, but the timing checks below fail.
- **Presence.** On desktop the names are in `#presence-header`: Ann sees
  one name "Bö 鈴." (title "Bö 鈴木"), Bo sees "Ann". The "Here now: Bö 鈴木"
  and "Here now: Ann" labels are not in the name text: they are the
  aria-label of `#presence-header` itself, which is the button (the names
  inside it are spans). `#page-presence` adds a "here now" note,
  but only on phones (768px wide or less). On desktop it is hidden and
  its text runs together ("Bö 鈴.here now").
  `#share-btn` reads "Share" for Ann and "People" for Bo.
- **Ann types.** `#lyrics`, `Control+End`, type ` from Ann`. Poll Bo's
  `#lyrics` every 100ms; it shows the text within about a second.
- **Bo types** a new line. Ann sees it, and `#presence-over` has a
  `.presence-caret` whose `.presence-tag` reads "Bö 鈴.". The name
  shows for about 3 seconds (`is-tag-shown`), then fades; its text stays in
  the page. The caret stays where Bo left it after Bo's editor loses focus,
  and goes when Bo hides the tab or leaves.
- **Bo selects** the line (`Shift+Home`): Ann's `#presence-under` has
  `.presence-selection`.
- **Colours.** `#presence-header [data-writer]` is `1` in Ann's window and `0`
  in Bo's.
- **Saved.** The room writes to the database every 10s, so poll
  `GET /api/lyrics/smoke-page` every second for up to 15s. It returns the
  joined text, `role: "owner"` and `live: true` for Ann, and
  `role: "editor"` for Bo.
- **Full page.** Last, since it fills Smoke. Set Ann's `#lyrics` to 499,900
  characters and fire `input`: Bo gets them all. Add 200 more: they are taken
  back and `#page-notice-text` reads "This page is at its length limit."
  Delete 10: Bo sees it.
- **Proof.** Screenshots of both windows to
  `.playwright-mcp/co-editing/`.

## Gotchas

- Look Bo's page up again in every run-code call. Variables don't survive.
- Up to about a dozen `WebSocket ... failed` errors on a cold room are
  normal locally.
- A live page shows no offline notice at all: "Offline, changes will
  sync" was dropped.
- Known bug (12-31): right under the limit, new words that only just
  fit on Ann's screen are refused by the room. She reconnects over and
  over (`"code":4002` in the room's log) and Bo never gets them.
- Close codes never arrive locally. Check those on the preview site.
