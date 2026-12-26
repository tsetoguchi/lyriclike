// Goes into the screenshot build only, first in the page's head. Answers the
// app's requests with a sample account and sample songs, so the app opens the
// way it does for a signed-in writer. Nothing reaches the real site.
(() => {
  const STEP_KEY = 'screens_step';
  const NEWEST = 1798100000000;
  const HOUR_MS = 3600000;
  const HTTP_OK = 200;
  const HTTP_NOT_FOUND = 404;
  const THEMES = ['dark', 'light'];

  const SONGS = {
    home: { title: 'Nobody Home', body: '[Verse 1]\nI left the porch light on for you\nThe way I did the year before\nThe tea is cold, the sky is blue\nAnd still I listen for the door\n\n[Chorus]\nSo come back slow, come back late\nI kept the gate, I kept the gate\n\n[Verse 2]\nThe radio still finds your song on every road from here to home\nIt plays it right and plays it wrong\nI wash two cups, I set one down\nThe quiet is the loudest sound' },
    land: { title: 'Call Me When You Land', body: "Call me when you land tonight\nI'll be sitting by the phone\nTell me that the sky was bright\nTell me that you're not alone\n\nTell me what they gave you there\nPeanuts and an empty chair" },
    tuesday: { title: 'Tuesday Again', body: "Tuesday, and the rain came back\nThe bus is late, the street is black\nI owe my sister forty bucks\nThe radio is out of luck\n\nTuesday, and it's Tuesday still\nThe same old song on the same old hill" },
    car: { title: "Mom's Car", body: "We took your mother's car out to the lake\nWindows down and singing by mistake\nYou drove slow in case there was a deer\nI said the best part's getting out of here\n\nThe map was old, the road was not\nWe swore we knew a better spot" },
    floor: { title: 'Third Floor', body: 'Three flights up and out of breath\nI heard you laughing through the wall\nThe super says he fixed the lock\nThe super never came at all\n\nI keep a chair beside the door\nI keep the good cups off the floor' },
  };

  const STEPS = THEMES.flatMap(theme => ['with-line', 'without-line'].map(look => (
    { name: `${look}-${theme}`, screen: 'editor', theme, song: 'home', word: '', line: look === 'with-line' })));

  const index = Number(localStorage.getItem(STEP_KEY) ?? -1);
  const step = STEPS[index] ?? null;
  window.Screens = { step, steps: STEPS, index, stepKey: STEP_KEY };

  // The app reopens where the writer left off, so each step starts clean.
  localStorage.clear();
  sessionStorage.clear();
  if (index >= 0) localStorage.setItem(STEP_KEY, String(index));
  Object.assign(localStorage, {
    tour_seen: '1', sample_seen: '1', signed_in_hint: '1', theme: step ? step.theme : 'dark',
  });

  if (step && !step.line) {
    const noLine = document.createElement('style');
    noLine.textContent = '.syllable-gutter.visible, .preview-count { border-right-width: 0 !important; }';
    document.head.append(noLine);
  }

  function songRow(key, place) {
    const time = NEWEST - place * HOUR_MS;
    return { id: `song-${key}`, title: SONGS[key].title, updated_at: time, created_at: time, is_empty: 0, share_count: 0 };
  }

  // The step's song is the newest, so the app opens on it.
  function songList() {
    const first = step ? step.song : 'home';
    return [first, ...Object.keys(SONGS).filter(key => key !== first)].slice(0, 4).map(songRow);
  }

  function account() {
    return {
      id: 'sample', email: 'ann@example.com', name: 'Ann Lee', avatar_url: null, has_password: false,
      providers: [], can_share: true, page_count: 4, page_limit: 5, people_limit: 1, limits_enforced: false,
      invite_pages_per_friend: 2, extension_script_url: null, reminders_on: true, welcome_due: false,
      question_due: null, deletion_cancelled_at: null,
    };
  }

  function answerFor(path) {
    if (path === '/api/me') return account();
    if (path === '/api/lyrics') return songList();
    const song = path.match(/^\/api\/lyrics\/song-(\w+)$/);
    if (!song) return null;
    return { ...songRow(song[1], 0), body: SONGS[song[1]].body, revision: 1, owner_name: 'Ann Lee', role: 'owner', live: false };
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href);
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
    const answer = answerFor(url.pathname);
    return new Response(JSON.stringify(answer ?? {}), {
      status: answer ? HTTP_OK : HTTP_NOT_FOUND, headers: { 'Content-Type': 'application/json' },
    });
  };
})();
