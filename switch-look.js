// How a switch that is on looks: the bar's three switches (syllables, rhyme
// scheme, internal rhymes) and any extension switch marked "on", such as
// Changes. It runs in the head, before the page is drawn.
(function defineSwitchLook(root) {
  'use strict';

  // Off for now: an on switch is a soft gray fill with the icon in ink, as
  // Apple keeps its bars one color. Set to true to bring back the amber fill.
  const AMBER_ON = false;

  // On <html> while the amber look is in use; tokens.css and the iOS bar
  // (glass-bar.js, glass-buttons.js) read it.
  const AMBER_CLASS = 'amber-switches';

  function isAmber(doc) {
    return Boolean(doc && doc.documentElement && doc.documentElement.classList.contains(AMBER_CLASS));
  }

  if (AMBER_ON && root.document && root.document.documentElement) {
    root.document.documentElement.classList.add(AMBER_CLASS);
  }

  const api = { AMBER_ON, AMBER_CLASS, isAmber };
  root.SwitchLook = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
