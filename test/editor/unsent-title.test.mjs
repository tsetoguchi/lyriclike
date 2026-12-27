// A page renamed while offline said "Saved" after the next save of its words,
// while the server still had the old name. Runs the real functions out of
// storage.js, which needs a whole page to run itself.
//
//   node --test test/editor/unsent-title.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const STORAGE = readFileSync(new URL('../../storage.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function functionSource(name) {
  const start = STORAGE.search(new RegExp(`^(async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `storage.js has no ${name}()`);
  return STORAGE.slice(start, STORAGE.indexOf('\n}\n', start) + 3);
}

// `answers` is what the server says to each rename; null is no connection.
function loadPage(answers) {
  const seen = { sent: [], status: [] };
  const page = {
    HTTP_UNAUTHORIZED: 401, HTTP_NOT_FOUND: 404, OFFLINE_SAVE_STATUS: 'Offline',
    unsentTitles: new Map(), currentLyricId: 'p1', currentTitle: 'New', currentRevision: 2,
    window: {}, NotebookList: { refreshIfBehind() {} },
    isLive: () => false, waitForSaves: async () => {}, isOffline: () => answers[0] === null,
    setSaveIndicator: text => seen.status.push(text),
    showSaved: () => seen.status.push('Saved'),
    showSaveProblem: () => seen.status.push('Not saved'),
    sendRename: async (id, title) => {
      const status = answers[0];
      seen.sent.push(`${id}: ${title}`);
      if (status === null) throw new Error('offline');
      answers.shift();
      return { ok: status === 200, status };
    },
  };
  vm.runInNewContext(['renameCurrentPage', 'sendUnsentTitles', 'showTitleFailure'].map(functionSource).join('\n'), page);
  return { page, seen };
}

describe('a name the server has not taken', () => {
  it('goes out when the connection is back', async () => {
    const answers = [null];
    const { page, seen } = loadPage(answers);
    await page.renameCurrentPage();
    assert.equal(seen.status.at(-1), 'Offline');
    answers[0] = 200;
    await page.sendUnsentTitles();
    assert.deepEqual(seen.sent, ['p1: New', 'p1: New']);
    assert.equal(seen.status.at(-1), 'Saved');
    assert.equal(page.unsentTitles.size, 0);
  });

  it('goes to its own page after the writer opened another', async () => {
    const { page, seen } = loadPage([500, 200]);
    await page.renameCurrentPage();
    page.currentLyricId = 'p2';
    page.currentTitle = 'Other';
    await page.sendUnsentTitles();
    assert.deepEqual(seen.sent, ['p1: New', 'p1: New']);
  });

  it('still says "Not saved" while the server refuses it', async () => {
    const { page, seen } = loadPage([500, 500]);
    await page.renameCurrentPage();
    await page.sendUnsentTitles();
    assert.equal(seen.status.at(-1), 'Not saved');
    assert.equal(page.unsentTitles.get('p1'), 'New');
  });

  it('is let go when its page is gone', async () => {
    const { page } = loadPage([500, 404]);
    await page.renameCurrentPage();
    await page.sendUnsentTitles();
    assert.equal(page.unsentTitles.size, 0);
  });
});
