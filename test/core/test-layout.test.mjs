// Every test sits in an area folder that tools/test-areas.mjs knows, so
// running only the areas a change touches never skips a test by accident.

import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';
import { AREAS, ROOT, testFiles } from '../../tools/test-areas.mjs';

const TEST = new URL('../', import.meta.url);

describe('test layout', () => {
  it('no test sits loose in test/', () => {
    const loose = readdirSync(TEST).filter((f) => f.endsWith('.test.mjs'));
    assert.deepEqual(loose, [], 'move these into test/<area>/');
  });

  it('every folder in test/ is a known area, or support/fixtures', () => {
    const dirs = readdirSync(TEST).filter((f) => statSync(new URL(f, TEST)).isDirectory());
    const unknown = dirs.filter((d) => !AREAS[d] && d !== 'support' && d !== 'fixtures');
    assert.deepEqual(unknown, [], 'add the area to AREAS in tools/test-areas.mjs');
  });

  it('every area has tests, and each test is in exactly one area', () => {
    const files = testFiles();
    for (const area of Object.keys(AREAS)) {
      assert.ok(files.some((f) => f.startsWith(`test/${area}/`)), `${area} has no tests`);
    }
    const names = files.map((f) => f.split('/').pop());
    assert.equal(new Set(names).size, names.length, 'two tests share a file name');
    assert.ok(ROOT);
  });
});
