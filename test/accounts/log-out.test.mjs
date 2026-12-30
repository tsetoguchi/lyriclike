// Logging out has to end the session on the server too. When the server
// couldn't, the page looked logged out and was signed in again on the next
// load. Runs the real functions out of auth.js.
//
//   node --test test/accounts/log-out.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const AUTH = readFileSync(new URL('../../auth.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const NAMES = ['signOut', 'sendLogout', 'tellSignOutFailed', 'tellSignOutOffline'];

function functionSource(name) {
  const start = AUTH.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `auth.js has no ${name}()`);
  return AUTH.slice(start, AUTH.indexOf('\n}\n', start) + 3);
}

async function logOut(fetch) {
  const button = { disabled: false };
  const seen = { ended: 0, told: [], button };
  const page = {
    fetch, navigator: { onLine: true }, isMobileView: () => true,
    document: { getElementById: () => button },
    Dialog: { open: async () => true },
    closeAccountMenu() {},
    endSession: () => { seen.ended += 1; },
    OpenPage: {
      confirmSignOut: async () => true, tellOffline() {},
      tellRequestFailed: (res) => { seen.told.push(res && res.status); },
    },
  };
  page.window = page;
  vm.runInNewContext(NAMES.map(functionSource).join('\n'), page);
  await page.signOut();
  return seen;
}

describe('logging out', () => {
  it('ends the session here once the server has ended it', async () => {
    const seen = await logOut(async () => ({ ok: true, status: 200 }));
    assert.equal(seen.ended, 1);
    assert.deepEqual(seen.told, []);
  });

  it('stays signed in and says so when the server has a problem', async () => {
    const seen = await logOut(async () => ({ ok: false, status: 500 }));
    assert.equal(seen.ended, 0);
    assert.deepEqual(seen.told, [500]);
    assert.equal(seen.button.disabled, false);
  });

  it('stays signed in and says so with no connection', async () => {
    const seen = await logOut(async () => { throw new TypeError('Failed to fetch'); });
    assert.equal(seen.ended, 0);
    assert.deepEqual(seen.told, [null]);
  });
});
