# Phone gestures

On a phone, swipes move between the sidebar, the lyrics and the
full-screen rhymes. Holding a switch in the bottom bar shows its name,
holding the rhymes chip peeks at the rhymes, and holding a page in the
sidebar opens that page's menu under the finger so one slide picks.

## Sub-features

- All of this is for an upright phone. On its side there is no
  lyrics/rhymes swipe, and only the left edge opens the sidebar.
- `swipe-sidebar` a swipe right anywhere on the lyrics opens the sidebar.
- `swipe-edge` a swipe right from the screen's left 20px opens the sidebar
  on the lyrics. On the rhymes it goes back to the lyrics instead.
- `swipe-rhymes` a swipe left on the lyrics opens the rhymes, sidebar
  stays shut.
- `hold-cursor` a finger held still on the lyrics for 350ms, then dragged
  either way, moves the cursor: no rhymes, no sidebar. From the screen's left
  20px a drag right still opens the sidebar.
- `swipe-back` a swipe right on the rhymes goes back to the lyrics,
  sidebar stays shut.
- `blank-tap` a tap on blank space in the rhymes goes back to the lyrics.
- `chip-peek` holding `#rhymes-chip` for 350ms shows the rhymes; lifting
  the finger goes back, and the click after it is eaten.
- `chip-flick` a drag down on `#rhymes-chip` of 40px or more hides it
  (`rhymes-button-hidden` on `<html>`), and `#rhymes-button-note` with Undo
  stands where it was for 8 seconds. Shorter, it springs back and is no tap.
  Signed in it stays hidden (`rhymes_button_hidden` in localStorage) until
  Undo or the account page's Rhymes button switch; signed out it is back on
  the next load. Hidden, the chip is still there for VoiceOver.
- `hold-name` holding a bar switch for 350ms shows its name above it.
- `hold-keep` letting go hides the name and leaves the switch as it was.
- `tap-switch` a quick tap still flips the switch.
- `page-hold` holding a page row in the sidebar for 350ms opens its menu
  (`#page-menu`: Share, Rename, Delete, or Leave on a shared page). Share
  shows only when the person can share or the page is already shared.
- `page-slide` the same finger slides onto an item (`.is-picking`) and
  lets go to run it. Letting go off the items leaves the menu open; a
  move over 10px before 350ms cancels the hold.
- `sheet-drag` a drag down on a word's meaning sheet (Rhymes, tap a chip)
  follows the finger; past a third of its height, or a flick, it closes,
  otherwise it springs back (sheet-drag.js). The Share and Invite sheets
  close the same way.

## How to get to it (user POV)

- Open the site on a phone. Swipe across the lyrics.
- Press and hold an icon in the bottom bar's switch capsule, let go.
- Signed in, open the sidebar, press and hold a page, slide onto Rename,
  let go.

## Driving it with Playwright MCP

Preconditions:

- A touch window per `phone-layout.md`. The main window can draw so slowly
  that swipes and springs stall. Close the welcome tour first:
  `page.keyboard.press('Escape')`, then `window.isCoachTourOpen()` is
  `false`.
- Playwright can't swipe or hold, so build the events by hand. Both
  helpers go inside `browser_run_code_unsafe`:

```js
// A swipe on the lyrics, in 6 moves.
const swipe = (fromX, toX, y = 400) => page.evaluate(([fromX, toX, y]) => {
  const target = document.getElementById('lyrics');
  const t = x => new Touch({ identifier: 1, target, clientX: x, clientY: y });
  const fire = (type, x, isDown) => target.dispatchEvent(new TouchEvent(type, {
    bubbles: true, cancelable: true, touches: isDown ? [t(x)] : [], changedTouches: [t(x)] }));
  fire('touchstart', fromX, true);
  for (let i = 1; i <= 6; i++) fire('touchmove', fromX + (toX - fromX) * i / 6, true);
  fire('touchend', toX, false);
}, [fromX, toX, y]);

// One touch pointer event on the Rhyme Scheme switch.
const press = (type, x, y) => page.evaluate(([type, x, y]) => {
  document.getElementById('rhyme-scheme-toggle').dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerType: 'touch', clientX: x, clientY: y, pointerId: 7, isPrimary: true }));
}, [type, x, y]);
```

Read where the writer is with
`document.querySelector('.main').classList.contains('show-rhymes')` and the
sidebar with `window.Sidebar.isOpen()`. Wait 600ms after each swipe.

- **Swipe sidebar.** On the lyrics, `swipe(150, 330)`. `Sidebar.isOpen()`
  is `true`. Shut it with `window.Sidebar.hide()` and wait a full second
  before the next swipe.
