// In the iOS app on iOS 26 and later, Apple draws the editor's floating
// buttons in real Liquid Glass (NativeShell.glassButtons, the GlassBar
// plugin): Share, the page's own buttons and Log in over the words, Invite in
// the corner, and the rhymes chip. Each marked button (data-native-glass)
// stays in the page, laid out but invisible, and Apple's copy takes its spot,
// its words, its icon and its fades. A tap on Apple's copy clicks the page's
// own button, so today's code runs; a held press sends one event that the
// page turns into its peek (rhymes-close.js). A button whose mark names a
// menu (data-native-glass-menu, the rhymes sort) opens Apple's own menu of
// that menu's choices, and a pick clicks the page's own choice.
//
// The buttons over the words stay at the top while the words scroll under
// them, as in Notes: a button inside data-native-glass-pin is drawn where the
// pinned box rests. Apple's copies float over the whole page, so each shows
// only while what is at its spot belongs to its own panel
// (data-native-glass-zone): a popup, a sheet or the sidebar over it takes it
// down. A group (data-native-glass-group, the corner pill) is drawn as one
// glass shape with no words or taps of its own, under its buttons, which
// Apple then draws plain, as iOS draws the buttons of a bar. Older iPhones,
// Android and the website keep the page's own buttons.
(function defineGlassButtons(root) {
  'use strict';

  const MARK = 'data-native-glass';
  // The mark's value for amber glass with dark words, as Log in is.
  const PROMINENT = 'prominent';
  // The mark's value for a switch that is on, as Changes is: amber glass
  // while switch-look.js has the amber look, else Apple's gray.
  const ON = 'on';
  const AMBER_CLASS = 'amber-switches';
  const HOLD_MARK = 'data-native-glass-hold';
  // On a button a flick down puts away (the rhymes chip, rhymes-button.js).
  const FLICK_MARK = 'data-native-glass-flick';
  // On a button whose icon shakes as a finger lands (Invite's gift): the
  // page's own shake plays on its invisible copy, so Apple plays it again.
  const SHAKE_MARK = 'data-native-glass-shake';
  // On a button whose new words fade in (the failed save).
  const WORD_FADE_MARK = 'data-native-glass-word-fade';
  // Its value is the id of the page's menu that Apple's menu stands in for.
  const MENU_MARK = 'data-native-glass-menu';
  const MENU_ITEM_ROLES = new Set(['menuitem', 'menuitemradio', 'menuitemcheckbox']);
  const PIN_MARK = 'data-native-glass-pin';
  const GROUP_MARK = 'data-native-glass-group';
  // On a round picture of the account inside a button: Apple draws the
  // circle, with the photo or the letter, where the page's sits.
  const AVATAR_MARK = 'data-native-glass-avatar';
  const ZONE_MARK = 'data-native-glass-zone';
  // On a button while Apple draws it; styles.css makes the page's copy invisible.
  const DRAWN_MARK = 'data-native-glass-drawn';
  // Given to a marked button with no id of its own, so a tap can find it.
  const ID_MARK = 'data-native-glass-id';
  const ID_PREFIX = 'glass-';
  // On <html> while Apple's copies stand in.
  const NATIVE_CLASS = 'glass-buttons-native';
  const HOLD_EVENT = 'native-glass-hold';
  const FLICK_EVENT = 'native-glass-flick';
  const HOLD_END = 'end';
  const LIGHT_THEME = 'light';
  // The tour dims the page, lights the chip and lets it be tapped, so while
  // it is open only the card's own buttons are Apple's: the rest show as the
  // page's own, under the dim, as the glass bar does.
  const TOUR_ID = 'coach-tour';
  // The phone's account page works the same way: only its X is Apple's.
  const ACCOUNT_PAGE_ID = 'account-menu';
  // A page opened over the account page (account-subpage.js) covers the X:
  // while one is open or sliding, Apple draws nothing, and its back arrow is
  // the page's own.
  const SUBPAGE_SELECTOR = '.is-page';
  const SUBPAGE_OPEN_CLASS = 'open';
  // While the sidebar is open and still, the buttons in it are Apple's and
  // the rest fade out under it.
  const SIDEBAR_ID = 'sidebar';
  const SIDEBAR_OPEN_CLASS = 'sidebar-open';
  const MAIN_SELECTOR = '.main';
  // Typing changes the editor's marks on every key: those changes and their
  // transitions are left out, except in the pinned head and the buttons.
  const QUIET_SELECTOR = '.lyrics-area';
  // While these slide whole screens, Apple's copies fade out rather than
  // trail the page.
  const BODY_HIDING = ['is-tab-swiping', 'sidebar-dragging'];
  const VIEW_TRANSITION_SELECTOR = ':active-view-transition';
  // The light/dark fade (theme-switch.js) moves nothing, so Apple's copies
  // stay put through it and change theme as it ends.
  const THEME_FADE_CLASS = 'is-theme-fading';
  const MAIN_HIDING = ['is-side-panel-swiping', 'is-side-panel-settling', 'is-preview-swiping', 'is-preview-settling'];
  const WATCHED_ATTRIBUTES = ['class', 'hidden', 'style', 'open', 'inert', 'data-native-theme', 'aria-label', 'aria-checked', MARK];
  const TRIGGER_EVENTS = [
    'transitionrun', 'transitionstart', 'transitionend', 'transitioncancel',
    'animationstart', 'animationend', 'animationcancel', 'pointerdown', 'pointerup', 'pointercancel',
  ];
  // The cover check looks across the button's middle, a quarter in from
  // each end and at the centre.
  const SPOTS = [0.25, 0.5, 0.75];
  const MIN_ALPHA = 0.01;
  // A button that moved on two looks in a row is moving: its copy fades out
  // until it has held still this many looks.
  const STILL_LOOKS = 2;
  // Anything a watch misses is caught within a second.
  const HEARTBEAT_MS = 1000;
  const FADE_TOKEN = '--duration-fast';
  const HOLD_TOKEN = '--duration-hold';
  const SHAKE_TOKEN = '--duration-wobble';
  const SLOP_TOKEN = '--touch-slop';
  const TRAVEL_TOKEN = '--swipe-throw-travel';
  const DROP_TOKEN = '--dismiss-drop';
  const FALLBACK_FADE_MS = 150;
  const FALLBACK_HOLD_MS = 350;
  const FALLBACK_SHAKE_MS = 1400;
  const FALLBACK_SLOP_PX = 10;
  const FALLBACK_TRAVEL_PX = 40;
  const FALLBACK_DROP_PX = 24;
  // Icons are drawn at the iPhone's three pixels to a point.
  const ICON_SCALE = 3;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ELEMENT_NODE = 1;
  const TEXT_NODE = 3;
  const ICON_SHAPES = 'path, line, polyline, polygon, rect, circle, ellipse';
  const ICON_PAINT = [
    'color', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
    'fill-opacity', 'stroke-opacity', 'opacity',
  ];
  // Transitions that move or size a button. Apple plays these itself.
  const GEOMETRY = new Set([
    'translate', 'transform', 'scale', 'rotate', 'top', 'right', 'bottom', 'left', 'inset',
    'width', 'height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  ]);

  function round(value) {
    return Math.round(value * 100) / 100;
  }

  function hasAny(classes, names) {
    return Boolean(classes) && names.some((name) => classes.contains(name));
  }

  // Splits a computed list at its top-level commas; a timing function has its own.
  function splitList(value) {
    const text = String(value || '');
    const items = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
      if (text[i] === '(') depth += 1;
      else if (text[i] === ')') depth -= 1;
      else if (text[i] === ',' && depth === 0) {
        items.push(text.slice(start, i).trim());
        start = i + 1;
      }
    }
    items.push(text.slice(start).trim());
    return items.filter(Boolean);
  }

  // The timing function the page gave a property's transition, as written,
  // for Apple to read: as in CSS, the last entry naming it, or naming all,
  // wins. None found reads as the default.
  function transitionEasing(style, property) {
    const names = splitList(style.transitionProperty);
    const easings = splitList(style.transitionTimingFunction);
    let index = -1;
    names.forEach((name, i) => {
      if (name === property || name === 'all') index = i;
    });
    if (index < 0 || easings.length === 0) return '';
    return easings[index % easings.length];
  }

  // A motion token through motion.js, which the app always loads; a test
  // page without it reads the fallback.
  function readMs(view, token, fallback) {
    const value = typeof view.readMotionMs === 'function' ? view.readMotionMs(token) : NaN;
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  }

  function readNumber(view, token, fallback) {
    const value = typeof view.readMotionNumber === 'function' ? view.readMotionNumber(token) : NaN;
    return Number.isFinite(value) ? value : fallback;
  }

  // Amber glass: Log in's mark, or an on switch while the amber look is in.
  function isProminent(element, document) {
    const mark = element.getAttribute(MARK);
    if (mark === PROMINENT) return true;
    return mark === ON && document.documentElement.classList.contains(AMBER_CLASS);
  }

  // How clear the button shows: its own opacity times every box around it,
  // read live, so a fade the page plays shows in Apple's copy too.
  function effectiveOpacity(element, view) {
    let alpha = 1;
    for (let node = element; node && node.nodeType === ELEMENT_NODE; node = node.parentElement) {
      const value = Number.parseFloat(view.getComputedStyle(node).opacity);
      if (Number.isFinite(value)) alpha *= value;
    }
    return alpha;
  }

  function isRendered(element, view) {
    return element.getClientRects().length > 0 && view.getComputedStyle(element).visibility === 'visible';
  }

  // A button inside a pinned box (the page's head, which scrolls with the
  // words) is drawn where the box rests. The box's parent stays put as the
  // box scrolls or slides, so the gap between their tops is how far it has
  // gone, up or down. Pulled down at the top, the gap is below zero and
  // takes the copy back to its rest, as Invite in the corner stays. A copy
  // that followed the pull would count as moving and blink out until still.
  function pinShift(element) {
    const pin = element.closest(`[${PIN_MARK}]`);
    if (!pin || !pin.parentElement) return 0;
    return pin.parentElement.getBoundingClientRect().top - pin.getBoundingClientRect().top;
  }

  // Where Apple draws the button, in the screen's points: the page's box,
  // lifted by its pin, less how far the visible part of the page has moved
  // (the keyboard can move it).
  function readFrame(box, shift, view) {
    const viewport = view.visualViewport;
    return {
      x: round(box.left - (viewport ? viewport.offsetLeft : 0)),
      y: round(box.top + shift - (viewport ? viewport.offsetTop : 0)),
      width: round(box.width),
      height: round(box.height),
    };
  }

  // The spot is uncovered when every look across its middle finds the
  // button's own panel: a popup, a sheet, the sidebar or the rhymes screen is
  // what a look finds when one is open over it. The page's copy is invisible
  // but still takes taps, so at rest a look finds the button itself.
  function isUncovered(element, box, shift, document) {
    const zone = element.closest(`[${ZONE_MARK}]`) || element;
    const y = box.top + shift + box.height / 2;
    return SPOTS.every((spot) => {
      const found = document.elementFromPoint(box.left + box.width * spot, y);
      return Boolean(found) && zone.contains(found);
    });
  }

  function textPart(text, style) {
    const words = String(text || '').replace(/\s+/g, ' ').trim();
    if (!words) return null;
    return {
      text: words,
      color: style.color,
      weight: Number.parseInt(style.fontWeight, 10) || 400,
      size: Number.parseFloat(style.fontSize) || 0,
    };
  }

  // Generated words, such as the chip's "Rhymes for", come as a quoted
  // string; none, normal and the empty string the glass rings use add nothing.
  function pseudoWords(style) {
    if (style.display === 'none') return '';
    const match = /^"(.*)"$/.exec(style.content || '');
    return match ? match[1] : '';
  }

  // The button's words, in order and as they show, each run with its own ink,
  // weight and size, and its first icon, before or after the words. Hidden
  // parts (the chip's note once a word is picked, a tooltip a phone hides)
  // are left out. The button's own fade is left to the copy's clearness.
  function readContent(button, view) {
    const parts = [];
    let icon = null;
    let iconTrails = false;
    let avatar = null;
    function add(text, style) {
      const part = textPart(text, style);
      if (part) parts.push(part);
    }
    function addPseudo(element, which) {
      const style = view.getComputedStyle(element, which);
      add(pseudoWords(style), style);
    }
    function walk(element, isButton) {
      const style = view.getComputedStyle(element);
      if (style.display === 'none' || style.visibility !== 'visible') return;
      if (!isButton && Number.parseFloat(style.opacity) < MIN_ALPHA) return;
      if (element.namespaceURI === SVG_NS) {
        if (!icon && element.localName === 'svg') {
          icon = element;
          iconTrails = parts.length > 0;
        }
        return;
      }
      if (!avatar && element.hasAttribute && element.hasAttribute(AVATAR_MARK)) {
        avatar = readAvatar(element, style, view);
        // With no photo and no letter (a hidden Apple address), its logo
        // stands in as the icon.
        if (avatar) return;
      }
      addPseudo(element, '::before');
      for (const node of element.childNodes) {
        if (node.nodeType === TEXT_NODE) add(node.data, style);
        else if (node.nodeType === ELEMENT_NODE) walk(node, false);
      }
      addPseudo(element, '::after');
    }
    walk(button, true);
    return { parts, icon, iconTrails, avatar };
  }

  // The account's circle: its photo's address or its letter, its size and
  // its fill, ring and letter ink.
  function readAvatar(element, style, view) {
    const nodes = [...element.childNodes];
    const photo = nodes.find((node) => node.localName === 'img');
    const url = photo ? photo.currentSrc || photo.src || '' : '';
    const letter = nodes.filter((node) => node.nodeType === TEXT_NODE).map((node) => node.data).join('').trim();
    if (!url && !letter) return null;
    const box = element.getBoundingClientRect();
    const owner = element.closest(`[${MARK}]`);
    return {
      url,
      letter,
      size: round(box.width),
      fill: style.backgroundColor,
      line: style.borderTopColor,
      ink: view.getComputedStyle(owner || element).color,
    };
  }

  // The icon as a picture of itself: a copy of the SVG carrying its own
  // computed ink and stroke, since the page's style sheet doesn't reach a
  // picture, sized for the screen's pixels.
  function iconPicture(svg, view, scale) {
    const box = svg.getBoundingClientRect();
    const copy = svg.cloneNode(true);
    const shapes = svg.querySelectorAll(ICON_SHAPES);
    const copies = copy.querySelectorAll(ICON_SHAPES);
    shapes.forEach((shape, index) => {
      const style = view.getComputedStyle(shape);
      for (const name of ICON_PAINT) {
        const value = style.getPropertyValue(name);
        if (value) copies[index].setAttribute(name, value);
      }
    });
    copy.removeAttribute('class');
    copy.removeAttribute('style');
    copy.setAttribute('width', String(box.width * scale));
    copy.setAttribute('height', String(box.height * scale));
    return {
      markup: new view.XMLSerializer().serializeToString(copy),
      width: round(box.width),
      height: round(box.height),
    };
  }

  function hashText(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16);
  }

  // Draws the picture on a canvas and gives back its PNG, without the data:
  // prefix. An SVG with no outside parts leaves the canvas readable.
  function drawPicture({ markup, width, height }, view, scale) {
    return new Promise((resolve, reject) => {
      const image = new view.Image();
      image.onload = () => {
        try {
          const canvas = view.document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png').split(',')[1]);
        } catch (error) {
          reject(error);
        }
      };
      image.onerror = () => reject(new Error('The icon would not draw'));
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    });
  }

  // Any CSS color as red, green and blue from 0 to 255 and alpha from 0 to 1,
  // by painting one pixel: light mode's inks are oklch, which iOS can't read.
  function makeColorReader(document) {
    const known = new Map();
    let context = null;
    return (css) => {
      if (known.has(css)) return known.get(css);
      if (!context) {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        context = canvas.getContext('2d', { willReadFrequently: true });
      }
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = '#000';
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
      const color = [red, green, blue, round(alpha / 255)];
      known.set(css, color);
      return color;
    };
  }

  // A node's words as written, hidden or not: a closed menu's choices show nothing.
  function plainText(node) {
    if (node.nodeType === TEXT_NODE) return node.data;
    let text = '';
    for (const child of node.childNodes) text += plainText(child);
    return text;
  }

  // The choices of the page's menu a button names, in order, each with its
  // words and whether it is the one chosen. Null for a button with no menu.
  function readMenu(button, document) {
    const menuId = button.getAttribute(MENU_MARK);
    const menu = menuId ? document.getElementById(menuId) : null;
    if (!menu) return null;
    const items = [];
    for (const node of menu.childNodes) {
      if (node.nodeType !== ELEMENT_NODE || !MENU_ITEM_ROLES.has(node.getAttribute('role'))) continue;
      const title = plainText(node).replace(/\s+/g, ' ').trim();
      if (title) items.push({ element: node, title, checked: node.getAttribute('aria-checked') === 'true' });
    }
    return items;
  }

  function sameFrame(a, b) {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
  }

  function createController({ document, window, glassButtons, drawIcon = null, readColor = null }) {
    const html = document.documentElement;
    const draw = drawIcon || ((picture) => drawPicture(picture, window, ICON_SCALE));
    const toColor = readColor || makeColorReader(document);
    // By id: the button, what was last seen of it and what Apple last drew.
    const tracked = new Map();
    // Menu choices Apple was last sent, by id, so a pick finds its page choice.
    let menuChoices = new Map();
    // Drawn icons by key: { data } once drawn, { failed } if it wouldn't.
    const drawings = new Map();
    // Each svg's last picture, so an icon is copied again only when its ink
    // or size changes.
    const pictureCache = new WeakMap();
    const keysSent = new Set();
    let running = false;
    let listening = false;
    let observer = null;
    let frame = 0;
    let heartbeat = 0;
    let lastPayload = '';
    let nextId = 0;
    // Native calls go one at a time, in order.
    let chain = Promise.resolve();

    function isMobile() {
      return typeof window.isMobileView === 'function' && window.isMobileView();
    }

    // The open tour, or null.
    function openTour() {
      const tour = document.getElementById(TOUR_ID);
      return tour && !tour.hidden ? tour : null;
    }

    // The phone's open account page, or null.
    function openAccountPage() {
      const page = document.getElementById(ACCOUNT_PAGE_ID);
      return page && !page.hidden && isMobile() && page.parentElement === document.body ? page : null;
    }

    // The pages over the account page that are open or still sliding out.
    function shownSubpages() {
      return Array.from(document.querySelectorAll(SUBPAGE_SELECTOR)).filter((element) =>
        element.classList.contains(SUBPAGE_OPEN_CLASS) || isSliding(element));
    }

    function sidebarIsOpen() {
      return Boolean(document.body && document.body.classList.contains(SIDEBAR_OPEN_CLASS));
    }

    // Whether the element is sliding in or out: its copies wait for it to stop.
    function isSliding(element) {
      if (!element || typeof element.getAnimations !== 'function') return false;
      return element.getAnimations().some((animation) => animation.playState === 'running');
    }

    function isScreenSliding() {
      const main = document.querySelector(MAIN_SELECTOR);
      return hasAny(document.body && document.body.classList, BODY_HIDING)
        || hasAny(main && main.classList, MAIN_HIDING);
    }

    // A screen pushed with a view transition, as the versions screens are:
    // the page shows a picture of the slide while its buttons already rest
    // at the end, so Apple's copies wait it out. A WebKit that doesn't know
    // the selector has no view transitions.
    function isViewTransitionRunning() {
      if (typeof html.matches !== 'function') return false;
      try {
        return html.matches(VIEW_TRANSITION_SELECTOR);
      } catch {
        return false;
      }
    }

    function isZoomed() {
      const viewport = window.visualViewport;
      return Boolean(viewport) && Math.abs(viewport.scale - 1) > 0.01;
    }

    function idFor(element) {
      if (element.id) return element.id;
      if (!element.getAttribute(ID_MARK)) {
        nextId += 1;
        element.setAttribute(ID_MARK, `${ID_PREFIX}${nextId}`);
      }
      return element.getAttribute(ID_MARK);
    }

    function pictureFor(svg) {
      const box = svg.getBoundingClientRect();
      const style = window.getComputedStyle(svg);
      const look = `${style.color}|${style.stroke}|${box.width}x${box.height}|${svg.childElementCount}`;
      const cached = pictureCache.get(svg);
      if (cached && cached.look === look) return cached.picture;
      const picture = iconPicture(svg, window, ICON_SCALE);
      picture.key = `${hashText(picture.markup)}-${picture.width}x${picture.height}`;
      pictureCache.set(svg, { look, picture });
      return picture;
    }

    // Starts drawing an icon not drawn yet; the next look picks it up.
    function drawingFor(picture) {
      if (!drawings.has(picture.key)) {
        drawings.set(picture.key, {});
        Promise.resolve()
          .then(() => draw(picture))
          .then((data) => drawings.set(picture.key, { data }))
          .catch((error) => {
            drawings.set(picture.key, { failed: true });
            console.warn('Glass buttons: an icon would not draw, so the page keeps its button.', error);
          })
          .then(schedule);
      }
      return drawings.get(picture.key);
    }

    // What the page shows of a button now, or null if it shows nothing. A
    // group's glass has no words or icon of its own: its buttons have them.
    function readButton(element) {
      if (!isRendered(element, window)) return null;
      const box = element.getBoundingClientRect();
      const shift = pinShift(element);
      const style = window.getComputedStyle(element);
      const plate = element.hasAttribute(GROUP_MARK);
      const content = plate ? { parts: [], icon: null, iconTrails: false, avatar: null } : readContent(element, window);
      return {
        frame: readFrame(box, shift, window),
        alpha: round(effectiveOpacity(element, window)),
        uncovered: isUncovered(element, box, shift, document),
        prominent: isProminent(element, document),
        selected: element.getAttribute(MARK) === ON && !isProminent(element, document),
        parts: content.parts.map((part) => ({ ...part, color: toColor(part.color) })),
        picture: content.icon ? pictureFor(content.icon) : null,
        iconTrails: content.iconTrails,
        gap: round(Number.parseFloat(style.columnGap) || 0),
        leading: round((Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.borderLeftWidth) || 0)),
        trailing: round((Number.parseFloat(style.paddingRight) || 0) + (Number.parseFloat(style.borderRightWidth) || 0)),
        holds: element.hasAttribute(HOLD_MARK),
        flicks: element.hasAttribute(FLICK_MARK),
        shakes: element.hasAttribute(SHAKE_MARK),
        fadesWords: element.hasAttribute(WORD_FADE_MARK),
        menu: readMenu(element, document),
        avatar: content.avatar ? {
          ...content.avatar,
          fill: content.avatar.fill ? toColor(content.avatar.fill) : null,
          line: content.avatar.line ? toColor(content.avatar.line) : null,
          ink: content.avatar.ink ? toColor(content.avatar.ink) : null,
        } : null,
        leads: !plate && (style.justifyContent === 'flex-start' || style.justifyContent === 'start'),
        plate,
        plain: !plate && Boolean(element.parentElement && element.parentElement.closest(`[${GROUP_MARK}]`)),
      };
    }

    // A move the page started on the button itself, such as the chip easing
    // up as the bar comes back: the page's invisible copy jumps to where it
    // is going, and Apple plays the same move at the screen's own rate.
    function takeOwnMove(element) {
      if (typeof element.getAnimations !== 'function') return null;
      let longest = null;
      for (const animation of element.getAnimations()) {
        if (!GEOMETRY.has(animation.transitionProperty) || animation.playState === 'finished') continue;
        const timing = animation.effect && animation.effect.getComputedTiming
          ? animation.effect.getComputedTiming() : null;
        const remaining = timing ? Math.max(0, timing.endTime - (timing.localTime || 0)) : 0;
        if (!longest || remaining > longest.remaining) {
          longest = { remaining, easing: transitionEasing(window.getComputedStyle(element), animation.transitionProperty) };
        }
        animation.finish();
      }
      return longest && longest.remaining > 0
        ? { duration: round(longest.remaining / 1000), easing: longest.easing } : null;
    }

    function holdFor(reading) {
      if (!reading.holds) return null;
      return {
        seconds: readMs(window, HOLD_TOKEN, FALLBACK_HOLD_MS) / 1000,
        slop: readNumber(window, SLOP_TOKEN, FALLBACK_SLOP_PX),
      };
    }

    function stateFor(element) {
      const id = idFor(element);
      let state = tracked.get(id);
      if (!state || state.element !== element) {
        state = { id, element, seen: null, changes: 0, stills: 0, moving: false, last: null, visible: false };
        tracked.set(id, state);
      }
      return state;
    }

    // One look at every marked button: what Apple should draw, and whether
    // anything is still changing, so the looks go on next frame.
    // active: whether the button may show. scope: the tour or the account
    // page, when one is open: buttons outside it are left unseen.
    function look(active, scope) {
      const buttons = [];
      const images = {};
      const keys = [];
      let changing = false;
      const seenIds = new Set();
      const choices = new Map();
      // In page order, so a group's glass comes before the buttons on it.
      for (const element of document.querySelectorAll(`[${MARK}], [${GROUP_MARK}]`)) {
        // Left unseen, so its copy goes and the page's own shows.
        if (scope && !scope.contains(element)) continue;
        const state = stateFor(element);
        seenIds.add(state.id);
        const shows = active(element);
        const move = shows && state.last ? takeOwnMove(element) : null;
        const reading = readButton(element);
        if (!reading) {
          // Kept, faded out, while the page still has it: a held chip hides
          // its page copy as the rhymes rise, and taking Apple's copy away
          // would end the hold under the finger.
          if (state.last) buttons.push(hideSpec(state));
          continue;
        }
        const moved = Boolean(state.seen) && !sameFrame(state.seen, reading.frame);
        if (move || !moved) {
          state.changes = 0;
          state.stills += 1;
        } else {
          state.stills = 0;
          state.changes += 1;
        }
        if (state.changes >= 2) state.moving = true;
        if (state.moving && state.stills >= STILL_LOOKS) state.moving = false;
        state.seen = reading.frame;

        let image = null;
        let imageReady = true;
        if (reading.picture) {
          const drawing = drawingFor(reading.picture);
          if (drawing.failed) {
            dropButton(state);
            continue;
          }
          imageReady = Boolean(drawing.data);
          if (imageReady && !keysSent.has(reading.picture.key)) {
            images[reading.picture.key] = { data: drawing.data, scale: ICON_SCALE };
            keys.push(reading.picture.key);
          }
          image = {
            key: reading.picture.key,
            width: reading.picture.width,
            height: reading.picture.height,
            trails: reading.iconTrails,
          };
        }
        if (!imageReady) {
          if (state.last) buttons.push(hideSpec(state));
          continue;
        }
        const visible = shows && !state.moving && reading.uncovered && reading.alpha >= MIN_ALPHA;
        const spec = {
          id: state.id,
          ...reading.frame,
          alpha: visible ? reading.alpha : 0,
          prominent: reading.prominent,
          selected: reading.selected,
          parts: reading.parts,
          image,
          gap: reading.gap,
          leading: reading.leading,
          trailing: reading.trailing,
          hold: holdFor(reading),
        };
        if (reading.flicks) {
          spec.flick = {
            travel: readNumber(window, TRAVEL_TOKEN, FALLBACK_TRAVEL_PX),
            drop: readNumber(window, DROP_TOKEN, FALLBACK_DROP_PX),
          };
        }
        if (reading.shakes) spec.shake = readMs(window, SHAKE_TOKEN, FALLBACK_SHAKE_MS) / 1000;
        if (reading.fadesWords) spec.wordFade = fadeSeconds();
        if (reading.avatar) spec.avatar = reading.avatar;
        if (reading.leads) spec.align = 'leading';
        if (reading.plate) spec.plate = true;
        if (reading.plain) spec.plain = true;
        if (reading.menu) {
          spec.menu = reading.menu.map((item) => {
            const id = idFor(item.element);
            choices.set(id, item.element);
            return { id, title: item.title, checked: item.checked };
          });
        }
        if (move) spec.move = move;
        if (visible !== state.visible) spec.fade = fadeSeconds();
        if (moved || state.moving || (state.last && state.last.alpha !== spec.alpha)) changing = true;
        state.visible = visible;
        state.last = spec;
        buttons.push(spec);
      }
      for (const state of tracked.values()) {
        if (!seenIds.has(state.id)) dropButton(state);
      }
      menuChoices = choices;
      return { buttons, images, keys, changing };
    }

    function fadeSeconds() {
      return readMs(window, FADE_TOKEN, FALLBACK_FADE_MS) / 1000;
    }

    // The last copy drawn, faded out where it stood.
    function hideSpec(state) {
      const { move, fade, ...rest } = state.last;
      const spec = { ...rest, alpha: 0 };
      if (state.visible) spec.fade = fadeSeconds();
      state.visible = false;
      state.last = spec;
      return spec;
    }

    function dropButton(state) {
      tracked.delete(state.id);
      state.element.removeAttribute(DRAWN_MARK);
    }

    function queue(call) {
      chain = chain.then(call).catch(() => giveBack());
      return chain;
    }

    function send({ buttons, images, keys }) {
      const dark = html.getAttribute('data-native-theme') !== LIGHT_THEME;
      // Moves and fades happen once; the rest is the same until it changes.
      const steady = JSON.stringify({ dark, buttons: buttons.map(({ move, fade, ...rest }) => rest) });
      const plays = buttons.some((button) => button.move || button.fade);
      if (steady === lastPayload && !plays && keys.length === 0) return;
      lastPayload = steady;
      const drawn = buttons.map((button) => tracked.get(button.id)).filter(Boolean);
      // Apple keeps only the icons the buttons it was sent use, so an icon
      // left out (the chip's dark one, while light shows) is sent again next time.
      const used = new Set(buttons.map((button) => button.image && button.image.key).filter(Boolean));
      queue(() => glassButtons.set({ dark, buttons, images }).then(() => {
        for (const key of keys) keysSent.add(key);
        for (const key of keysSent) {
          if (!used.has(key)) keysSent.delete(key);
        }
        for (const state of drawn) {
          if (running && tracked.get(state.id) === state) state.element.setAttribute(DRAWN_MARK, '');
        }
      }));
    }

    function refresh() {
      frame = 0;
      if (!running || document.hidden) return;
      const pageShowsOwn = !isMobile();
      if (html.classList.contains(NATIVE_CLASS) === pageShowsOwn) html.classList.toggle(NATIVE_CLASS, !pageShowsOwn);
      const viewSliding = !html.classList.contains(THEME_FADE_CLASS) && isViewTransitionRunning();
      const ready = !pageShowsOwn && !viewSliding && !isScreenSliding() && !isZoomed();
      const tour = openTour();
      const page = tour ? null : openAccountPage();
      const sidebarOpen = sidebarIsOpen();
      // Over the open sidebar only the page or the sidebar's own buttons
      // show, once it stops sliding.
      const holder = page || (sidebarOpen ? document.getElementById(SIDEBAR_ID) : null);
      const holderSliding = isSliding(holder);
      const subpages = page ? shownSubpages() : [];
      const covered = subpages.length > 0;
      const subpageSliding = subpages.some(isSliding);
      const active = (element) => ready && !holderSliding && !covered
        && (!sidebarOpen || (Boolean(holder) && holder.contains(element)));
      const result = look(active, tour || page);
      send(result);
      // Neither a view transition's end nor a slide's changes anything a
      // watch sees, so the looks go on through them.
      if (result.changing || viewSliding || holderSliding || subpageSliding) schedule();
    }

    function schedule() {
      if (running && !frame) frame = window.requestAnimationFrame(refresh);
    }

    function isNoise(node) {
      const element = node && node.nodeType === ELEMENT_NODE ? node : node && node.parentElement;
      if (!element || !element.closest) return false;
      return Boolean(element.closest(QUIET_SELECTOR)) && !element.closest(`[${PIN_MARK}], [${MARK}], [${GROUP_MARK}]`);
    }

    function onMutations(records) {
      if (records.some((record) => !isNoise(record.target))) schedule();
    }

    function onEvent(event) {
      if (!isNoise(event.target)) schedule();
    }

    function watch() {
      observer = new window.MutationObserver(onMutations);
      observer.observe(html, {
        subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: WATCHED_ATTRIBUTES,
      });
      for (const type of TRIGGER_EVENTS) document.addEventListener(type, onEvent, true);
      document.addEventListener('visibilitychange', schedule);
      window.addEventListener('resize', schedule);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', schedule);
        window.visualViewport.addEventListener('scroll', schedule);
      }
      heartbeat = window.setInterval(schedule, HEARTBEAT_MS);
    }

    function unwatch() {
      if (observer) observer.disconnect();
      observer = null;
      for (const type of TRIGGER_EVENTS) document.removeEventListener(type, onEvent, true);
      document.removeEventListener('visibilitychange', schedule);
      window.removeEventListener('resize', schedule);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', schedule);
        window.visualViewport.removeEventListener('scroll', schedule);
      }
      window.clearInterval(heartbeat);
      heartbeat = 0;
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
    }

    function stopRunning() {
      running = false;
      unwatch();
      for (const state of tracked.values()) state.element.removeAttribute(DRAWN_MARK);
      tracked.clear();
      menuChoices = new Map();
      keysSent.clear();
      lastPayload = '';
      html.classList.remove(NATIVE_CLASS);
    }

    // A native call failed: the page's own buttons come back, and Apple's
    // copies are asked once to go.
    function giveBack() {
      if (!running) return;
      stopRunning();
      chain = chain.then(() => glassButtons.clear()).catch(() => {});
    }

    function stateOf(id) {
      const state = tracked.get(id);
      return running && state && state.element.isConnected ? state : null;
    }

    // A tap on a button, or a pick in a button's menu, clicks the page's own.
    function clickButton(id) {
      const state = stateOf(id);
      if (state) {
        state.element.click();
        return;
      }
      const choice = running ? menuChoices.get(id) : null;
      if (choice && choice.isConnected) choice.click();
    }

    // A button by the id Apple knows it by: its own, or the one given it.
    function findById(id) {
      return document.getElementById(id) || document.querySelector(`[${ID_MARK}="${id}"]`);
    }

    // A hold's end still reaches a button Apple stopped drawing mid-hold, as
    // the chip is when the tour opens under the finger: without it the peek
    // would stay up.
    function holdButton(id, phase) {
      const state = stateOf(id);
      const element = state ? state.element
        : phase === HOLD_END && running ? findById(id) : null;
      if (element) element.dispatchEvent(new window.CustomEvent(HOLD_EVENT, { detail: { phase } }));
    }

    function flickButton(id) {
      const state = stateOf(id);
      if (state) state.element.dispatchEvent(new window.CustomEvent(FLICK_EVENT, { detail: null }));
    }

    function start() {
      if (running) return chain;
      running = true;
      if (!listening) {
        listening = true;
        glassButtons.onTap(clickButton);
        glassButtons.onHold(holdButton);
        glassButtons.onFlick(flickButton);
      }
      watch();
      refresh();
      return chain;
    }

    function stop() {
      if (!running) return chain;
      stopRunning();
      return queue(() => glassButtons.clear());
    }

    return { start, stop };
  }

  // Starts where Apple's glass is: iOS 26 or later, in the app.
  async function startWhereAvailable({ glassButtons, controller }) {
    if (await glassButtons.available()) await controller.start();
  }

  const GlassButtons = {
    NATIVE_CLASS, DRAWN_MARK, HOLD_EVENT,
    splitList, transitionEasing, effectiveOpacity, pinShift, readFrame, isUncovered,
    readContent, readMenu, iconPicture, createController, startWhereAvailable,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = GlassButtons;
    return;
  }
  root.GlassButtons = GlassButtons;
  // Only the iOS app's shell has glass buttons; the website and Android give null.
  const shell = root.NativeShell;
  if (shell && shell.glassButtons) {
    startWhereAvailable({
      glassButtons: shell.glassButtons,
      controller: createController({ document: root.document, window: root, glassButtons: shell.glassButtons }),
    }).catch(() => {});
  }
})(this);
