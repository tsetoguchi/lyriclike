// Goes into the screenshot build only, never the shipped app. Each load of
// the page shows one step from screens-mock.js, asks glass-bar-run.py's local
// server for a screenshot, and reloads for the next.
(() => {
  const RUNNER_URL = 'http://127.0.0.1:8724/event';
  const LOAD_MS = 5000;
  const STEP_MS = 2500;
  const ANSWER_WAIT_MS = 60000;
  const { step, steps, index, stepKey } = window.Screens;

  async function post(line) {
    try {
      await fetch(RUNNER_URL, { method: 'POST', body: line, signal: AbortSignal.timeout(ANSWER_WAIT_MS) });
    } catch (error) {
      console.log(`no runner for ${line}: ${error.message}`);
    }
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function byId(id) {
    return document.getElementById(id);
  }

  // The same path a tap takes: the caret lands in the word, the finger lifts.
  async function pickWord(word) {
    const lyrics = byId('lyrics');
    const at = lyrics.value.indexOf(word);
    if (at < 0) throw new Error(`no "${word}" in the song`);
    lyrics.setSelectionRange(at + 1, at + 1);
    lyrics.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await wait(STEP_MS);
    lyrics.blur();
    await wait(STEP_MS);
  }

  async function openRemoveQuestion() {
    const more = Array.from(document.querySelectorAll('#lyrics-list-items button'))
      .find(button => /delete|remove|more|menu/i.test(button.getAttribute('aria-label') || ''));
    more.click();
    await wait(STEP_MS);
    byId('page-menu-remove').click();
  }

  async function openRhymes() {
    await pickWord(step.word);
    byId('rhymes-chip').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await wait(STEP_MS);
  }

  const ACTIONS = {
    highlights: async () => {
      await pickWord(step.word);
      byId('internal-rhyme-toggle').click();
    },
    groups: async () => {
      await openRhymes();
      Array.from(document.querySelectorAll('button')).find(b => b.getClientRects().length && b.textContent.trim().startsWith('Perfect')).click();
    },
    notebook: async () => byId('notebook-btn').click(),
    editor: () => pickWord(step.word),
    word: () => pickWord(step.word),
    rhymes: async () => {
      await pickWord(step.word);
      byId('rhymes-chip').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    },
    marks: async () => byId('internal-rhyme-toggle').click(),
    sidebar: async () => byId('notebook-btn').click(),
    remove: openRemoveQuestion,
  };

  function report() {
    const html = document.documentElement;
    const drawn = Array.from(document.querySelectorAll('[data-native-glass-drawn]')).map(el => el.id || 'action');
    return `${step.name}: html="${html.className}" body="${document.body.className}" title="${byId('title')?.value ?? ''}"`
      + ` theme=${html.dataset.theme || 'dark'} size=${innerWidth}x${innerHeight}@${devicePixelRatio} apple=${drawn.join(',')}`;
  }

  // The phone's own light or dark goes with the app's, as it does by default.
  async function next() {
    await post(`LOOK|${steps[index + 1]?.theme ?? 'dark'}`);
    localStorage.setItem(stepKey, String(index + 1));
    location.reload();
  }

  async function run() {
    if (!step && index < 0) {
      await window.Capacitor.Plugins.Preferences.set({ key: 'session_token', value: 'sample' });
      await next();
      return;
    }
    if (!step) {
      await post('DONE');
      return;
    }
    await wait(LOAD_MS);
    await ACTIONS[step.screen]();
    await wait(STEP_MS);
    // A finger leaves no keyboard ring; a script does.
    document.activeElement?.blur();
    await wait(STEP_MS);
    await post(`LOG|${report()}`);
    await post(`SHOT|${step.name}`);
    await next();
  }

  window.addEventListener('error', event => { post(`LOG|page error: ${event.message}`); });
  run().catch(async error => {
    await post(`LOG|FAIL ${step ? step.name : 'start'}: ${error && error.message}`);
    if (index < steps.length) await next();
  });
})();
