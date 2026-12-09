# Bar switches

On a phone the bottom bar has two groups: a capsule of switches
(`#bar-switches`: Syllables and Highlights) and two place icons
(`#bar-places`: Notebook and Create, names for screen readers only). A
switch's dots show its state: hollow grey with grey text when off;
filled white with white text and an amber chip behind it when on.

On a desktop (above 768px), the same switches (Syllables, Rhyme Scheme,
Internal Rhymes) sit in the bar under the lyrics (`#lyric-bar`), a rounded
bar as wide as the lyrics (720px at most). An on switch has a lighter chip
behind it and light text; an off one has no chip and grey text. The bar
shows words only: the icons are hidden there. It also holds Share and the
page's own buttons (`#page-actions`) on the right, signed in. Invite stays
in the lyrics' top corner. Text is 14px (`--bar-text`). Signed in, there
is no header on desktop; signed out, the header keeps only the wordmark,
Log in and Sign up.

## Sub-features

- `switch-off` an off switch has hollow dots in the label's grey, and no
  chip.
- `switch-on` an on switch has filled white dots, a white label and an
  amber chip (`--accent-wash` fill, `--accent-border` edge).
- `switch-no-dot` nothing is drawn under the label.
- `highlights-on` Highlights counts as on while either overlay is on.
- `places-plain` Create's icon is always white. Notebook's icon is white,
  and grey while the sidebar is open.
- `desktop-chips` in the bar an on switch has the chip fill
  (`--bar-chip`, `rgb(44, 52, 65)`) and an off one none.
- `desktop-bar` the bar sits under the scrolling words, never over them,
  centred in the lyrics panel. Share and `#page-actions` move into
  `#lyric-bar-actions` on desktop and back to the title row at phone
  width. `#invite-btn-panel` never moves.

## How to get to it (user POV)

- Open the site on a phone. Tap Syllables. Open Highlights and switch the
  overlays.
- Open the site on a desktop. Click the three switches in the bar under
  the lyrics. Make the window phone-narrow and wide again.

## Driving it with Playwright MCP

### Phone

Preconditions:

- Phone width per `phone-layout.md`, welcome tour closed.

Read a switch with:

```js
const look = id => page.evaluate(id => {
  const b = document.getElementById(id);
  const icon = b.querySelector('.nav-icon');
  // Create and Notebook icons have no circle, so guard it.
  const circle = icon.querySelector('circle');
  const dot = circle ? getComputedStyle(circle) : {};
  return { on: b.classList.contains('active'), fill: dot.fill, stroke: dot.stroke,
    icon: getComputedStyle(icon).color, label: getComputedStyle(b.querySelector('.nav-label')).color,
    under: getComputedStyle(b, '::after').content };
}, id);
```

White ink is `rgb(226, 231, 239)`, grey is `rgb(139, 150, 166)`.

- **On.** With `sessionStorage` cleared, Syllables is on.
  `look('syllable-toggle')` has
  `fill` white, `stroke` `none`, `icon` white, `label` white, `under`
  `none`. Its `backgroundColor` is `rgba(233, 180, 95, 0.1)` and
  `borderColor` `rgba(233, 180, 95, 0.45)`.
- **Off.** `page.click('#syllable-toggle')`. Now `fill` is `none`,
  `stroke` grey, `icon` grey, `label` grey, background transparent.
- **Highlights.** Click `#rhymes-menu-btn` to open its menu. It holds
  `#rhyme-scheme-toggle` and `#internal-rhyme-toggle` (moved there from
  the desktop bar). Turn both off: `#rhymes-menu-btn` reads off. Turn one on:
  it reads on.
- **Places.** `#create-btn`'s `icon` is white. `#notebook-btn`'s is
  white too; click it: the sidebar opens and its `icon` turns grey.
  `window.Sidebar.hide()`: white again.
- **Proof.** A screenshot of the bar (`clip` the bottom 92px) with one
  switch on and one off, to `.playwright-mcp/bar-switches/`.

### Desktop

Preconditions:

- 1440×900, `localStorage.tour_seen = '1'` and
  `localStorage.sample_seen = '1'`, `sessionStorage` cleared, then reload.
  Without `sample_seen` (or two typed lines) a first visit starts quiet
  and the bar is `display: none` (`sample-verse.md`). Syllables and Rhyme
  Scheme start on, Internal Rhymes off.

Read the bar with:

```js
const bar = () => page.evaluate(() => {
  const box = el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); };
  const sw = ['syllable-toggle', 'rhyme-scheme-toggle', 'internal-rhyme-toggle'].map(id => {
    const b = document.getElementById(id);
    return { id, parent: b.parentElement.id, on: b.getAttribute('aria-pressed'),
      fill: getComputedStyle(b).backgroundColor };
  });
  const area = document.querySelector('.lyrics-area').getBoundingClientRect();
  return { innerWidth, bar: box(document.getElementById('lyric-bar')),
    areaBottom: Math.round(area.bottom),
    header: getComputedStyle(document.querySelector('header')).display,
    actions: [...document.getElementById('lyric-bar-actions').children].map(e => e.id), sw };
});
```

- **Chips.** `bar()`: every switch's `parent` is `lyric-switches`. The two
  on switches have `fill` `rgb(44, 52, 65)`, Internal Rhymes
  `rgba(0, 0, 0, 0)`. The bar's top is at or below `areaBottom`.
- **Click.** `page.click('#internal-rhyme-toggle')`, move the pointer away
  (`page.mouse.move(5, 600)`): `aria-pressed="true"` and the chip fill.
- **Signed in** as Ann (see `running-lyriclike-locally`), with
  `localStorage.theme = 'dark'` set first. Without it the page comes up
  light and an on chip's fill is `oklch(0.995 0.003 85)`. `header` is
  `none`, and `actions` is `share-btn, page-actions`. `#invite-btn-panel`
  is in the lyrics' top-right corner. Signed out, `header` is `flex` and
  holds Log in and Sign up.
- **Phone and back.** Resize to 393: `#lyric-bar` is `display: none`, the
  switches are in `#bottom-nav` / `#rhymes-menu-popover`, `#share-btn` is
  back in `.panel-header`. Resize to 1440: all back in the bar.
- **Proof.** Screenshots of the bar (`clip` the bottom 90px) signed in and
  out at 1440 and 1000, to `.playwright-mcp/bar-switches/`.

## Gotchas

- The phone bar and the desktop bar share the buttons but not the rules:
  the phone colours above hold only at phone width, and the desktop ones
  only above 768px. `app.js` (`placeControlsForViewport`) moves them.
- A switch you just clicked is still under the pointer. Under the pointer
  an off switch is white, not grey, so move the pointer away before you
  read it.
- Forced-colours mode paints everything one colour. Hollow against filled
  still shows the state there, colour doesn't.