- **Swipe edge.** On the lyrics, `swipe(5, 200)`. The sidebar opens. Shut
  it again.
- **Swipe rhymes.** On the lyrics, `swipe(300, 120)`. `.main` has
  `show-rhymes` and the sidebar is shut.
- **Edge on the rhymes.** Fire `swipe(5, 200)` on `#rhymes-panel` (change
  the helper's target). Back on the lyrics, sidebar shut.
- **Swipe back.** Open the rhymes again (`#rhymes-chip`), `swipe(150, 330)`
  on `#rhymes-panel`. Back on the lyrics, sidebar shut.
- **Blank tap.** Open the rhymes, find a point where
  `document.elementFromPoint` returns `#rhyme-results` or `#rhymes-panel`
  (with 14px of blank around it, see `phone-layout.md`), and tap it with
  `touchscreen.tap`. Back on the lyrics after a short fade.
- **Peek.** On the lyrics, send a touch `pointerdown` to `#rhymes-chip`
  at its centre and wait 450ms: `show-rhymes`. Send `pointerup` to
  `window`, then `#rhymes-chip.click()` to stand in for the phone's click:
  back on the lyrics after a short fade (wait 700ms).
- **Hold cursor.** With `holdDrag` below: `holdDrag(150, 350, 450)` and
  `holdDrag(300, 100, 450)` return `false` and the writer stays on the lyrics,
  sidebar shut. The same move with no hold, `holdDrag(300, 100, 0)`, returns
  `true` and opens the rhymes. `holdDrag(5, 220, 450)` opens the sidebar. This
  shows only that no swipe takes the finger; made-up touches don't move the
  cursor, so check that on an iPhone.

```js
// Rest for `hold` ms, then drag. Returns whether a swipe took the finger.
const holdDrag = (x0, x1, hold) => page.evaluate(async ([x0, x1, hold]) => {
  const el = document.getElementById('lyrics');
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const fire = (type, x, isDown) => {
    const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
    return el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true,
      touches: isDown ? [t] : [], changedTouches: [t] }));
  };
  fire('touchstart', x0, true);
  await wait(hold);
  let isTaken = false;
  for (let i = 1; i <= 6; i++) {
    await wait(30);
    if (!fire('touchmove', x0 + (x1 - x0) * i / 6, true)) isTaken = true;
  }
  fire('touchend', x1, false);
  return isTaken;
}, [x0, x1, hold]);
```
- **Chip flick.** On the lyrics, `flick(30)`: it springs back and no rhymes
  open. Wait 700ms, `flick(50)`: `<html>` has `rhymes-button-hidden` and
  `#rhymes-button-note` reads "Rhymes hidden" with Undo. Tap
  `#rhymes-button-undo`: the class goes. Flick again and wait 9s: the note is
  gone and the chip stays hidden. Signed out, load `/`: the chip is back.

```js
const flick = dy => page.evaluate(dy => {
  const chip = document.getElementById('rhymes-chip');
  const r = chip.getBoundingClientRect();
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  const fire = (type, y) => chip.dispatchEvent(new PointerEvent(type, { bubbles: true,
    pointerType: 'touch', pointerId: 11, isPrimary: true, clientX: x, clientY: y }));
  fire('pointerdown', y); fire('pointermove', y + dy); fire('pointerup', y + dy);
  if (dy < 40) chip.click(); // the click a phone sends after a short drag
}, dy);
```
- **Hold name.** Note `aria-pressed` on `#rhyme-scheme-toggle`.
  `press('pointerdown', cx, cy)` at its centre, wait 450ms. `#switch-name`
  is not `hidden`, reads "Rhyme Scheme", and its centre is over the
  switch's centre.
- **Hold keep.** `press('pointerup', cx, cy)`, then
  `document.getElementById('rhyme-scheme-toggle').click()` to stand in for
  the click the phone sends after a hold. `#switch-name` is `hidden` and
  `aria-pressed` hasn't changed.
- **Tap switch.** Wait 600ms, `page.click('#rhyme-scheme-toggle')`:
  `aria-pressed` flips.
- **Sheet drag.** On the rhymes, click a `#rhyme-results .rhyme-word`, wait
  700ms. Drag `.def-popup` itself straight down from 10px under its top
  with `dragSheet` below. The sheet's height follows its meaning (258 to
  337px at 852 tall, capped at half the screen), so read
  `h = document.querySelector('.def-popup').offsetHeight` first. It closes
  past `h / 3` or on a flick of 0.5px/ms. Mid-drag its inline `transform`
  is a `translateY` and `.def-overlay`'s opacity is under 1.
  `dragSheet(25, 600)` and `dragSheet(h / 3 - 10, 600)` leave it open with
  no inline transform; `dragSheet(h / 3 + 10, 600)` closes it (no
  `.def-popup` after 500ms); `dragSheet(30, 40)` closes it as a flick.

