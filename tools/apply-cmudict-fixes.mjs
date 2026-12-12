// Writes cmudict-fixes.json into cmudict.json. The CMU dictionary puts the
// beat in the wrong place for some words as Americans say them ("beret" as
// BEH-rit) and lacks a few common ones ("duvet"). Each fix replaces the
// word's whole entry; a word the dictionary lacks is added at the end.
//
//   node tools/apply-cmudict-fixes.mjs
//
// Bump the cmudict.json ?v= key in app.js after running it.

import { readFile, writeFile } from 'node:fs/promises';

const REPO_ROOT = new URL('../', import.meta.url);
const DICTIONARY = new URL('cmudict.json', REPO_ROOT);
const FIXES = new URL('cmudict-fixes.json', REPO_ROOT);

const dictionary = JSON.parse(await readFile(DICTIONARY, 'utf8'));
const fixes = JSON.parse(await readFile(FIXES, 'utf8'));
for (const [word, pronunciations] of Object.entries(fixes)) {
  dictionary[word] = pronunciations;
}
// The shipped file is one line with no spaces, the way JSON.stringify writes it.
await writeFile(DICTIONARY, JSON.stringify(dictionary));
console.log(`Applied ${Object.keys(fixes).length} fixes to cmudict.json`);
