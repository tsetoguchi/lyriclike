// haptics.js and motion.js load before every script that uses them, and
// haptics.js never throws, so no file checks they are there or keeps its own
// copy of their helpers.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SCRIPTS = readdirSync(new URL('../../', import.meta.url)).filter(name => name.endsWith('.js'));
const html = read('index.html');
const loadedAt = name => html.indexOf(`src="${name}"`);

const OWNERS = [
  { owner: 'haptics.js', uses: /\bAppHaptics\b/, guard: /(window|root)\.AppHaptics\s*(&&|\)|\?)|haptics\s*&&|function feel\(/ },
  {
    owner: 'motion.js',
    uses: /\b(isMotionReduced|readMotionMs|readMotionNumber|readMotionEase|readMotionToken)\(/,
    guard: /typeof\s+(window\.|root\.)?(isMotionReduced|readMotionMs|readMotionNumber|readMotionEase)\b|function (isMotionReduced|isMotionCalm)\(/,
  },
];

describe('shared helpers', () => {
  for (const { owner, uses, guard } of OWNERS) {
    it(`no file checks for ${owner} or keeps its own copy`, () => {
      const users = SCRIPTS.filter(name => name !== owner && uses.test(read(name)));
      assert.deepEqual(users.filter(name => guard.test(read(name))), []);
    });

    it(`loads ${owner} before any script on the page that uses it`, () => {
      const at = loadedAt(owner);
      assert.ok(at >= 0, `${owner} is on the page`);
      const early = SCRIPTS.filter(name => name !== owner && uses.test(read(name)))
        .filter(name => loadedAt(name) >= 0 && loadedAt(name) < at);
      assert.deepEqual(early, []);
    });
  }
});
