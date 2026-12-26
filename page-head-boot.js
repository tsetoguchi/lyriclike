// Gives the phone page its head's full height as the page is parsed. The
// words start under the head, and page-head.js measures it only at the end
// of the page, so they were drawn at the top first and then dropped. Log in
// dropped them again when the sign-in check answered: its row now counts from
// the start for a visitor. Someone expected to be signed in has the logo over
// all this (splash.js), and no Log in.
(function holdHeadRoomEarly() {
  'use strict';

  const EXPECTS_ACCOUNT_CLASS = 'expects-account';
  const HEIGHT_PROPERTY = '--page-head-height';
  const LOG_IN_ID = 'sign-in-btn-phone';
  // Takes its room unseen until auth.js can answer a tap on it.
  const EARLY_CLASS = 'is-early';

  if (document.documentElement.classList.contains(EXPECTS_ACCOUNT_CLASS)) return;
  const logIn = document.getElementById(LOG_IN_ID);
  logIn.classList.add(EARLY_CLASS);
  logIn.hidden = false;
  if (!isMobileView()) return;
  const height = document.getElementById('page-head').offsetHeight;
  document.querySelector('.lyrics-panel').style.setProperty(HEIGHT_PROPERTY, `${height}px`);
})();
