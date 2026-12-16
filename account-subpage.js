// On a phone, Change password, Send feedback and Delete account open from the
// account page as pages of their own: each slides in from the right over it,
// with a back arrow, as a settings screen does, and the account page waits
// underneath. Opened any other way, the same boxes are popups.
(function defineAccountSubpage(root) {
  'use strict';

  const PAGE_CLASS = 'is-page';
  const OPEN_CLASS = 'open';

  // Whether a box opened now is a page: on a phone, from the open account page.
  function fromAccountPage() {
    const menu = document.getElementById('account-menu');
    return isMobileView() && Boolean(menu) && !menu.hidden;
  }

  // Gives the box its shape for this opening and returns whether it is a
  // page. The page starts off to the right, so it has to be laid out there
  // before it opens or it would not slide.
  function shape(overlay) {
    const asPage = fromAccountPage();
    overlay.classList.toggle(PAGE_CLASS, asPage);
    // A Back swipe holds the slide in off (page-swipe.js); this opening has it.
    overlay.style.removeProperty('animation');
    void overlay.offsetWidth;
    return asPage;
  }

  function isOpen() {
    return document.querySelector(`.${PAGE_CLASS}.${OPEN_CLASS}`) !== null;
  }

  root.AccountSubpage = { fromAccountPage, shape, isOpen };
})(window);
