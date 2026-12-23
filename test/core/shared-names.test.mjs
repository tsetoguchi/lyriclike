// The page's plain scripts share one set of top-level names. The same const
// in two of them stops the second file from running at all, and no test that
// loads one file alone can see it.
//
//   node --test "test/core/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import vm from 'node:vm';

const ROOT = new URL('../../', import.meta.url);
const SCRIPT_TAG = /<script\b([^>]*)\bsrc="([^":]+\.js)"([^>]*)>/g;

it('gives no top-level name to two of the page\'s plain scripts', () => {
  const html = readFileSync(new URL('index.html', ROOT), 'utf8');
  const files = [...html.matchAll(SCRIPT_TAG)]
    .filter(([, before, , after]) => !`${before}${after}`.includes('type="module"'))
    .map(([, , file]) => file);
  assert.ok(files.includes('auth.js') && files.includes('storage.js'));

  // Joined, a repeated name is a syntax error. Nothing is run.
  const joined = files.map(file => readFileSync(new URL(file, ROOT), 'utf8')).join('\n;\n');
  assert.doesNotThrow(() => new vm.Script(joined));
});
