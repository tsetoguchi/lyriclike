// The "On this page" list on the rhyme pages: every topic, in order, under the
// name its heading has, and a link to each letter on the hub.
//
//   node --test "test/**/*.test.mjs"

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { renderHubPage } from '../../tools/rhymes/render-html.mjs';

const TOC_LINK = /<li><a href="#([\w-]+)">([^<]+)<\/a><\/li>/g;
const LETTER_LINK = /<a href="#(letter-\w)">([^<]+)<\/a>/g;
const TOPIC = /<section id="([\w-]+)">\s*<h2>([^<]+)<\/h2>/g;

function pairs(pattern, html) {
  return [...html.matchAll(pattern)].map(([, id, name]) => [id, name]);
}

function readWordPage(word) {
  return readFileSync(new URL(`../../rhymes/${word}/index.html`, import.meta.url), 'utf8');
}

describe('the "On this page" list on a word page', () => {
  // Night has a meaning and every kind of rhyme. Orange has no perfect rhyme.
  for (const word of ['night', 'orange']) {
    it(`has every topic on the ${word} page, in order, under its heading's name`, () => {
      const html = readWordPage(word);
      const topics = pairs(TOPIC, html);
      assert.ok(topics.length >= 5, 'found the topics');
      assert.deepEqual(pairs(TOC_LINK, html), topics);
    });
  }
});

describe('the "On this page" list on the hub', () => {
  it('has the featured words, then every letter', () => {
    const html = renderHubPage(['apple', 'kids', 'twinkle'], ['kids']);
    const links = [...pairs(TOC_LINK, html), ...pairs(LETTER_LINK, html)];
    assert.equal(links.length, 4);
    assert.deepEqual(links, pairs(TOPIC, html));
  });
});
