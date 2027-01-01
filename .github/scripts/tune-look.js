// A picture of an idea, for the screenshot build only. Nothing here records.
(() => {
  const state = window.Screens.step ? window.Screens.step.tune : (new URLSearchParams(location.search).get('tune') || 'ready');
  const icon = inner => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  const MIC = icon('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v4"/>');
  const STOP = icon('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>');
  const PLAY = icon('<path d="M7 4v16l13-8z" fill="currentColor"/>');
  const LOOKS = {
    ready: `<button>${MIC}Record a tune</button>`,
    recording: `<button class="is-on">${STOP}Stop</button><span class="time">0:12</span>`,
    saved: `<button class="is-on">${PLAY}Play tune</button><span class="time">0:42</span><button>Delete</button>`,
    waiting: `<button class="is-on">${PLAY}Play tune</button><span class="time">Not saved yet</span><button class="is-on">Try again</button>`,
  };
  const style = document.createElement('style');
  style.textContent = `
    .tune { cursor: default; } .tune-row { display: flex; align-items: center; gap: var(--space-4); }
    .tune button { display: inline-flex; align-items: center; gap: var(--space-2); padding: 0; border: 0; background: none;
      font: inherit; color: var(--ink-faded); cursor: pointer; }
    .tune .is-on { color: var(--ink); } .tune .time { color: var(--ink-faded); font-variant-numeric: tabular-nums; }
    .tune svg { margin-left: -3px; width: var(--quiet-icon-size); height: var(--quiet-icon-size); fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .tune, .tune button { font-size: var(--text-footnote); }`;
  document.head.append(style);
  const line = document.createElement('div');
  line.className = 'page-sharing tune';
  line.innerHTML = `<div class="tune-row">${LOOKS[state]}</div>`;
  document.querySelector('.page-meta').prepend(line);
})();
