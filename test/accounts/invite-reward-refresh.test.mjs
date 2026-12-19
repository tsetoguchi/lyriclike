// A friend who joined through an invite saves their first page. An
// extension's reward lands a moment after the save answers, so
// friend-invite.js asks again a few times, through auth.js's
// refreshCurrentUser, until the account changes. Then no reload is needed.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

function fakeElement() {
  return {
    hidden: false, textContent: '', value: '', classList: { add() {}, remove() {} },
    addEventListener() {}, replaceChildren() {}, append() {}, focus() {}, select() {},
  };
}

// refreshLimits lists the page_limit each refresh finds, in order.
async function loadPage(refreshLimits) {
  const listeners = {};
  const events = [];
  const headings = [];
  const user = { page_limit: 3, invite_pages_per_friend: 2 };
  let refreshes = 0;
  Object.assign(globalThis, {
    document: {
      getElementById: () => fakeElement(),
      createElement: () => fakeElement(),
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      activeElement: null,
    },
    location: { search: '', pathname: '/', hash: '' },
    history: { state: null, replaceState() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    // The claim: taken, but the reward waits for the first save.
    fetch: async () => ({ ok: true, json: async () => ({ claimed: true, rewarded: false }) }),
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, value: { userAgent: 'test' },
  });
  globalThis.window = Object.assign(globalThis, {
    currentUser: user,
    trackEvent: name => events.push(name),
    Dialog: { open: ({ heading }) => headings.push(heading) },
    refreshCurrentUser: async () => {
      if (refreshes < refreshLimits.length) user.page_limit = refreshLimits[refreshes];
      refreshes += 1;
    },
  });
  // A code waiting to be claimed, so the page awaits the reward.
  globalThis.localStorage.getItem = () => JSON.stringify({
    code: 'abcdef0123', expires: Date.now() + 60_000,
  });
  await import(`../../friend-invite.js?${Math.random()}`);
  const fire = type => Promise.all((listeners[type] || []).map(fn => fn()));
  await fire('DOMContentLoaded');
  await fire('auth-checked');
  await new Promise(resolve => setImmediate(resolve));
  return { events, headings, fire, refreshCount: () => refreshes };
}

async function runTimers(t, ms) {
  for (let i = 0; i < ms / 500; i += 1) {
    t.mock.timers.tick(500);
    await new Promise(resolve => setImmediate(resolve));
  }
}

describe('the reward after the first save', () => {
  it('asks again until the reward lands, then stops', async t => {
    const page = await loadPage([3, 3, null]);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const saving = page.fire('page-created');
    await runTimers(t, 30_000);
    await saving;
    assert.equal(page.refreshCount(), 3);
    assert.ok(page.events.includes('invite_rewarded'));
  });

  it('congratulates the friend once the reward lands', async t => {
    const page = await loadPage([3, 3, null]);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const saving = page.fire('page-created');
    await runTimers(t, 30_000);
    await saving;
    assert.equal(page.headings.filter(h => h === 'Congratulations!').length, 1);
  });

  it('gives up after a few tries, and the next save tries again', async t => {
    const page = await loadPage([3, 3, 3, 3, 3, null]);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const first = page.fire('page-created');
    await runTimers(t, 30_000);
    await first;
    assert.equal(page.refreshCount(), 5);
    assert.ok(!page.events.includes('invite_rewarded'));
    const second = page.fire('page-created');
    await runTimers(t, 30_000);
    await second;
    assert.ok(page.events.includes('invite_rewarded'));
  });

  it('stops after two empty rounds, so later saves ask nothing', async t => {
    const page = await loadPage([]);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    for (let round = 0; round < 3; round += 1) {
      const saving = page.fire('page-created');
      await runTimers(t, 30_000);
      await saving;
    }
    assert.equal(page.refreshCount(), 10);
    assert.ok(!page.events.includes('invite_rewarded'));
    assert.ok(!page.headings.includes('Congratulations!'));
  });

  it('starts no second round while one is running', async t => {
    const page = await loadPage([3, 3, null]);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const first = page.fire('page-created');
    const second = page.fire('page-created');
    await runTimers(t, 30_000);
    await Promise.all([first, second]);
    assert.equal(page.refreshCount(), 3);
  });
});
