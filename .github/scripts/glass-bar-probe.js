// Goes into the app only in the glass bar screenshot build, never the shipped
// app. Walks the page through the states the native glass bar and Apple's
// glass buttons must follow (shown, a switch on, light, the sidebar, a popup,
// the signed-in buttons, scrolled, the rhymes screen with its X and sort)
// and asks
// glass-bar-run.py's local server for a screenshot of each. The server
// answers once it has the screenshot, so the two stay in step.
(() => {
  const RUNNER_URL = 'http://127.0.0.1:8724/event';
  const SETTLE_MS = 4000;
  const STEP_MS = 1500;
  const REVEAL_MS = 2500;
  const ANSWER_WAIT_MS = 60000;
  const LINES = ['Write it down before it goes', 'Every line a little light', 'Hold the words up to the glass'];
  const MORE_LINES = 40;
  // A short scroll, the way a writer moves down the page: the bar ducks.
  // At the very end it comes back, with no writing left under it.
  const SCROLL_PX = 300;

  // Without a runner, as in a desktop browser, the line still goes to the console.
  async function post(line) {
    console.log(`GLASSBAR|${line}`);
    try {
      await fetch(RUNNER_URL, { method: 'POST', body: line, signal: AbortSignal.timeout(ANSWER_WAIT_MS) });
    } catch {
      // No runner listening.
    }
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function state() {
    const html = document.documentElement;
    const nav = byId('bottom-nav');
    return [
      `html="${html.className}"`,
      `nav="${nav ? nav.className : 'missing'}"`,
      `body="${document.body.className}"`,
      `theme=${html.getAttribute('data-theme') || 'dark'}`,
      `native=${html.getAttribute('data-native-theme') || 'dark'}`,
      `height=${html.style.getPropertyValue('--glass-bar-height') || '-'}`,
      `buttons=${buttons()}`,
    ].join(' ');
  }

  // Each button Apple stands in for, with the page's box and whether Apple
  // has drawn it.
  function buttons() {
    return Array.from(document.querySelectorAll('[data-native-glass]'))
      .filter((button) => button.getClientRects().length > 0)
      .map((button) => {
        const box = button.getBoundingClientRect();
        const drawn = button.hasAttribute('data-native-glass-drawn') ? 'drawn' : 'page';
        return `${button.id || 'action'}:${drawn}@${Math.round(box.left)},${Math.round(box.top)},${Math.round(box.width)}x${Math.round(box.height)}`;
      }).join(';') || '-';
  }

  // The buttons a signed-in writer has, without signing in: Share with its
  // icon, a History button as the extension adds it, and Invite.
  function showSignedInButtons() {
    document.body.classList.add('signed-in');
    byId('sign-in-btn-phone').hidden = true;
    byId('invite-btn-panel').hidden = false;
    const share = byId('share-btn-phone');
    share.hidden = false;
    share.innerHTML = byId('page-menu-share').querySelector('svg').outerHTML
      .replace('<svg', '<svg class="share-btn-icon"') + '<span>Share</span>';
    const actions = byId('page-actions-phone');
    actions.hidden = false;
    actions.innerHTML = '<button type="button" class="toggle-btn tip-btn tip-pill page-action-btn" '
      + 'data-native-glass aria-label="History"><svg class="tip-btn-icon" viewBox="0 0 24 24">'
      + '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>'
      + '<span class="tip-btn-label">History</span></button>';
  }

  // Shows the page's own copies, outlined in red, under Apple's: where the
  // two don't line up, the red shows.
  function showPageCopies(on) {
    let style = byId('probe-copies');
    if (!style) {
      style = document.createElement('style');
      style.id = 'probe-copies';
      document.head.appendChild(style);
    }
    style.textContent = on
      ? 'html.glass-buttons-native body [data-native-glass-drawn] { filter: none !important; outline: 2px solid red !important; }'
      : '';
  }

  async function shot(name) {
    await wait(STEP_MS);
    await post(`LOG|${name}: ${state()}`);
    await post(`SHOT|${name}`);
  }

  // Untrusted input, so the quiet first visit shows the bar at once.
  function write(text) {
    const lyrics = byId('lyrics');
    lyrics.value = text;
    lyrics.dispatchEvent(new Event('input', { bubbles: true }));
    lyrics.blur();
  }

  function closeSidebar() {
    const scrim = byId('sidebar-scrim');
    if (scrim) scrim.click();
    if (document.body.classList.contains('sidebar-open')) byId('notebook-btn').click();
  }

  // Every show and hide the page asks of Apple's bar, in order, so the log
  // says whether the page wanted the bar, not only what the picture shows.
  const barCalls = [];
  function watchBarCalls() {
    const bar = window.NativeShell && window.NativeShell.glassBar;
    if (!bar) return;
    for (const name of ['show', 'hide']) {
      const call = bar[name].bind(bar);
      bar[name] = (...args) => {
        barCalls.push(`${name}@${window.innerWidth}x${window.innerHeight}`);
        return call(...args);
      };
    }
  }

  function barState() {
    const app = byId('app-content');
    return `size=${window.innerWidth}x${window.innerHeight} app=${app ? Math.round(app.getBoundingClientRect().height) : '-'}`
      + ` calls=${barCalls.join(',') || '-'}`;
  }

  // The app turns itself (probe-rotate.swift, this build only): the
  // runner's simulator has no window to turn.
  async function turn(direction) {
    const handler = window.webkit && window.webkit.messageHandlers
      && window.webkit.messageHandlers.probeRotate;
    if (!handler) await post('LOG|TURN FAILED: no probeRotate handler');
    else handler.postMessage(direction === 'left' ? 'landscape' : 'portrait');
    await wait(REVEAL_MS);
    await post(`LOG|turned ${direction}: ${barState()}`);
  }

  // The apps are upright only for now (Info.plist), so they can't turn.
  const SIDEWAYS_IS_ON = false;

  // A phone on its side keeps the phone layout with Apple's bar, and the
  // rhymes open beside the lyrics. Then upright and sideways again: a turn
  // used to leave the bar hidden.
  async function sideways() {
    await turn('left');
    await shot('sideways');
    byId('rhymes-chip').click();
    await wait(REVEAL_MS);
    await shot('sideways-rhymes');
    byId('rhymes-close-btn').click();
    await wait(STEP_MS);
    await turn('right');
    await shot('upright-again');
    await turn('left');
    await shot('sideways-again');
    // Sideways the sidebar fills the screen in two columns, and the tour
    // started from it puts it away first.
    byId('notebook-btn').click();
    await wait(REVEAL_MS);
    await shot('sideways-sidebar');
    byId('tutorial-btn').click();
    await wait(REVEAL_MS);
    await post(`LOG|tour from sidebar: sidebar open=${document.body.classList.contains('sidebar-open')}`);
    await shot('sideways-tour');
    byId('coach-skip').click();
    await wait(STEP_MS);
    await post(`LOG|sideways done: ${barState()}`);
  }

  async function run() {
    watchBarCalls();
    await wait(SETTLE_MS);
    await post(`LOG|start: glassBar=${Boolean(window.NativeShell && window.NativeShell.glassBar)} ${state()}`);
    if (document.documentElement.classList.contains('is-hub')) {
      byId('hub-create-btn').click();
      await wait(STEP_MS);
    }
    write(LINES.join('\n'));
    await wait(REVEAL_MS);
    await shot('native-dark');

    byId('syllable-toggle').click();
    await shot('native-switch-on');

    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-native-theme', 'light');
    await shot('native-light');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.setAttribute('data-native-theme', 'dark');
    await wait(STEP_MS);

    byId('notebook-btn').click();
    await shot('sidebar-open');
    closeSidebar();
    await wait(STEP_MS);

    byId('account-shortcuts-btn').click();
    await shot('popup-open');
    byId('shortcuts-close').click();
    await wait(STEP_MS);

    showSignedInButtons();
    await shot('buttons-signed-in');
    showPageCopies(true);
    await shot('buttons-check');
    showPageCopies(false);

    const more = Array.from({ length: MORE_LINES }, (_, i) => `More words on line ${i + 1}`);
    write([...LINES, ...more].join('\n'));
    const area = document.querySelector('.lyrics-area');
    area.scrollTop = SCROLL_PX;
    await shot('scrolled');
    area.scrollTop = 0;
    await wait(STEP_MS);

    // The rhymes screen: Apple draws its X and the sort pill.
    byId('rhymes-chip').click();
    await wait(STEP_MS);
    byId('rhyme-lookup').value = 'love';
    byId('rhyme-lookup-form').requestSubmit();
    await wait(REVEAL_MS);
    await post(`LOG|sort: ${byId('rhyme-sort-btn').getAttribute('aria-label')} checked=${
      byId('rhyme-sort-menu').querySelector('[aria-checked="true"]').dataset.order}`);
    await shot('rhymes-screen');
    showPageCopies(true);
    await shot('rhymes-check');
    showPageCopies(false);
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-native-theme', 'light');
    await shot('rhymes-light');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.setAttribute('data-native-theme', 'dark');
    byId('rhymes-close-btn').click();
    await wait(STEP_MS);

    // The tour: Apple draws only the card's buttons, the rest show as the page's own.
    window.replayCoachTour('word');
    await wait(REVEAL_MS);
    await shot('tour-open');
    showPageCopies(true);
    await shot('tour-check');
    showPageCopies(false);
    byId('coach-skip').click();
    await wait(STEP_MS);

    // Signed in, the sidebar's account pill is Apple's, and it opens the
    // account page, where only the X is Apple's.
    // The notebook would ask the server for pages, hear "not signed in" and
    // sign the probe out again, so it stays shut.
    window.openNotebook = null;
    // The server really has no session here, so a check that answers
    // "signed out" (the extension's own) would sign the probe out again.
    window.showSignIn = () => {};
    window.showUser({ id: 'probe', email: 'rita.owens@example.com', name: 'Rita Owens' });
    await wait(STEP_MS);
    await post(`LOG|signed in: ${document.body.classList.contains('signed-in')}`);
    byId('notebook-btn').click();
    await wait(REVEAL_MS);
    await post(`LOG|still signed in: ${document.body.classList.contains('signed-in')}`);
    window.showUser({ id: 'probe', email: 'rita.owens@example.com', name: 'Rita Owens' });
    await wait(REVEAL_MS);
    await post(`LOG|signed in again: ${document.body.classList.contains('signed-in')}`);
    await shot('account-pill');
    showPageCopies(true);
    await shot('account-pill-check');
    showPageCopies(false);
    byId('account-settings-btn').click();
    await wait(REVEAL_MS);
    await shot('account-page');
    showPageCopies(true);
    await shot('account-page-check');
    showPageCopies(false);
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-native-theme', 'light');
    await shot('account-page-light');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.setAttribute('data-native-theme', 'dark');
    byId('account-page-close').click();
    await wait(REVEAL_MS);
    await shot('account-closed');
    closeSidebar();
    await wait(STEP_MS);

    write([...LINES, 'Maybe you can show me how to love, maybe'].join('\n'));
    await wait(STEP_MS);
    if (SIDEWAYS_IS_ON) await sideways();
    await post('DONE');
  }

  window.addEventListener('error', event => { post(`LOG|page error: ${event.message}`); });
  window.addEventListener('unhandledrejection', event => {
    post(`LOG|page rejection: ${event.reason && event.reason.message}`);
  });
  run().catch(async error => {
    await post(`LOG|probe failed: ${error && error.message}`);
    await post('DONE');
  });
})();
