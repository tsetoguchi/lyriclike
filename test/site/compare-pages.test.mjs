// The comparison pages are built from tools/compare/ and committed. These
// catch a page edited by hand, a build someone forgot to run, and a page
// whose public address was never wired up.
//
//   node --test test/site/compare-pages.test.mjs

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, it } from 'node:test';

import { COMPARE_PAGES, compareFile, comparePath } from '../../tools/compare/pages.mjs';
import { renderComparePage } from '../../tools/compare/render.mjs';

const REPO_ROOT = new URL('../../', import.meta.url);

function readRepoFile(path) {
  return readFileSync(new URL(path, REPO_ROOT), 'utf8').replaceAll('\r\n', '\n');
}

function readRedirects() {
  return readRepoFile('_redirects')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.trim().split(/\s+/).join(' '));
}

describe('the comparison pages', () => {
  it('are the only files in compare/', () => {
    const built = COMPARE_PAGES.map((page) => compareFile(page).replace('compare/', ''));
    assert.deepEqual(readdirSync(new URL('compare/', REPO_ROOT)).sort(), built.sort());
  });

  for (const page of COMPARE_PAGES) {
    const path = comparePath(page);

    it(`${path} matches its build (node tools/compare/build.mjs)`, () => {
      assert.equal(readRepoFile(compareFile(page)), renderComparePage(page));
    });

    it(`${path} is served from compare/, and other spellings lead to it`, () => {
      const redirects = readRedirects();
      const file = `/compare/${page.slug}`;
      assert.ok(redirects.includes(`${path} ${file} 200`));
      assert.ok(redirects.includes(`${path.slice(0, -1)} ${path} 301`));
      assert.ok(redirects.includes(`${file} ${path} 301`));
    });

    it(`${path} shows the verse in the section that explains it`, () => {
      const html = readRepoFile(compareFile(page));
      const section = html.split('<section>').find((part) => part.includes('class="specimen"'));
      assert.ok(section.startsWith(`\n<h2>${page.verse.heading}</h2>`));
    });

    // A click on a rhyme shows its meaning and leaves the lyrics alone.
    it(`${path} doesn't say a click puts a rhyme in the line`, () => {
      const html = readRepoFile(compareFile(page));
      assert.doesNotMatch(html, /in(to)? your line|capitals kept|rest the pointer/i);
    });

    it(`${path} parts its links with space, not dots`, () => {
      assert.ok(!readRepoFile(compareFile(page)).includes(' · '));
    });

    it(`${path} is never cached stale and is listed in llms.txt`, () => {
      assert.ok(readRepoFile('_headers').includes(`${path}*\n  Cache-Control: no-cache`));
      assert.ok(readRepoFile('llms.txt').includes(`https://lyriclike.com${path}`));
    });
  }
});
