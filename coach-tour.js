// A first-visit tour: the page dims, one part at a time is lit, and a card
// beside it says what that part does. storage.js starts the first-visit tour
// over a new visitor's blank page, or the word tour for someone arriving from
// a rhyme page with one word's rhymes open. Once either is finished or
// skipped, neither comes back in this browser.
(function defineCoachTour() {
  'use strict';

  const SEEN_KEY = 'tour_seen';
  // Lets the sample and its rhymes settle first, so nothing moves under the
  // light as the tour opens.
  const START_DELAY_MS = 600;
  // Room left around a lit part, and between it and the card. Wide enough
  // that the light's feathered edge falls on the margin, not the part.
  const SPOT_PADDING_PX = 12;
  const CARD_GAP_PX = 12;
  // Matches the page's side gutter, so the card never touches the screen edge.
  const EDGE_PX = 16;
  const OPENING_CLASS = 'is-opening';
  const OPEN_CLASS = 'is-open';
  const CLOSING_CLASS = 'is-closing';
  const NEW_STEP_CLASS = 'is-new-step';
  const LIVE_CLASS = 'is-live';
  const DASH_CLASS = 'coach-dash';
  const DASH_DONE_CLASS = 'is-done';
  const NEXT_LABEL = 'Next';
  const LAST_LABEL = 'Got it';
  // Sent by the editor when a word is picked by hand; a step that asks for
  // that click moves on when it hears this.
  const RHYMES_PICKED_EVENT = 'rhymes-picked';
  // tour_ended's triggers when the first-visit tour steps aside for writing:
  // a letter typed, or on a touch screen the tap on the line, since the
  // keyboard it raises leaves no room for the card.
  const WROTE_TRIGGER = 'wrote';
  const TAPPED_LINE_TRIGGER = 'tapped_line';
  // The phone layout shows the rhymes on their own tab. Once that tab is
  // tapped, the rhymes it opened are lit along with it.
  const RHYMES_TAB = '.mobile-tab[data-tab="rhymes"]';
  const OPEN_RHYMES = '.main.show-rhymes #rhymes-panel';
  const LYRICS_TAB_NAME = 'lyrics';
  // tour_ended's trigger when the page goes away with the tour still open.
  const LEFT_TRIGGER = 'left';
  // friend-invite.js, a module, may hold the tour, and DOMContentLoaded only
  // fires once every module has run.
  const modulesRun = new Promise(done => {
    document.addEventListener('DOMContentLoaded', done, { once: true });
  });
  // splash.js covers the page with the logo; the tour starts once it lifts,
  // so the delay is counted on a page the visitor can see.
  const SPLASH_CLASS = 'is-splashing';
  const SPLASH_FADING_CLASS = 'is-splash-fading';
  const SPLASH_LIFTED_EVENT = 'splash-lifted';

  // `{Click}` and `{click}` become "Tap" and "tap" on touch screens, and
  // `{word}` the word a rhyme page linked to. A target
  // matching several elements lights them all as one. A `live` part takes
  // clicks, so what the card offers can be tried; on a phone its stand-in
  // takes them only when the step is `phoneLive`. A step whose part
  // is hidden is passed over. The gutters slide open after load, so they are
  // judged by their switch (`shownWhen`) rather than a width that may still be
  // zero. A step with `advanceOn` asks for an action and moves on by itself
  // when the page reports that event. Next stays, so the ask is never the
  // only way on.
  const SWITCHES_STEP = {
    // On a phone the switches live in the bottom bar: Syllables, and the
    // rhyme letters inside Highlights.
    target: '#syllable-toggle, #rhyme-scheme-toggle',
    phoneTarget: '#bottom-nav #syllable-toggle, #bottom-nav #rhymes-menu-btn',
    live: true,
    title: 'Show or hide them',
    text: '{Click} these to turn the syllable counts and the rhyme letters ' +
      'on and off.',
    phoneText: 'Tap Syllables to turn the counts on and off. The rhyme ' +
      'letters are under Highlights.',
  };

  // The numbers and the letters share one card, and the switches that turn
  // them off are what it lights.
  const NUMBERS_STEP = {
    ...SWITCHES_STEP,
    title: 'Syllables and rhymes',
    text: 'The numbers are syllables, and the letters show which lines rhyme. ' +
      'Turn either off here.',
    phoneText: 'The numbers are syllables, and the letters show which lines ' +
      'rhyme. Tap Syllables to turn the counts off; the letters are under ' +
      'Highlights.',
  };

  // Another line's last word than the one already picked, so the rhymes that
  // appear are the visitor's doing.
  const TRY_RHYME_STEP = {
    target: '#lyrics-highlight .lyric-word[data-start="' +
      SAMPLE_VERSE.lastIndexOf(SAMPLE_TOUR_WORD) + '"]',
    live: true,
    advanceOn: RHYMES_PICKED_EVENT,
    title: 'Try a rhyme',
    text: '{Click} "' + SAMPLE_TOUR_WORD + '" to see what rhymes with it.',
  };

  const RHYMES_STEP = {
    target: '#rhymes-panel',
    phoneTarget: RHYMES_TAB + ', ' + OPEN_RHYMES,
    live: true,
    phoneLive: true,
    title: 'Rhymes',
    text: '{Click} a word in your lyrics and its rhymes show here. {Click} ' +
      'a rhyme to see what it means.',
    phoneText: 'Your rhymes are on this tab. Tap it to see them, then tap ' +
      'one to see what it means.',
  };

  const NEXT_LINE_STEP = {
    target: '#rhymes-panel',
    phoneTarget: RHYMES_TAB,
    title: 'The next line',
    text: 'When you start a new line, the rhymes switch to the last word of ' +
      'the line above, ready for the word that answers it.',
  };

  // Four steps, not six: the sample already says it is one, and the
  // next-line rhymes are on the empty pad's own hint, so the tour keeps only
  // what a first look would miss.
  const SAMPLE_STEPS = [
    NUMBERS_STEP,
    TRY_RHYME_STEP,
    {
      ...RHYMES_STEP,
      text: 'The rhymes for the word you picked show here. {Click} one to ' +
        'see what it means.',
    },
    {
      target: '#sample-clear',
      live: true,
      title: 'Your turn',
      text: 'When you are ready, clear the sample and write your own.',
    },
  ];

  // The pad is blank, so the rhymes they came for lead.
  const WORD_STEPS = [
    {
      target: '#rhymes-panel',
      phoneTarget: RHYMES_TAB,
      live: true,
      title: 'Rhymes for "{word}"',
      text: 'Everything here rhymes with "{word}", the closest first. {Click} ' +
        'one to see what it means.',
      phoneText: 'Your rhymes for "{word}" are on this tab, the closest first.',
    },
    {
      target: '#lyrics',
      live: true,
      title: 'Write here',
      text: 'Type your lyrics here. {Click} any word you write to see what ' +
        'rhymes with it.',
    },
    SWITCHES_STEP,
  ];

  // Replayed from the sidebar over the writer's own page, so nothing here
  // speaks of a sample.
  const PAGE_STEPS = [
    {
      target: '#lyrics',
      title: 'Write here',
      text: 'This is your page. Type your lyrics here, one line at a time.',
    },
    NUMBERS_STEP,
    RHYMES_STEP,
    NEXT_LINE_STEP,
  ];

  // A first visit opens on the visitor's own blank page. The first card
  // lights the empty line and the example under it, and both take taps. It
  // steps aside the moment they type, since that is all it asks. When the
  // pad fills by itself (the example opened, or a signed-in writer's page
  // arriving) it moves on to what is now there.
  const FIRST_STEPS = [
    {
      // The page's title is lit with its first line: the light's edge would
      // otherwise cut across it.
      target: '#lyrics-panel-title, #blank-greeting',
      // The greeting keeps its size when hidden, so the blank pad is asked
      // for: a pad filled before the tour starts skips this card.
      shownWhen: '#lyrics:placeholder-shown',
      live: true,
      caretInPad: true,
      title: 'This page is yours',
      text: '{Click} the line and write. Each line gets its syllable count as ' +
        'you go.',
      // With a keyboard the caret is already in the line.
      keyboardText: 'Start typing your first line. Each line gets its ' +
        'syllable count as you go.',
    },
    NUMBERS_STEP,
    RHYMES_STEP,
    NEXT_LINE_STEP,
  ];

  const TOURS = { sample: SAMPLE_STEPS, word: WORD_STEPS, page: PAGE_STEPS, first: FIRST_STEPS };

  const tourEl = document.getElementById('coach-tour');
  if (!tourEl) return;
  const spotEl = tourEl.querySelector('.coach-spot');
  const blockEls = tourEl.querySelectorAll('.coach-block');
  const dashesEl = tourEl.querySelector('.coach-steps');
  const cardEl = tourEl.querySelector('.coach-card');
  const titleEl = document.getElementById('coach-title');
  const textEl = document.getElementById('coach-text');
  const countEl = tourEl.querySelector('.coach-count');
  const backBtn = document.getElementById('coach-back');
  const nextBtn = document.getElementById('coach-next');
  const skipBtn = document.getElementById('coach-skip');
  const lyricsEl = document.getElementById('lyrics');
  let tourName = '';
  let tourWord = '';
  let steps = [];
  let stepIndex = 0;
  let placeFrame = null;
  // What had focus when the tour opened, handed back when it ends.
  let focusBeforeTour = null;
  // Set by the visitor's own typing, which the first-visit tour never covers.
  let hasWritten = false;

  // Storage that throws can't remember the tour, and one that comes back on
  // every visit is worse than none, so it counts as seen.
  function isSeen() {
    try {
      return localStorage.getItem(SEEN_KEY) !== null;
    } catch {
      return true;
    }
  }

  function markSeen() {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      // Nothing to keep it in; the tour just ends for this visit.
    }
  }

  function isTouchPrimary() {
    return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  }

  function isVisibleRect(rect) {
    return rect.width > 0 && rect.height > 0;
  }

  function unionRect(rects) {
    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    const right = Math.max(...rects.map((rect) => rect.right));
    const bottom = Math.max(...rects.map((rect) => rect.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  function rectOf(selector) {
    const rects = [...document.querySelectorAll(selector)]
      .map((el) => el.getBoundingClientRect())
      .filter(isVisibleRect);
    return rects.length > 0 ? unionRect(rects) : null;
  }

  // The phone target is used only when it is on screen, which is how the
  // tabbed layout is told apart from the side-by-side one.
  function targetRect(step) {
    return phoneRectOf(step) || rectOf(step.target);
  }

  function isTabLayout() {
    return rectOf(RHYMES_TAB) !== null;
  }

  function phoneRectOf(step) {
    return step.phoneTarget && isTabLayout() ? rectOf(step.phoneTarget) : null;
  }

  function textFor(step) {
    if (step.keyboardText && !isTouchPrimary()) return step.keyboardText;
    return step.phoneText && phoneRectOf(step) !== null ? step.phoneText : step.text;
  }

  function isLive(step) {
    if (phoneRectOf(step) !== null) return Boolean(step.phoneLive);
    return Boolean(step.live);
  }

  function hasVisibleTarget(step) {
    if (step.shownWhen) return document.querySelector(step.shownWhen) !== null;
    return targetRect(step) !== null;
  }

  function fillWords(text) {
    const verb = isTouchPrimary() ? 'tap' : 'click';
    const capitalVerb = verb.charAt(0).toUpperCase() + verb.slice(1);
    return text.replace(/\{Click\}/g, capitalVerb)
      .replace(/\{click\}/g, verb)
      .replace(/\{word\}/g, tourWord);
  }

  function setBox(el, left, top, width, height) {
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.width = Math.max(0, width) + 'px';
    el.style.height = Math.max(0, height) + 'px';
  }

  // The light and the card move by `left` and `top`, glided on the main
  // thread with the light's width and height. On an iPhone a compositor
  // `translate` ran apart from the size change and threw the light off
  // screen mid-glide. Neither is a `transform`, so the card's opening grow
  // does not fight it.
  function moveTo(el, left, top) {
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  // The four blocks frame the light: above, below, left and right of it.
  function lightRect(rect) {
    const left = rect.left - SPOT_PADDING_PX;
    const top = rect.top - SPOT_PADDING_PX;
    const right = rect.right + SPOT_PADDING_PX;
    const bottom = rect.bottom + SPOT_PADDING_PX;
    moveTo(spotEl, left, top);
    spotEl.style.width = right - left + 'px';
    spotEl.style.height = bottom - top + 'px';
    setBox(blockEls[0], 0, 0, innerWidth, top);
    setBox(blockEls[1], 0, bottom, innerWidth, innerHeight - bottom);
    setBox(blockEls[2], 0, top, left, bottom - top);
    setBox(blockEls[3], right, top, innerWidth - right, bottom - top);
  }

  // Below, above, left, then right of the part. Above or below, the card may
  // slide sideways to stay on screen, so a part at the screen's edge, like
  // the phone's bottom bar, still gets it above.
  function cardSpots(rect, card) {
    const gap = SPOT_PADDING_PX + CARD_GAP_PX;
    const slidLeft = clamp(rect.left, EDGE_PX, innerWidth - EDGE_PX - card.width);
    return [
      { left: slidLeft, top: rect.bottom + gap },
      { left: slidLeft, top: rect.top - gap - card.height },
      { left: rect.left - gap - card.width, top: rect.top },
      { left: rect.right + gap, top: rect.top },
    ];
  }

  function fitsOnScreen(spot, card) {
    return spot.left >= EDGE_PX && spot.top >= EDGE_PX &&
      spot.left + card.width <= innerWidth - EDGE_PX &&
      spot.top + card.height <= innerHeight - EDGE_PX;
  }

  function clamp(value, low, high) {
    return Math.max(low, Math.min(value, high));
  }

  // The card is placed around the lit part and anything the step says to
  // keep clear, so it never covers a button the writer may want next.
  function clearanceRect(step, rect) {
    const extra = step.keepClear ? rectOf(step.keepClear) : null;
    return extra ? unionRect([rect, extra]) : rect;
  }

  function placeCard(rect) {
    const card = { width: cardEl.offsetWidth, height: cardEl.offsetHeight };
    const maxLeft = innerWidth - EDGE_PX - card.width;
    const maxTop = innerHeight - EDGE_PX - card.height;
    const fallback = { left: rect.left, top: maxTop };
    const fitting = cardSpots(rect, card).find((each) => fitsOnScreen(each, card));
    const spot = fitting || fallback;
    moveTo(cardEl, clamp(spot.left, EDGE_PX, maxLeft), clamp(spot.top, EDGE_PX, maxTop));
  }

  function placeStep() {
    placeFrame = null;
    if (tourEl.hidden) return;
    const rect = targetRect(steps[stepIndex]);
    if (rect) {
      lightRect(rect);
      placeCard(clearanceRect(steps[stepIndex], rect));
    }
    placeFrame = requestAnimationFrame(placeStep);
  }

  // Lit parts move under the tour as gutters slide open, fonts load and the
  // window resizes, so the light follows them every frame while it is open.
  // A new step is placed at once rather than on the next frame, which a
  // background tab may hold back.
  function followTarget() {
    cancelAnimationFrame(placeFrame);
    placeStep();
  }

  function showStep(index) {
    stepIndex = index;
    const isLast = index === steps.length - 1;
    titleEl.textContent = fillWords(steps[index].title);
    countEl.textContent = 'Step ' + (index + 1) + ' of ' + steps.length;
    // A step before this one may have gone, like the blank page's once the
    // example fills it, and Back would then do nothing.
    backBtn.hidden = !steps.slice(0, index).some(hasVisibleTarget);
    nextBtn.textContent = isLast ? LAST_LABEL : NEXT_LABEL;
    fitStepToLayout();
    markDashes(index);
    replayWordsIn();
    followTarget();
    // The card, not Next, so no focus ring lands on a button nobody tabbed to.
    // A step that asks for typing leaves the caret in the pad instead, where
    // a keyboard can use it at once. On a touch screen that would raise the
    // keyboard over the card, so there the tap on the line does it.
    if (steps[index].caretInPad && !isTouchPrimary()) lyricsEl.focus({ preventScroll: true });
    else cardEl.focus();
  }

  // The wording and what can be clicked depend on the layout, so they are
  // set again when the window crosses into the phone layout or out of it.
  function fitStepToLayout() {
    const step = steps[stepIndex];
    textEl.textContent = fillWords(textFor(step));
    spotEl.classList.toggle(LIVE_CLASS, isLive(step));
  }

  function drawDashes() {
    dashesEl.replaceChildren(...steps.map(() => {
      const dash = document.createElement('span');
      dash.className = DASH_CLASS;
      return dash;
    }));
  }

  function markDashes(index) {
    [...dashesEl.children].forEach((dash, dashIndex) => {
      dash.classList.toggle(DASH_DONE_CLASS, dashIndex <= index);
    });
  }

  // An animation only plays again once its class has been off for a layout.
  function replayWordsIn() {
    cardEl.classList.remove(NEW_STEP_CLASS);
    void cardEl.offsetWidth;
    cardEl.classList.add(NEW_STEP_CLASS);
  }

  function isMotionReduced() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // The card takes focus for the tour. After it, focus goes back where it
  // was, so a word left selected on the pad can be typed over, unless the
  // writer has since put it somewhere of their own.
  function returnFocus() {
    const target = focusBeforeTour;
    focusBeforeTour = null;
    const active = document.activeElement;
    const isFocusLost = !active || active === document.body || tourEl.contains(active);
    if (!isFocusLost || !target || target === document.body || !target.isConnected) return;
    target.focus({ preventScroll: true });
  }

  function hideTour() {
    tourEl.hidden = true;
    tourEl.classList.remove(OPEN_CLASS, CLOSING_CLASS);
    returnFocus();
  }

  // The card's own animations bubble up here too; only the fade ends it.
  function hideAfterFade(event) {
    if (event.target !== tourEl) return;
    tourEl.removeEventListener('animationend', hideAfterFade);
    hideTour();
  }

  // The tour fades out rather than vanishing; with motion reduced there is
  // no fade, and so no animationend to wait for.
  function endTour(trigger) {
    if (tourEl.classList.contains(CLOSING_CLASS)) return;
    markSeen();
    document.removeEventListener('keydown', handleTourKey);
    trackEvent('tour_ended', {
      tour: tourName, trigger, step: stepIndex + 1, steps: steps.length,
    });
    if (isMotionReduced()) {
      hideTour();
      return;
    }
    tourEl.classList.add(CLOSING_CLASS);
    tourEl.addEventListener('animationend', hideAfterFade);
  }

  // A step's target can go away mid-tour, so the steps are counted again each
  // move.
  function refreshSteps() {
    const current = steps[stepIndex];
    steps = TOURS[tourName].filter((step) => step === current || hasVisibleTarget(step));
    stepIndex = steps.indexOf(current);
    drawDashes();
  }

  // A step that let the Rhymes tab be tapped may leave the writer on it, and
  // the steps around it are about the Lyrics tab, so it is switched back
  // before the steps are counted again.
  function returnToLyricsTab() {
    if (!isTabLayout() || document.querySelector(OPEN_RHYMES) === null) return;
    if (typeof window.switchMobileTab !== 'function') return;
    window.switchMobileTab(LYRICS_TAB_NAME);
  }

  function goNext() {
    returnToLyricsTab();
    refreshSteps();
    if (stepIndex === steps.length - 1) {
      endTour('finished');
      return;
    }
    showStep(stepIndex + 1);
  }

  function goBack() {
    returnToLyricsTab();
    refreshSteps();
    if (stepIndex > 0) showStep(stepIndex - 1);
  }

  // Tab goes round the card's buttons only: the page behind is in the dark
  // and takes no clicks, so its buttons should take no keys either.
  function keepFocusInCard(event) {
    const buttons = [...cardEl.querySelectorAll('button')].filter((btn) => !btn.hidden);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const isLeaving = !cardEl.contains(document.activeElement) ||
      document.activeElement === (event.shiftKey ? first : last) ||
      document.activeElement === cardEl;
    if (!isLeaving) return;
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }

  // Arrows inside the lyrics move the caret there, not the tour.
  function handleTourKey(event) {
    if (event.key === 'Escape') endTour('skipped');
    if (event.key === 'Tab') keepFocusInCard(event);
    if (event.target instanceof HTMLTextAreaElement) return;
    if (event.key === 'ArrowRight') goNext();
    else if (event.key === 'ArrowLeft') goBack();
  }

  function openTour() {
    steps = TOURS[tourName].filter(hasVisibleTarget);
    if (steps.length === 0) return;
    // Seen once it opens, not once it ends: signing up mid-tour reloads the
    // page, and the tour started over for the new account.
    markSeen();
    drawDashes();
    tourEl.classList.add(OPENING_CLASS, OPEN_CLASS);
    tourEl.hidden = false;
    document.addEventListener('keydown', handleTourKey);
    trackEvent('tour_started', { tour: tourName, steps: steps.length });
    focusBeforeTour = document.activeElement;
    showStep(0);
    // Laid out once without glides, so the light starts on the first part.
    void tourEl.offsetWidth;
    tourEl.classList.remove(OPENING_CLASS);
  }

  function chooseTour(name, word) {
    tourName = name;
    tourWord = word || '';
  }

  // `name` is a key of TOURS; `word` fills the word tour's cards. Returns
  // whether the tour will run, so the caller can hold back its own
  // first-visit hints.
  function isSplashShowing() {
    const html = document.documentElement;
    if (!html || !html.classList) return false;
    return html.classList.contains(SPLASH_CLASS) && !html.classList.contains(SPLASH_FADING_CLASS);
  }

  // Asked once the modules have run, when the splash's own wait is decided.
  function whenSplashLifted() {
    if (!isSplashShowing()) return Promise.resolve();
    return new Promise(done => {
      document.addEventListener(SPLASH_LIFTED_EVENT, done, { once: true });
    });
  }

  function startCoachTour(name, word) {
    if (isSeen() || !TOURS[name]) return false;
    chooseTour(name, word);
    modulesRun
      .then(whenSplashLifted)
      .then(() => setTimeout(openTourUnlessHeld, START_DELAY_MS));
    return true;
  }

  // A window already open (sign-up from a shared page), or one on its way
  // (window.isTourHeld, set by an invite link), asked first, so the tour
  // waits for a later visit rather than cover it.
  function openTourUnlessHeld() {
    if (window.isTourHeld === true || document.querySelector('.modal-overlay.open')) return;
    if (tourName === 'first' && hasWritten) return;
    openTour();
  }

  // Asked for from the sidebar, so it runs at once, seen before or not.
  function replayCoachTour(name) {
    if (!TOURS[name] || !tourEl.hidden) return;
    chooseTour(name, '');
    openTour();
  }

  nextBtn.addEventListener('click', goNext);
  backBtn.addEventListener('click', goBack);
  skipBtn.addEventListener('click', () => endTour('skipped'));
  window.addEventListener('resize', () => {
    if (!tourEl.hidden) fitStepToLayout();
  });
  // Without this, closing the tab mid-tour sent no tour_ended at all, so
  // half the tours never said which step they were left on.
  window.addEventListener('pagehide', () => {
    if (!tourEl.hidden) endTour(LEFT_TRIGGER);
  });
  document.addEventListener(RHYMES_PICKED_EVENT, () => {
    if (tourEl.hidden || steps[stepIndex].advanceOn !== RHYMES_PICKED_EVENT) return;
    goNext();
  });
  // Only a person's typing counts: loading a page fires input too.
  function isOnFirstLine() {
    return !tourEl.hidden && tourName === 'first' && stepIndex === 0;
  }

  // A person's typing is trusted; loading a page fires input too, untrusted.
  lyricsEl.addEventListener('input', (event) => {
    if (event.isTrusted) hasWritten = true;
    if (!isOnFirstLine()) return;
    if (event.isTrusted) endTour(WROTE_TRIGGER);
    else if (lyricsEl.value !== '') goNext();
  });
  lyricsEl.addEventListener('focus', () => {
    if (isTouchPrimary() && isOnFirstLine()) endTour(TAPPED_LINE_TRIGGER);
  });
  // Pressing the lit "Start your own" does what the last card asks.
  document.addEventListener('click', (event) => {
    if (tourEl.hidden || !(event.target instanceof Element)) return;
    if (event.target.closest('#sample-clear')) endTour('finished');
  });

  window.isCoachTourOpen = () => !tourEl.hidden;
  window.startCoachTour = startCoachTour;
  window.replayCoachTour = replayCoachTour;
})();
