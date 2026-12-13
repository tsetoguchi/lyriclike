// The account menu's "Song reminders" switch: whether this account gets the
// "your song is waiting" email when a song sits unfinished for a few days.
// The server answers with the account, so the switch shows what was saved.
// A save that fails slides the switch back with the error buzz, and a line
// under it says so until a try saves.

const REMINDERS_URL = '/api/me/reminders';
const FAILED_TEXT = "Couldn't save. Try again.";

const button = document.getElementById('reminders-toggle-btn');
const errorEl = document.getElementById('reminders-error');

let isSaving = false;

function showState(isOn) {
  button.setAttribute('aria-checked', String(isOn));
}

// Older servers don't send reminders_on, so the switch stays hidden there.
function showForUser() {
  const user = window.currentUser;
  const hasSetting = Boolean(user) && typeof user.reminders_on === 'boolean';
  button.hidden = !hasSetting;
  if (hasSetting) showState(user.reminders_on);
  else showError('');
}

// haptics.js may be missing, or older than this file; then nothing plays.
function feel(moment) {
  const haptics = window.AppHaptics;
  if (haptics && typeof haptics[moment] === 'function') haptics[moment]();
}

function showError(text) {
  if (errorEl) errorEl.textContent = text;
}

async function saveSetting(isOn) {
  const res = await fetch(REMINDERS_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on: isOn }),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()).user;
}

async function toggle() {
  const user = window.currentUser;
  if (isSaving || !user) return;
  isSaving = true;
  const wasOn = user.reminders_on;
  showState(!wasOn);
  showError('');
  // The light tap the system's own switches play (haptics.js).
  feel('tap');
  try {
    const saved = await saveSetting(!wasOn);
    if (window.currentUser === user) user.reminders_on = saved.reminders_on;
    showState(saved.reminders_on);
  } catch {
    // The save didn't go through, so the switch slides back, and says so.
    showState(wasOn);
    feel('error');
    showError(FAILED_TEXT);
  } finally {
    isSaving = false;
  }
}

if (button) {
  // Readied as the finger touches, the tap plays the moment the click lands.
  button.addEventListener('pointerdown', () => feel('prepareTap'));
  button.addEventListener('click', toggle);
  document.addEventListener('auth-checked', showForUser);
  // sharing.js sends it after the email's turn-off link worked for this account.
  document.addEventListener('reminders-changed', showForUser);
  showForUser();
}
