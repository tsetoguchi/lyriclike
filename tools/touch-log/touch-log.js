// TEMPORARY: walks through the touches to record for the swipe tuning and
// sends each one (every touchmove's x, y and time, where it started and where
// the page ended up) to tools/touch-log/server.mjs. Added to the page only by
// that server, and only with ?touchlog. Three sets:
//   ?touchlog           swipes meant and taken back (the first 32 recordings)
//   ?touchlog=accidents touches nobody means as a swipe, on the lyrics and rhymes
//   ?touchlog=versions  Back swipes and scrolls on the versions list and an
//                       old version (the server needs --extension for these)
// Add &who=<name> so each person's takes keep their own files.
(function touchLog() {
  'use strict';

  const params = new URLSearchParams(location.search);
  const SET = params.get('touchlog') || 'swipes';
  const WHO = (params.get('who') || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  // Each step: name, the screen it starts on, what to do, the screen it is
  // meant to end on. A step that ends where it starts is an accident: a
  // touch that should leave the screen as it was.
  const SETS = {
    swipes: {
      takes: 2,
      steps: [
        ['left-everyday', 'lyrics', 'Swipe LEFT like you normally would to see rhymes.', 'rhymes'],
        ['left-slow-far', 'lyrics', 'Drag LEFT slowly past the middle, then lift.', 'rhymes'],
        ['left-slow-short', 'lyrics', 'Drag LEFT slowly about a quarter of the way, then lift.', 'lyrics'],
        ['left-flick', 'lyrics', 'A quick SHORT flick left.', 'rhymes'],
        ['left-nudge', 'lyrics', 'A tiny nudge left, as if you started and changed your mind.', 'lyrics'],
        ['left-there-and-back', 'lyrics', 'Drag LEFT about halfway, then back right, then lift.', 'lyrics'],
        ['scroll-up', 'lyrics', 'Just SCROLL the lyrics up with your thumb, the way you naturally do. Not a swipe.', 'lyrics'],
        ['scroll-down', 'lyrics', 'Just SCROLL the lyrics down, naturally. Not a swipe.', 'lyrics'],
        ['scroll-fast', 'lyrics', 'A quick casual FLING scroll up or down, one-handed.', 'lyrics'],
        ['right-sidebar', 'lyrics', 'Swipe RIGHT to open the sidebar, normally.', 'sidebar'],
        ['right-nudge', 'lyrics', 'A tiny nudge right, as if you changed your mind.', 'lyrics'],
        ['sidebar-nudge', 'sidebar', 'On the open sidebar, a tiny nudge left.', 'sidebar'],
        ['sidebar-shut', 'sidebar', 'Swipe the sidebar shut (left), normally.', 'lyrics'],
        ['rhymes-back', 'rhymes', 'Swipe RIGHT to go back to the lyrics, normally.', 'lyrics'],
        ['rhymes-nudge', 'rhymes', 'A tiny nudge right, as if you changed your mind.', 'rhymes'],
        ['rhymes-flick', 'rhymes', 'A quick SHORT flick right.', 'lyrics'],
      ],
    },
    // Asked as things to do, not as gestures, so the hand moves as it would
    // in real use. One hand and a thumb, as most phone writing is.
    accidents: {
      takes: 5,
      steps: [
        ['slant-scroll', 'lyrics', 'One hand, thumb only. Read the lyrics, scrolling down a bit at a time as you read.', 'lyrics'],
        ['tap-slide', 'lyrics', 'Tap a word in the lyrics, quickly, as if you are in a hurry. (Only taps where the finger slid get saved.)', 'lyrics'],
        ['chip-reach', 'lyrics', 'One hand. Reach your thumb down and tap the rhymes chip at the bottom. Then come back to the lyrics.', 'lyrics'],
        ['twitch-scroll', 'lyrics', 'One hand. Scroll up and down quickly, a few times, like hunting for one line.', 'lyrics'],
        ['rhymes-tap-slide', 'rhymes', 'Tap rhyme words, quickly, as if picking one. (Only taps where the finger slid get saved.)', 'rhymes'],
        ['rhymes-scroll', 'rhymes', 'One hand. Scroll the rhymes list up and down, reading.', 'rhymes'],
      ],
    },
    versions: {
      takes: 5,
      steps: [
        ['list-scroll', 'list', 'One hand. Scroll the versions list up and down, looking for an old one.', 'list'],
        ['version-scroll', 'version', 'Open an old version. One hand: scroll through it, reading.', 'version'],
        ['list-back', 'list', 'Swipe RIGHT to go back to the lyrics, normally.', 'lyrics'],
        ['list-flick', 'list', 'A quick SHORT flick right to go back to the lyrics.', 'lyrics'],
        ['version-back', 'version', 'Swipe RIGHT to go back to the list, normally.', 'list'],
        ['version-flick', 'version', 'A quick SHORT flick right to go back to the list.', 'list'],
      ],
    },
  };
  const { takes: TAKES, steps: STEPS } = SETS[SET] || SETS.swipes;
  // Long enough for the spring to come to rest before the result is read.
  const SETTLE_WAIT_MS = 900;
  // Fewer moves than this was a tap, not a swipe.
  const MIN_MOVES = 2;
  const SAMPLE_LINES = [
    'Streetlights hum a tune I used to know', 'Every window glowing soft and low',
    'I keep your name folded in my coat', 'Like a letter that I never wrote',
    'The city burns so bright tonight', 'And I am learning how to hold the light',
  ];

  let index = 0;
  let touch = null;
  // The last take's note, kept while the panel refreshes.
  let lastNote = '';
  // The panel checks the screen this often, so "Go to the list first" turns
  // to "Ready" after a tap that went there.
  const REFRESH_MS = 500;

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 8px);transform:translateX(-50%);'
    + 'z-index:2147483647;width:320px;padding:10px 12px;border-radius:12px;background:#333;color:#fff;'
    + 'font:14px/1.35 -apple-system,sans-serif;pointer-events:none;opacity:.95';
  const text = document.createElement('div');
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:8px;margin-top:8px;pointer-events:auto';
  for (const [label, action] of [['Back', () => move(-1)], ['Skip', () => move(1)]]) {
    const button = document.createElement('button');
    button.textContent = label;
    button.style.cssText = 'flex:1;padding:8px;border-radius:8px;border:0;background:#555;color:#fff;font:inherit';
    button.addEventListener('click', action);
    buttons.append(button);
  }
  panel.append(text, buttons);
  document.body.append(panel);

  const total = STEPS.length * TAKES;
  const stepAt = i => STEPS[Math.floor(i / TAKES)];

  function screenNow() {
    if (document.body.classList.contains('sidebar-open')) return 'sidebar';
    if (window.PagePreview && window.PagePreview.isOpen()) return 'version';
    if (window.SidePanel && window.SidePanel.isOpen()) return 'list';
    return document.querySelector('.main').classList.contains('show-rhymes') ? 'rhymes' : 'lyrics';
  }

  function show(note = lastNote) {
    lastNote = note;
    if (index >= total) {
      text.innerHTML = '<b>All done. Thank you!</b><br>Tell Claude you are done.';
      return;
    }
    const [name, start, how, meant] = stepAt(index);
    const here = screenNow();
    const ready = here === start
      ? '<span style="color:#8f8">Ready.</span>'
      : `<span style="color:#fc6">Go to the ${start} first (you're on ${here}).</span>`;
    const goal = meant === start ? `Should stay on: <b>${meant}</b>.` : `Should end on: <b>${meant}</b>.`;
    text.innerHTML = `<b>${index + 1}/${total}</b> ${name}, take ${(index % TAKES) + 1}${WHO ? ` (${WHO})` : ''}<br>${how}<br>`
      + `${goal} ${ready}${note ? `<br><span style="color:#fc6">${note}</span>` : ''}`;
  }

  function move(by) {
    index = Math.max(0, Math.min(total, index + by));
    show('');
  }

  function fillSample() {
    const textarea = document.getElementById('lyrics');
    if (!textarea || textarea.value.trim()) return;
    const lines = [];
    for (let i = 0; i < 8; i++) lines.push(...SAMPLE_LINES, '');
    textarea.value = lines.join('\n');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.blur();
  }

  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1 || panel.contains(event.target)) {
      touch = null;
      return;
    }
    const first = event.touches[0];
    touch = {
      t0: event.timeStamp, startX: first.clientX, startY: first.clientY, start: screenNow(),
      target: event.target.id || event.target.className || event.target.tagName, moves: [],
    };
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', event => {
    if (!touch) return;
    const point = event.touches[0];
    touch.moves.push({ x: point.clientX, y: point.clientY, t: +(event.timeStamp - touch.t0).toFixed(2) });
  }, { capture: true, passive: true });

  document.addEventListener('touchend', event => {
    const ended = touch;
    touch = null;
    if (!ended || ended.moves.length < MIN_MOVES || index >= total) {
      setTimeout(show, SETTLE_WAIT_MS);
      return;
    }
    const [name, start, , meant] = stepAt(index);
    if (ended.start !== start) {
      setTimeout(show, SETTLE_WAIT_MS);
      return;
    }
    const point = event.changedTouches[0];
    const end = { x: point.clientX, y: point.clientY, t: +(event.timeStamp - ended.t0).toFixed(2) };
    const take = (index % TAKES) + 1;
    setTimeout(() => {
      const result = screenNow();
      const swipe = {
        name, take, source: 'iphone', who: WHO || undefined, set: SET,
        kind: meant === start ? 'accident' : 'meant', recorded: new Date().toISOString(),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        sidebarWidth: document.getElementById('sidebar').offsetWidth,
        start, meant, result, target: String(ended.target).slice(0, 60),
        startX: ended.startX, startY: ended.startY, moves: ended.moves, end,
      };
      fetch('/touch-log', { method: 'POST', body: JSON.stringify(swipe) });
      index += 1;
      show(result === meant ? '' : `Last one ended on ${result}, not ${meant}. Saved anyway (that's useful).`);
    }, SETTLE_WAIT_MS);
  }, { capture: true, passive: true });

  fillSample();
  show('');
  setInterval(() => {
    if (!touch) show();
  }, REFRESH_MS);
})();
