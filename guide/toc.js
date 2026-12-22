// Marks the topic being read in the guide's "On this page" list. The list
// works without this: every item is a plain link to its topic.
(() => {
  const links = [...document.querySelectorAll('.toc a[href^="#"]')];
  const topics = links.map((link) => document.getElementById(link.hash.slice(1)));
  // A topic counts as being read once it comes this close to the window's top,
  // in pixels. A link lands its topic 16px down.
  const READING_LINE = 160;
  let current = null;

  function isAtEnd() {
    return window.scrollY > 0
      && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  }

  // The last topics can't scroll up to the line, so the end of the page goes to
  // the one the reader picked, if it's in view, or else to the last.
  function endIndex() {
    const picked = topics.findIndex((topic) => `#${topic.id}` === window.location.hash);
    const inView = picked >= 0 && topics[picked].getBoundingClientRect().top >= 0;
    return inView ? picked + 1 : topics.length;
  }

  function markCurrent() {
    const reached = topics.filter((topic) => topic.getBoundingClientRect().top <= READING_LINE).length;
    // Above the first topic, the first is the one coming up.
    const next = links[Math.max(isAtEnd() ? endIndex() : reached, 1) - 1];
    if (next === current) return;
    current?.removeAttribute('aria-current');
    next.setAttribute('aria-current', 'location');
    current = next;
  }

  window.addEventListener('scroll', markCurrent, { passive: true });
  window.addEventListener('resize', markCurrent);
  window.addEventListener('hashchange', markCurrent);
  markCurrent();
})();
