# Draft saving

A writer's text is kept in the browser, so it's still there after a
reload. Signed-in writers get a draft too; this file checks signed out.

## Sub-features

- `draft-store` writes the page to `localStorage.swag_draft` (title,
  body and save state).
- `draft-restore` puts it back on the next load. A draft with no words
  and the default title is skipped, but it still counts as a visit: the
  page comes back blank with "Write your lyrics" and no example card.
- Where the writer was on a saved page (scroll, tab, picked word) is a
  separate feature: `reopen-spot.md`.

## How to get to it (user POV)

- Type while signed out, then reload or come back later.

## Driving it with Playwright MCP

Preconditions:

- Signed out. Some text typed (for example the lines from
  `counts-and-scheme.md`).

- **Stored.** `localStorage.swag_draft` is JSON.
  `JSON.parse(localStorage.swag_draft).body` is the typed text.
  `localStorage.sample_seen` stays unset when the writing started on the
  blank first-visit page; it is `'1'` only after the example was opened
  and edited.
- **Reload.** `page.goto('http://localhost:8788/')` (not `page.reload()`).
  `#lyrics` still holds the text and the first-visit card
  (`#start-example`) stays hidden.
- **Proof.** Screenshot after reload to
  `.playwright-mcp/draft-saving/after-reload.png`.

## Gotchas

- `page.reload()` inside `browser_run_code_unsafe` can land on
  `about:blank`. Use `page.goto`.
- The sample verse is never saved. While it shows, `swag_draft` is
  `null`: it is never written, not written empty.
- Signing out wipes `swag_draft`.
- With two or more lines written signed out, a "Keep this page" button
  (`#save-keep`) can show. It opens sign-in (`save-nudge.js`).
