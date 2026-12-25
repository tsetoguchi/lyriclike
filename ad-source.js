// Once someone is signed in on the iPhone app, finds out whether their
// download came from one of our App Store ads. The phone makes a token, the
// server hands it to Apple and keeps the answer (functions/api/ad-source.js).
// It asks nothing of the person, and does nothing on the website, on Android
// or in an iOS build without the plugin call.
(function findAdSource(root) {
  'use strict';

  const SETTLED_KEY = 'ad_source_settled';
  const ATTEMPTS = 3;
  // Apple's record can lag a few seconds behind the token, so each try waits.
  const WAIT_MS = 5000;

  const { document } = root;
  const appStore = root.NativeShell && root.NativeShell.appStore;
  if (!appStore || !appStore.adToken) return;

  let isAsking = false;

  // Storage that can't be read counts as not settled; the server keeps only
  // the first answer, so asking twice changes nothing.
  function isSettled() {
    try {
      return root.localStorage.getItem(SETTLED_KEY) !== null;
    } catch {
      return false;
    }
  }

  function markSettled() {
    try {
      root.localStorage.setItem(SETTLED_KEY, '1');
    } catch {}
  }

  const wait = () => new Promise(resolve => { root.setTimeout(resolve, WAIT_MS); });

  async function send(token) {
    const response = await root.fetch('/api/ad-source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    return response.ok;
  }

  // Out of tries, the next launch starts over with a new token.
  async function ask() {
    const { token } = await appStore.adToken();
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      await wait();
      if (await send(token)) {
        markSettled();
        return;
      }
    }
  }

  async function askIfDue() {
    if (isAsking || !root.currentUser || isSettled()) return;
    isAsking = true;
    try {
      await ask();
    } catch (error) {
      console.warn('Where the download came from could not be checked:', error);
    }
  }

  document.addEventListener('auth-checked', askIfDue);
  askIfDue();
})(typeof window !== 'undefined' ? window : globalThis);
