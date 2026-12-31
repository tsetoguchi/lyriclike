# Bar switches

On a phone the bottom bar has two groups: a capsule of three switches
(`#bar-switches`: Syllables, Rhyme Scheme, Internal Rhymes, as icons
alone) and two place icons (`#bar-places`: Notebook and Create). Every
name is for screen readers only; holding a switch shows its name above
it (`switch-name-hold.js`, see `phone-gestures.md`). A switch shows its
state twice: off is a grey icon with hollow dots and no pill; on is a
brighter icon with filled dots on a soft grey pill. (Amber on switches are
turned off: `AMBER_ON` in `switch-look.js`.)

On a desktop (above 768px), the same switches (Syllables, Rhyme Scheme,
Internal Rhymes) sit in the bar under the lyrics (`#lyric-bar`), a rounded
bar as wide as the lyrics (720px at most). In a window 1200px or wider it
shrinks to the switches when it holds no other button. An on switch has a lighter chip
behind it and light text; an off one has no chip and grey text. The bar
shows words only: the icons are hidden there, unless the bar is 500px wide
or less, when icons take over. It also holds Share and the
page's own buttons (`#page-actions`) on the right; Share shows only signed
in. Invite stays in the lyrics' top corner. Text is 13px (`--bar-text`).
Signed in, the desktop header holds only an unseen heading for screen
readers; signed out, it keeps the wordmark, Log in and Sign up.

## Sub-features

- `switch-off` an off switch has hollow grey dots and no pill.
- `switch-on` an on switch has filled dots in `--bar-switch-on-ink` on a
  `--bar-switch-on-fill` pill. The pill is the button's `::before`.
- `switch-icons` the three switches are 52×44, icons only; their
  `.nav-label`s are 1×1px.
- `places-plain` Create's icon is always near-white (`--ink`). Notebook's
  icon is near-white, and grey while the sidebar is open.
- `desktop-chips` in the bar an on switch has the chip fill
  (`--bar-chip`, `rgb(44, 52, 65)`) and an off one none.
- `desktop-bar` the bar sits under the scrolling words, never over them,
  starting where the words start. Share and `#page-actions` move into
  `#lyric-bar-actions` on desktop and back to the title row at phone
  width. `#invite-btn-panel` never moves.

## How to get to it (user POV)

- Open the site on a phone. Tap each of the three switch icons. Hold one
  to see its name.
- Open the site on a desktop. Click the three switches in the bar under
  the lyrics. Make the window phone-narrow and wide again.

## Driving it with Playwright MCP

### Phone

Preconditions:

- Phone width per `phone-layout.md`, with `localStorage.sample_seen` and
  `tour_seen` `'1'` (a first visit hides the bar).

Read a switch with:

```js
const look = id => page.evaluate(id => {
  const b = document.getElementById(id);
  const icon = b.querySelector('.nav-icon');
  // Create and Notebook icons have no circle, so guard it.
  const circle = icon.querySelector('circle');
  const dot = circle ? getComputedStyle(circle) : {};
  const pill = getComputedStyle(b, '::before');
  return { on: b.classList.contains('active'), fill: dot.fill, stroke: dot.stroke,
    icon: getComputedStyle(icon).color, pill: pill.backgroundColor, pillOpacity: pill.opacity,
    width: b.getBoundingClientRect().width };
}, id);
```

In dark mode on is `rgb(226, 231, 239)` and off is `rgb(179, 189, 202)`.

- **On.** With `sessionStorage` cleared, Syllables and Rhyme Scheme are
  on. `look('syllable-toggle')` has `fill` and `icon`
  `rgb(226, 231, 239)`, `stroke` `none`, `pill`
  `rgba(255, 255, 255, 0.12)`, `pillOpacity` `1`, `width` 52.
- **Off.** `look('internal-rhyme-toggle')` has `fill` `none`, `stroke`
  and `icon` `rgb(179, 189, 202)`, and `pillOpacity` `0`.
- **Flip.** `page.click('#internal-rhyme-toggle')`: it reads on, and the
  word boxes appear on the lyrics.
- **Light.** Signed in with `localStorage.theme = 'light'`: an on switch's
  `icon` is `oklch(0.27 0.02 255)` and its `pill`
  `oklch(0.27 0.02 255 / 0.1)`.
- **Places.** `#create-btn`'s `icon` is near-white, `rgb(226, 231, 239)`.
  `#notebook-btn`'s is the same; click it: the sidebar opens and its
  `icon` turns `rgb(139, 150, 166)`. `window.Sidebar.hide()`: near-white again.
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
  `flex` but shows nothing, and `actions` is `share-btn, page-actions`. `#invite-btn-panel`
  is in the lyrics' top-right corner. Signed out, `header` is `flex` and
  holds Log in and Sign up, and `actions` is still `share-btn,
  page-actions`, both hidden.
- **Phone and back.** Resize to 393: `#lyric-bar` is `display: none`, the
  switches are in `#bar-switches`, `#share-btn` is
  back in `.panel-header`, hidden: the phone's Share is `#share-btn-phone`
  in the corner pill (`phone-page-head.md`). Resize to 1440: all back in the bar.
- **Proof.** Screenshots of the bar (`clip` the bottom 90px) signed in and
  out at 1440 and 1000, to `.playwright-mcp/bar-switches/`.

## Gotchas

- The phone bar and the desktop bar share the buttons but not the rules:
  the phone colours above hold only at phone width, and the desktop ones
  only above 768px (a phone on its side keeps the phone bar). `app.js` (`placeControlsForViewport`) moves them.
- A switch you just clicked is still under the pointer. Under the pointer
  an off switch is white, not grey, so move the pointer away before you
  read it.
- Forced-colours mode drops the chip's fill, so on switches get
  `Highlight` instead. Hollow against filled dots shows the state too.
