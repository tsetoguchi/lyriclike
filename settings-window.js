// Off phones the account menu is a settings window: its sections listed on
// the left, the picked one beside it. A phone keeps its one full page
// (styles.css), so both layouts share one copy of every row. The rows live
// in the phone page's markup; here they move into the window's sections, and
// each goes back to its exact place if the page turns into a phone's.
const ROWS_ATTRIBUTE = 'data-settings-rows';
const FOCUSABLE = 'button:not(:disabled), a[href], [tabindex="0"]';
const NEXT_TAB_STEP = { ArrowDown: 1, ArrowUp: -1 };

const accountMenu = document.getElementById('account-menu');
const settingsWindow = document.getElementById('settings-window');
const accountButton = document.getElementById('account-settings-btn');
const avatar = document.getElementById('account-page-avatar');
const tabs = [...settingsWindow.querySelectorAll('[role="tab"]')];
// Each moved row's place on the phone page, marked by a comment.
const places = new Map();

function moveRowsIn() {
  if (places.size) return;
  for (const group of settingsWindow.querySelectorAll(`[${ROWS_ATTRIBUTE}]`)) {
    for (const id of group.getAttribute(ROWS_ATTRIBUTE).split(' ')) {
      const row = document.getElementById(id);
      const place = document.createComment(id);
      row.replaceWith(place);
      places.set(row, place);
      group.append(row);
    }
  }
}

function moveRowsBack() {
  for (const [row, place] of places) place.replaceWith(row);
  places.clear();
}

// The window has a Change photo button, so its circle is only a picture.
function setAvatarIsPicture(isPicture) {
  avatar.tabIndex = isPicture ? -1 : 0;
  if (isPicture) avatar.setAttribute('aria-hidden', 'true');
  else {
    avatar.removeAttribute('tabindex');
    avatar.removeAttribute('aria-hidden');
  }
}

function fitLayout() {
  const isPhone = isMobileView();
  if (isPhone) moveRowsBack();
  else moveRowsIn();
  setAvatarIsPicture(!isPhone);
}

// The window opens again on the section used last.
function showSection(picked) {
  for (const tab of tabs) {
    const isPicked = tab === picked;
    tab.setAttribute('aria-selected', String(isPicked));
    tab.tabIndex = isPicked ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !isPicked;
  }
}

function tabForKey(key, from) {
  if (key === 'Home') return tabs[0];
  if (key === 'End') return tabs[tabs.length - 1];
  const step = NEXT_TAB_STEP[key];
  return step ? tabs[(tabs.indexOf(from) + step + tabs.length) % tabs.length] : null;
}

function moveByKey(event) {
  const next = tabForKey(event.key, event.currentTarget);
  if (!next) return;
  event.preventDefault();
  showSection(next);
  next.focus();
}

// The page behind can't be reached while the window is up, so Tab goes round.
function keepFocusInside(event) {
  if (event.key !== 'Tab') return;
  const stops = [...settingsWindow.querySelectorAll(FOCUSABLE)]
    .filter(el => el.tabIndex >= 0 && el.checkVisibility({ visibilityProperty: true }));
  const isBack = event.shiftKey;
  const edge = isBack ? stops[0] : stops[stops.length - 1];
  const isOnWindow = document.activeElement === settingsWindow;
  if (document.activeElement !== edge && !(isBack && isOnWindow)) return;
  event.preventDefault();
  (isBack ? stops[stops.length - 1] : stops[0]).focus();
}

function closeWindow() {
  window.closeAccountMenu();
  accountButton.focus({ preventScroll: true });
}

function focusOnOpen() {
  if (!accountMenu.hidden && !isMobileView()) settingsWindow.focus({ preventScroll: true });
}

for (const tab of tabs) {
  tab.addEventListener('click', () => showSection(tab));
  tab.addEventListener('keydown', moveByKey);
}
settingsWindow.addEventListener('keydown', keepFocusInside);
document.getElementById('settings-close').addEventListener('click', closeWindow);
// The dimmed page around the window is the menu itself.
accountMenu.addEventListener('click', event => {
  if (event.target === accountMenu && !isMobileView()) closeWindow();
});
new MutationObserver(focusOnOpen)
  .observe(accountMenu, { attributes: true, attributeFilter: ['hidden'] });
MOBILE_VIEW_QUERY.addEventListener('change', fitLayout);
fitLayout();
