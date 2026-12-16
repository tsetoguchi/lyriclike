// The Invite window opens as a sheet from under the screen on a phone, with
// the phone's own share sheet over it (Messages, AirDrop, Copy). Its
// action button takes focus as it opens, and a plain focus() made WebKit scroll
// the dim to show the button, so the sheet jumped up whole and shook instead
// of sliding. tools/screen-change-check.mjs watches the slide itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const source = readFileSync(new URL('../../friend-invite.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function bodyOf(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is in friend-invite.js`);
  const end = source.indexOf('\n  }\n', start);
  return source.slice(start, end);
}

describe('opening the Invite sheet', () => {
  it('focuses its button without scrolling', () => {
    const open = bodyOf('showInviteSheet');
    assert.match(open, /copyButton\.focus\(\{ preventScroll: true \}\)/);
  });

  it('focuses nothing else that could scroll while it slides', () => {
    const open = bodyOf('openInviteDialog') + bodyOf('showInviteSheet');
    const focuses = open.match(/\.focus\([^)]*\)/g) || [];
    for (const call of focuses) assert.match(call, /preventScroll: true/, call);
  });
});

// A fake page just big enough for friend-invite.js to run in.
function fakeElement(id) {
  const listeners = {};
  return {
    id, hidden: false, disabled: false, textContent: '', value: '', offsetParent: null,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); },
      contains(c) { return this.set.has(c); } },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    fire(type) { for (const fn of listeners[type] || []) fn({ currentTarget: this, target: this }); },
    focus() {}, select() {},
  };
}

const URL_ = 'https://lyriclike.com/invite/abcdef0123';

async function loadPage({ isPhone, share }) {
  const ids = ['invite-overlay', 'invite-btn', 'invite-btn-panel', 'invite-copy', 'invite-link',
    'invite-subtext', 'invite-progress', 'invite-close'];
  const elements = Object.fromEntries(ids.map(id => [id, fakeElement(id)]));
  const shared = [];
  const copied = [];
  const events = [];
  let fetches = 0;
  Object.assign(globalThis, {
    document: {
      getElementById: id => elements[id] || null,
      addEventListener() {},
      activeElement: null,
    },
    location: { search: '', pathname: '/', hash: '' },
    history: { state: null, replaceState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => {
      fetches += 1;
      return { ok: true, json: async () => ({ url: URL_, pages_per_friend: 2, friends_joined: 0, max_friends: 5 }) };
    },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent: 'test',
      share: share ? async data => { shared.push(data); } : undefined,
      clipboard: { writeText: async text => { copied.push(text); } },
    },
  });
  globalThis.window = Object.assign(globalThis, {
    currentUser: { page_limit: 3, invite_pages_per_friend: 2 },
    trackEvent: name => events.push(name),
    matchMedia: () => ({ matches: isPhone }),
    readMotionMs: () => 0,
  });
  await import(`../../friend-invite.js?${Math.random()}`);
  const settle = () => new Promise(done => setTimeout(done, 0));
  return { elements, shared, copied, events, settle, fetches: () => fetches };
}

describe('tapping Invite on a phone', () => {
  it("opens the phone's share sheet with the link, over the Invite sheet", async () => {
    const page = await loadPage({ isPhone: true, share: true });
    page.elements['invite-btn'].fire('click');
    await page.settle();
    assert.deepEqual(page.shared, [{ title: 'Join me on LyricLike', url: URL_ }]);
    assert.equal(page.elements['invite-overlay'].hidden, false);
    assert.equal(page.elements['invite-copy'].textContent, 'Share');
    assert.ok(page.events.includes('invite_share'));
  });

  it('opens the share sheet in the tap itself the second time', async () => {
    const page = await loadPage({ isPhone: true, share: true });
    page.elements['invite-btn'].fire('click');
    await page.settle();
    page.elements['invite-btn'].fire('click');
    // No await: it must be called before anything waits.
    assert.equal(page.shared.length, 2);
  });

  it('opens it again from the Share button', async () => {
    const page = await loadPage({ isPhone: true, share: true });
    page.elements['invite-btn'].fire('click');
    await page.settle();
    page.elements['invite-copy'].fire('click');
    assert.equal(page.shared.length, 2);
    assert.deepEqual(page.copied, []);
  });
});

describe('tapping Invite on a computer', () => {
  it('keeps the field and Copy, with no share sheet', async () => {
    const page = await loadPage({ isPhone: false, share: true });
    page.elements['invite-btn-panel'].fire('click');
    await page.settle();
    assert.deepEqual(page.shared, []);
    assert.equal(page.elements['invite-copy'].textContent, 'Copy');
    page.elements['invite-copy'].fire('click');
    await page.settle();
    assert.deepEqual(page.copied, [URL_]);
  });

  it('keeps Copy on a phone that has no share sheet', async () => {
    const page = await loadPage({ isPhone: true, share: false });
    page.elements['invite-btn'].fire('click');
    await page.settle();
    assert.equal(page.elements['invite-copy'].textContent, 'Copy');
  });
});
