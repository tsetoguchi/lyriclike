// Goes into the app only in the glass bar test build, never the shipped app.
// Walks the page through the states the native glass bar must follow (shown,
// a switch on, light, the sidebar, a popup, scrolled, the test switched off)
// and asks glass-bar-run.py's local server for a screenshot of each. The
// server answers once it has the screenshot, so the two stay in step.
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
    const row = byId('glass-bar-toggle-btn');
    return [
      `html="${html.className}"`,
      `nav="${nav ? nav.className : 'missing'}"`,
      `body="${document.body.className}"`,
      `theme=${html.getAttribute('data-theme') || 'dark'}`,
      `height=${html.style.getPropertyValue('--glass-bar-height') || '-'}`,
      `row=${row ? (row.hidden ? 'hidden' : `shown:${row.getAttribute('aria-checked')}`) : 'missing'}`,
    ].join(' ');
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

  async function run() {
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
    await shot('native-light');
    document.documentElement.removeAttribute('data-theme');
    await wait(STEP_MS);

    byId('notebook-btn').click();
    await shot('sidebar-open');
    closeSidebar();
    await wait(STEP_MS);

    byId('account-shortcuts-btn').click();
    await shot('popup-open');
    byId('shortcuts-close').click();
    await wait(STEP_MS);

    const more = Array.from({ length: MORE_LINES }, (_, i) => `More words on line ${i + 1}`);
    write([...LINES, ...more].join('\n'));
    const area = document.querySelector('.lyrics-area');
    area.scrollTop = SCROLL_PX;
    await shot('scrolled');
    area.scrollTop = 0;
    await wait(STEP_MS);

    // It starts on, so one click turns the test off.
    byId('glass-bar-toggle-btn').click();
    await post(`LOG|glassBarTest=${localStorage.getItem('glassBarTest')}`);
    await shot('css-bar');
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
