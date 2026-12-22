// Writes the comparison pages into compare/. The site has no build step, so
// the output is committed. To add a page: add it to pages.mjs, run this, add
// its lines to _redirects, _headers and llms.txt, then run
// tools/rhymes/build-pages.mjs for the sitemap.
//
//   node tools/compare/build.mjs

import { writeFileSync } from 'node:fs';

import { COMPARE_PAGES, compareFile } from './pages.mjs';
import { renderComparePage } from './render.mjs';

const REPO_ROOT = new URL('../../', import.meta.url);

for (const page of COMPARE_PAGES) {
  writeFileSync(new URL(compareFile(page), REPO_ROOT), renderComparePage(page));
  console.log(`Wrote ${compareFile(page)}`);
}
