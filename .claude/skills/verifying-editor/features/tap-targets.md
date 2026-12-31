# Tap targets

On a phone, or any touch screen, small controls get an unseen strip that
gives them a tap target's height (`--tap-target`, 44px) without moving
anything. Any window 768px wide or less gets them too, mouse or not.
On a wider desktop window with a mouse the sidebar strips are off; the
✕ marks can still be hit at 44px at every width.

## Sub-features

- `notebook-heading` the "Notebook" and "Shared with me" group headings in
  the sidebar (20px tall) takes a tap 20px above or below its middle.
- `foot-links` each link in the sidebar's foot (`#sidebar-foot-slot`,
  17px tall) takes a tap 20px above or below its middle and 11px either
  side. The links sit 12px apart with nothing between them.
- `close-marks` the ✕ on panels such as Log in (`.modal-close`) is a real
  44×44 circle on phones. On a desktop it is 28×28 with a 44px strip
  (`::after`).
- `slot-rows` rows an extension adds to the sidebar (`#sidebar-slot
  .sidebar-item`) get a full-width 44px strip.
- `show-more` the "+N more" chip under a rhyme group (`.show-more-btn`, in
  the rhymes panel) gets a 44px strip.
- `neighbours` every other control in the sidebar still takes a tap at
  its own middle.

## How to get to it (user POV)

- On a phone, open the sidebar (Notebook in the bottom bar). Tap just
  above or below "Notebook", or just above Privacy near the bottom (signed
  out, over the Log in button).

## Driving it with Playwright MCP

Preconditions:

- 393×852 with `isMobile` and `hasTouch`, `localStorage.tour_seen = '1'`
  and `localStorage.sample_seen = '1'` (without it the quiet first visit
  hides `#notebook-btn`), reload, then `page.click('#notebook-btn')` and wait about a second for
  the sidebar to slide in.
- Signed out, the foot slot holds only Privacy. An extension can add more,
  so stand some in: set `#sidebar-foot-slot`'s HTML to three short links
  with nothing between them.

Test a control with `document.elementFromPoint`: a tap lands when the
element it returns is the control or inside it.

```js
const tapZone = sel => page.evaluate(sel => [...document.querySelectorAll(sel)]
  .filter(e => e.getBoundingClientRect().width)
  .map(el => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const lands = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && el.contains(t); };
    return { name: el.innerText.trim(), misses: [[0, -20], [0, 20], [-11, 0], [11, 0]]
      .filter(([dx, dy]) => !lands(cx + dx, cy + dy)) };
  }), sel);
```

- **Notebook.** `tapZone('.list-group-toggle')`: every `misses` is
  empty. Signed in as Bo it returns both headings.
- **Foot links.** `tapZone('#sidebar-foot-slot a')`: every `misses` is
  empty.
- **Slot rows.** Stand one in: set `#sidebar-slot`'s HTML to
  `<button class="sidebar-item">Test item</button>`. Its `::after` height
  is `44px` and `tapZone('#sidebar-slot .sidebar-item')` misses nothing.
  Empty the slot after.
- **More.** Pick a word, open the rhymes with `#rhymes-chip`, scroll
  the button into view. `.show-more-btn`'s
  `::after` height is `44px` and `tapZone('.show-more-btn')` misses
  nothing.
- **Close marks.** Open Log in. At 393 the `.modal-close` box is 44×44 and
  its `::after` content is `none`. At 1440 with a mouse the box is 28×28 and
  the `::after` is 44px tall.
- **Neighbours.** Every other `button` and `a[href]` in the sidebar with a
  box, outside `.account-menu-popover`, still gets its own middle back
  from `elementFromPoint`.
- Run it at 393 and 360, signed out and signed in as Ann. Signed in, the
  foot links are hidden (their parent `.sidebar-links` is
  `display: none`), so
  only the Notebook and neighbours checks apply there.
- **Desktop.** At 1440 with no touch,
  `getComputedStyle(document.querySelector('.list-group-toggle'), '::after').content`
  is `none`.

## Gotchas

- Measuring a control's box isn't enough. On a desktop the ✕ marks are 28px
  boxes with a 44px `::after`, so a box check calls them too small when they
  aren't.
- The closed account menu's rows have boxes but can't be tapped. Leave
  `.account-menu-popover` out of the neighbours check, or it fails on main
  too.
- The Notebook strip reaches 4px into the first page row below it. That
  row is 46px tall, so its middle is still clear.
- The top rows (Create page, Rhyming dictionary, Guide, Take the tour)
  are full-size already and get no strip (`::after` content `none`).
