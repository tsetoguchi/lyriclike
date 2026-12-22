// Tapping the big circle on the account page picks a new account photo. The
// picked picture is cut to its middle square and shrunk to a small JPEG here,
// so what goes to the server is about 10KB whatever the camera made.
// The picked photo first shows in the circle with Save photo and Cancel under
// it; nothing changes until Save. Then the server answers with the account,
// and the photo is drawn everywhere the account's circle shows. A save that
// fails leaves the old photo and says so.

const PHOTO_URL = '/api/me/photo';
// About two and a half times the page's circle: sharp on a phone screen, and
// small, since it rides along in every /api/me answer (about 10KB).
const PHOTO_SIZE = 192;
const JPEG_QUALITY = 0.75;
const FAILED_REMOVE_TEXT = "Couldn't remove your photo. Try again.";
const FAILED_TEXT = "Couldn't change your photo. Try again.";

const avatar = document.getElementById('account-page-avatar');
const picker = document.getElementById('account-photo-input');
const errorEl = document.getElementById('account-photo-error');
const confirmRow = document.getElementById('account-photo-confirm');
const saveButton = document.getElementById('account-photo-save');
const cancelButton = document.getElementById('account-photo-cancel');
const removeButton = document.getElementById('account-photo-remove');
// The settings window's own button; a phone taps the circle.
const changeButton = document.getElementById('account-photo-change');

let isSaving = false;
// The shrunk photo waiting for Save, or null.
let pending = null;

// The middle square of a width x height picture.
export function middleSquare(width, height) {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}

// Read as a data: URL, not a blob: one: the site's CSP lets images come from
// data: (the saved photo is one) but not from blob:.
function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('picture could not be read'));
    reader.readAsDataURL(file);
  });
}

async function loadPicture(file) {
  const url = await readAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const picture = new Image();
    picture.onload = () => resolve(picture);
    picture.onerror = () => reject(new Error('picture did not load'));
    picture.src = url;
  });
}

async function shrink(file) {
  const picture = await loadPicture(file);
  const { x, y, side } = middleSquare(picture.naturalWidth, picture.naturalHeight);
  if (!side) throw new Error('empty picture');
  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_SIZE;
  canvas.height = PHOTO_SIZE;
  const pen = canvas.getContext('2d');
  // A see-through PNG gets the page's dark behind it instead of black.
  pen.fillStyle = '#0a0d13';
  pen.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  pen.drawImage(picture, x, y, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}

async function savePhoto(image) {
  // No image: take the picked photo away.
  const res = await fetch(PHOTO_URL, image ? {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image }),
  } : { method: 'DELETE' });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()).user;
}

function showError(text) {
  if (errorEl) errorEl.textContent = text;
}

function setSaving(on) {
  isSaving = on;
  avatar.classList.toggle('is-saving', on);
  if (saveButton) saveButton.disabled = on;
  if (cancelButton) cancelButton.disabled = on;
}

// The picked photo drawn in the circle, not saved yet.
function showPreview(image) {
  const photo = document.createElement('img');
  photo.className = 'account-photo';
  photo.alt = '';
  photo.src = image;
  avatar.replaceChildren(photo);
  avatar.classList.add('has-photo');
  if (removeButton) removeButton.hidden = true;
  confirmRow.hidden = false;
}

// Save and Cancel are about to hide. If one of them has focus, it goes to
// what picks a photo, so a keyboard or VoiceOver reader is not left on
// nothing. The window's Change photo shows only once they are gone, and its
// Save, turned off while saving, has already dropped focus to the body.
function hideConfirm() {
  const focused = document.activeElement;
  window.drawAccountPageWho();
  const isWindow = Boolean(changeButton) && changeButton.checkVisibility();
  if (confirmRow.contains(focused) || (isWindow && focused === document.body)) {
    (isWindow ? changeButton : avatar).focus();
  }
}

// Back to the saved photo. drawAccountPageWho also hides Save and Cancel.
function dropPreview() {
  pending = null;
  showError('');
  hideConfirm();
}

async function usePickedFile() {
  const file = picker.files && picker.files[0];
  // The same file picked twice still fires a change next time.
  picker.value = '';
  if (!file || !window.currentUser || isSaving) return;
  showError('');
  try {
    pending = await shrink(file);
    showPreview(pending);
  } catch {
    pending = null;
    window.AppHaptics.error();
    showError(FAILED_TEXT);
  }
}

async function savePending() {
  const user = window.currentUser;
  if (!pending || !user || isSaving) return;
  setSaving(true);
  showError('');
  try {
    const saved = await savePhoto(pending);
    if (window.currentUser !== user) return;
    pending = null;
    user.avatar_url = saved.avatar_url;
    // Redraws the header and sidebar circle, then the page's copy of it.
    window.drawAccountInitial(user);
    hideConfirm();
    window.AppHaptics.success();
  } catch {
    // Save and Cancel stay, so another tap can try again.
    window.AppHaptics.error();
    showError(FAILED_TEXT);
  } finally {
    setSaving(false);
  }
}

async function removePhoto() {
  const user = window.currentUser;
  if (!user || isSaving) return;
  setSaving(true);
  showError('');
  try {
    const saved = await savePhoto(null);
    if (window.currentUser !== user) return;
    user.avatar_url = saved.avatar_url;
    window.drawAccountInitial(user);
    window.drawAccountPageWho();
    window.AppHaptics.success();
  } catch {
    window.AppHaptics.error();
    showError(FAILED_REMOVE_TEXT);
  } finally {
    setSaving(false);
  }
}

if (avatar && picker && confirmRow) {
  if (removeButton) removeButton.addEventListener('click', removePhoto);
  saveButton.addEventListener('click', savePending);
  cancelButton.addEventListener('click', () => {
    if (!isSaving) dropPreview();
  });
  for (const button of [avatar, changeButton]) {
    if (!button) continue;
    button.addEventListener('click', () => {
      if (!isSaving) picker.click();
    });
  }
  picker.addEventListener('change', usePickedFile);
  document.addEventListener('auth-checked', () => showError(''));
}
