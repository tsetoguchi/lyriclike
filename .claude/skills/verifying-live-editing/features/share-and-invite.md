# Share and invite

An owner adds people to a page by email and can remove them. A co-writer can
see who is on the page and leave it. Anyone signed in can copy a link that
invites a friend to LyricLike.

## Sub-features

- `share-add` adds a person by email and says so.
- `share-remove` takes a person off, without asking first.
- `share-people` shows a co-writer the list and "Leave this page".
- `share-leave` asks before leaving.
- `invite-copy` copies a short message with the invite link.

## How to get to it (user POV)

- Share: "Share" in the bar under the lyrics (a co-writer's says "People"),
  the Share icon in a phone's corner pill, or Share in a page's hold menu.
- Invite: the button in the lyrics' top right corner.

## Driving it with Playwright MCP

Preconditions:

- Site started with `LIVE_EDITING=on`, seed loaded, Ann and Bo each in their
  own window with Smoke open.

- **People.** Bo clicks `#share-btn`. `#share-title` reads
  `People on "Smoke"`, there is no email box, the list has Ann (Owner) and
  `bo@smoke.test (you)` (Joined), and `#share-leave` shows.
- **Leave asks.** Click `#share-leave`: "You'll lose access to "Smoke". Ann
  keeps it." Click `#dialog-cancel`.
- **Add.** Ann opens Solo and clicks `#share-btn`: `Share "Solo"`. Fill
  `#share-email` with `bo@smoke.test`, click `#share-submit`. The result
  reads "Shared with bo@smoke.test." and the list gains `bo@smoke.test` as "Invited".
  Add the same email again: "Already shared with bo@smoke.test."
- **People limit.** Add `x@smoke.test` too: "People limit reached" opens.
  Click `#dialog-confirm` (OK). Locally the limit only warns, so the person is
  added; remove them again.
- **Remove.** Click the ✕ on Bo's row. Bo is gone at once.
- **Close.** `Escape` closes the sheet.
- **Invite.** Click `#invite-btn-panel`. `#invite-link` holds an
  `/invite/<code>` address and `#invite-seats` has 5 dots. Allow the
  clipboard (`context.grantPermissions(['clipboard-read',
  'clipboard-write'])`), click `#invite-copy`: it reads "Copied" for about 2
  seconds, and the clipboard holds "Come write songs with me on LyricLike:"
  and the link.
- **Proof.** Screenshots to `.playwright-mcp/share-and-invite/`.

## Gotchas

- Share needs live editing on. With it off, nobody can add people.
- On a phone that has a system share sheet, Invite shows one Share button
  (`#invite-share`) instead of the link. Check that on an iPhone.
- One address gets 2 invite emails a day, sent or not. The third add says
  "They're added, but we couldn't email them today." instead. The seed doesn't
  clear that count.
- No email is sent locally. Check the real one on the live site.
- Reseed afterwards: a shared Solo changes what other guides see.
