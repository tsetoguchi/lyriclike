// The Invite window opens as a tall sheet from under the screen on a phone,
// laid out like the big apps' invite screens; its Share button opens the
// phone's own share sheet (Messages, AirDrop, Copy). Its main button takes
// focus as it opens, and a plain focus() made WebKit scroll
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
    const open = bodyOf('openInviteDialog');
    assert.match(open, /\(isSharing \? shareButton : copyButton\)\.focus\(\{ preventScroll: true \}\)/);
  });

  it('focuses nothing else that could scroll while it slides', () => {
    const open = bodyOf('openInviteDialog');
    const focuses = open.match(/\.focus\([^)]*\)/g) || [];
    for (const call of focuses) assert.match(call, /preventScroll: true/, call);
  });
});

// A fake page just big enough for friend-invite.js to run in.
function fakeElement(id) {
  const listeners = {};
  return {
    id, hidden: false, disabled: false, textContent: '', value: '', offsetParent: null,
    className: '', children: [],
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); },
      contains(c) { return this.set.has(c); } },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    fire(type) { return Promise.all((listeners[type] || []).map(fn => fn({ currentTarget: this, target: this }))); },
    replaceChildren() { this.children = []; },
    append(child) { this.children.push(child); },
    focus() {}, select() {},
  };
}

const LINK = 'https://lyriclike.com/invite/abcdef0123';

async function loadPage({ isPhone, share = async () => {} }) {
  const ids = ['invite-overlay', 'invite-btn', 'invite-btn-panel', 'invite-copy', 'invite-share',
    'invite-field', 'invite-seats', 'invite-link', 'invite-subtext', 'invite-progress', 'invite-close'];
  const elements = Object.fromEntries(ids.map(id => [id, fakeElement(id)]));
  const shared = [];
  const copied = [];
  const events = [];
  Object.assign(globalThis, {
    document: {
      getElementById: id => elements[id] || null,
      createElement: () => fakeElement(),
      addEventListener() {},
      activeElement: null,
    },
    location: { search: '', pathname: '/', hash: '' },
    history: { state: null, replaceState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => ({
      ok: true,
      json: async () => ({ url: LINK, pages_per_friend: 2, friends_joined: 1, max_friends: 5 }),
    }),
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent: 'test',
      share: share && (async data => { shared.push(data); return share(data); }),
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
  return { elements, shared, copied, events };
}

describe('Invite on a phone', () => {
  it('opens the sheet with a Share button and no link field, and shares nothing yet', async () => {
    const page = await loadPage({ isPhone: true });
    await page.elements['invite-btn'].fire('click');
    assert.equal(page.elements['invite-overlay'].hidden, false);
    assert.equal(page.elements['invite-share'].hidden, false);
    assert.equal(page.elements['invite-field'].hidden, true);
    assert.deepEqual(page.shared, []);
  });

  it("Share opens the phone's share sheet with the link", async () => {
    const page = await loadPage({ isPhone: true });
    await page.elements['invite-btn'].fire('click');
    await page.elements['invite-share'].fire('click');
    assert.deepEqual(page.shared, [{ title: 'Join me on LyricLike', url: LINK }]);
    assert.ok(page.events.includes('invite_share'));
  });

  it('closing the share sheet copies nothing and counts no share', async () => {
    const abort = Object.assign(new Error('closed'), { name: 'AbortError' });
    const page = await loadPage({ isPhone: true, share: async () => { throw abort; } });
    await page.elements['invite-btn'].fire('click');
    await page.elements['invite-share'].fire('click');
    assert.deepEqual(page.copied, []);
    assert.ok(!page.events.includes('invite_share'));
  });

  it('copies the link when the share sheet fails another way', async () => {
    const page = await loadPage({ isPhone: true, share: async () => { throw new TypeError('no'); } });
    await page.elements['invite-btn'].fire('click');
    await page.elements['invite-share'].fire('click');
    assert.deepEqual(page.copied, [`Come write songs with me on LyricLike: ${LINK}`]);
    assert.equal(page.elements['invite-share'].textContent, 'Copied');
  });

  it('shows the link to copy by hand when copying fails too', async () => {
    const page = await loadPage({ isPhone: true, share: async () => { throw new TypeError('no'); } });
    globalThis.navigator.clipboard.writeText = async () => { throw new Error('denied'); };
    await page.elements['invite-btn'].fire('click');
    await page.elements['invite-share'].fire('click');
    assert.equal(page.elements['invite-field'].hidden, false);
  });

  it('shows one mark per friend who can join, filled for those who did', async () => {
    const page = await loadPage({ isPhone: true });
    await page.elements['invite-btn'].fire('click');
    const marks = page.elements['invite-seats'].children.map(seat => seat.className);
    assert.deepEqual(marks, ['invite-seat is-taken', 'invite-seat', 'invite-seat', 'invite-seat', 'invite-seat']);
  });
});

describe('Invite on a computer', () => {
  it('keeps the link field and Copy, with no Share button', async () => {
    const page = await loadPage({ isPhone: false });
    await page.elements['invite-btn-panel'].fire('click');
    assert.equal(page.elements['invite-share'].hidden, true);
    assert.equal(page.elements['invite-field'].hidden, false);
    await page.elements['invite-copy'].fire('click');
    assert.deepEqual(page.copied, [`Come write songs with me on LyricLike: ${LINK}`]);
  });

  it('copies nothing when the link did not load', async () => {
    const page = await loadPage({ isPhone: false });
    globalThis.fetch = async () => ({ ok: false, status: 500 });
    await page.elements['invite-btn-panel'].fire('click');
    await page.elements['invite-copy'].fire('click');
    assert.deepEqual(page.copied, []);
  });

  it('goes back to Copy after two quick copies', async t => {
    const page = await loadPage({ isPhone: false });
    await page.elements['invite-btn-panel'].fire('click');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    await page.elements['invite-copy'].fire('click');
    await page.elements['invite-copy'].fire('click');
    assert.equal(page.elements['invite-copy'].textContent, 'Copied');
    t.mock.timers.tick(2000);
    assert.equal(page.elements['invite-copy'].textContent, 'Copy');
  });

  it('keeps Copy on a phone that has no share sheet', async () => {
    const page = await loadPage({ isPhone: true, share: null });
    await page.elements['invite-btn'].fire('click');
    assert.equal(page.elements['invite-share'].hidden, true);
    assert.equal(page.elements['invite-field'].hidden, false);
  });
});

describe('when an invited friend saves their first page', () => {
  it('opens a congratulations popup once the reward lands', () => {
    const check = bodyOf('onPageCreated');
    assert.match(check, /window\.trackEvent\(EVENT\.REWARDED\);\n\s*showRewardArrived\(\);/);
    const popup = bodyOf('showRewardArrived');
    assert.match(popup, /heading: TEXT\.REWARD_ARRIVED/);
    assert.match(popup, /offerText\('earned', TEXT\.earned\(awaitedPerFriend\)\)/);
  });
});