```js
// Five moves spaced with real timers, so the sheet sees the speed.
const dragSheet = (dy, ms) => page.evaluate(async ([dy, ms]) => {
  const el = document.querySelector('.def-popup');
  const r = el.getBoundingClientRect();
  const x = r.x + r.width / 2, y0 = r.y + 10;
  const t = y => new Touch({ identifier: 2, target: el, clientX: x, clientY: y });
  const fire = (type, y, isDown) => el.dispatchEvent(new TouchEvent(type, {
    bubbles: true, cancelable: true, touches: isDown ? [t(y)] : [], changedTouches: [t(y)] }));
  fire('touchstart', y0, true);
  for (let i = 1; i <= 5; i++) {
    await new Promise(done => setTimeout(done, ms / 5));
    fire('touchmove', y0 + dy * i / 5, true);
  }
  fire('touchend', y0 + dy, false);
}, [dy, ms]);
```
- **Page hold.** Signed in as Ann (see `running-lyriclike-locally`),
  `localStorage.tour_seen`, `sample_seen` and `theme = 'dark'` set. Open
  the sidebar with `page.click('#notebook-btn')`. Send touch pointer
  events to the row itself, `#lyrics-list-items .lyrics-list-item` whose
  text has "Solo", even when the finger is over the menu (a touch stays
  with the element it began on):
  ```js
  const fire = (type, x, y) => page.evaluate(([type, x, y]) => {
    const row = [...document.querySelectorAll('#lyrics-list-items .lyrics-list-item')]
      .find(r => r.textContent.includes('Solo'));
    row.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch',
      clientX: x, clientY: y, pointerId: 9, isPrimary: true }));
  }, [type, x, y]);
  ```
  `pointerdown` at the row's centre, wait 450ms: `#page-menu-overlay` has
  `open` and shows Share, Rename, Delete. `pointermove` to the centre of
  `#page-menu [data-action=rename]`: it gains `.is-picking`; move to
  Delete (`[data-action=remove]`) and the class moves with it. Back to Rename and `pointerup`
  there: the menu closes and the "Rename page" box opens. Press
  `Escape`. It shuts the sidebar too, so click `#notebook-btn` again
  before the next hold.
- **Page hold miss.** Hold again, `pointerup` 300px below the row: the
  menu stays open. `Escape` shuts it.
- **Page hold cancel.** `pointerdown`, then after 100ms a `pointermove`
  30px sideways, wait 650ms: no menu.
- **Proof.** Screenshots to `.playwright-mcp/phone-gestures/`: one with the
  sidebar open after the mid-screen swipe, one with a switch's name
  showing during the hold, one with the page menu open.

## Gotchas

- A swipe that starts on a row that scrolls sideways, or while text is
  selected, belongs to that row. Start swipes on `#lyrics` with nothing
  selected.
- The hold helper skips the browser's own click. Without the stand-in
  `click()` you never test that the click after a hold is swallowed, and a
  bug there flips the switch the hold only named.
- A click within 500ms of a hold ends is eaten on purpose. Wait before the
  tap-switch step.
- Mouse presses never start a hold. A `pointerType` other than `touch`
  proves nothing.
- Space the sheet's moves with `setTimeout`. Paced by
  `requestAnimationFrame` the flick comes out too slow and the sheet stays
  open.
- Swipes do nothing while the welcome tour is open, and lyrics/rhymes
  swipes do nothing while the sidebar is open. A slow swipe switches only
  past half the screen; a quick flick needs 40px. Opening the sidebar from
  mid-screen needs at least 80px.
- `Sidebar.hide()` slides for a while. A swipe sent 700ms later can do
  nothing; wait a full second.
- The main test window can draw only a few frames a second. Then springs and
  fades stall: a made-up swipe does nothing, or the peek takes 3s to drop
  back. A new touch window doesn't have this. For how a swipe feels, trust `tools/sidebar-swipe-check.mjs` and
  `tools/tab-swipe-check.mjs`, which run in WebKit.
- Real iPhone touch can differ: the long-press callout, scroll stealing the
  drag. Ask the user to check the hold and the mid-screen swipe on an
  iPhone.
