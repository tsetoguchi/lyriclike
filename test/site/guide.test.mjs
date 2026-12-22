// The guide at /guide/ describes the app in words, so these tests fail when the
// app is renamed or changes what it does and the guide is left behind.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';

import rhymeCore from '../../rhyme-core.js';
import sampleVerse from '../../sample-verse.js';

const { RHYME_TYPES, buildRhymeIndex, countSyllablesForLine, findRhymes, groupRhymeMarks } =
  rhymeCore;
const { SAMPLE_VERSE } = sampleVerse;

const REPO_ROOT = new URL('../../', import.meta.url);
const SCHEME_COLOR_COUNT = 10;
const NAMED_ENTITIES = { amp: '&', ndash: '–', mdash: '—', lt: '<', gt: '>', quot: '"' };
const SORT_BUTTON = /<button[^>]*data-order="[^"]*"[^>]*>([^<]+)<\/button>/g;
const EXAMPLE_CHIP = /data-type="(\w+)" data-for="(\w+)">(\w+)</g;
const VERSE_LINE = /<p class="specimen-line">(.*?)<\/p>/g;

async function readRepoFile(relativePath) {
  return readFile(new URL(relativePath, REPO_ROOT), 'utf8');
}

function decodeEntities(html) {
  return html
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(\w+);/g, (match, name) => NAMED_ENTITIES[name] ?? match);
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, ''));
}

function matchAll(pattern, text) {
  return [...text.matchAll(pattern)];
}

let guideHtml;
let guideText;
let index;
let filters;

before(async () => {
  const [guide, dictionary, englishWords, blocklist] = await Promise.all([
    readRepoFile('guide/index.html'),
    readRepoFile('cmudict.json').then(JSON.parse),
    readRepoFile('english-words.json').then(JSON.parse),
    readRepoFile('blocklist.json').then(JSON.parse)
  ]);
  guideHtml = guide;
  guideText = stripTags(guide);
  index = buildRhymeIndex(dictionary);
  const wordRanks = new Map();
  englishWords.forEach((word, rank) => {
    if (!wordRanks.has(word)) wordRanks.set(word, rank);
  });
  filters = { englishWords: new Set(englishWords), blocklist: new Set(blocklist), wordRanks };
});

describe('the guide names what the app names', () => {
  it('mentions every kind of rhyme', () => {
    for (const { plainName } of RHYME_TYPES) {
      assert.ok(guideText.includes(plainName), `guide never says ${plainName}`);
    }
  });

  it("describes each kind of rhyme in the panel's own words", () => {
    for (const { plainName, plainDesc } of RHYME_TYPES) {
      assert.ok(guideText.includes(plainDesc), `guide describes ${plainName} differently`);
    }
  });

  it('mentions every sort option', async () => {
    const appHtml = await readRepoFile('index.html');
    const labels = matchAll(SORT_BUTTON, appHtml).map(([, label]) => decodeEntities(label.trim()));
    assert.ok(labels.length >= 4, 'found the sort options in index.html');
    for (const label of labels) {
      assert.ok(guideText.includes(label), `guide never says ${label}`);
    }
  });
});

describe('the "On this page" list', () => {
  const TOC_LINK = /<li><a href="#([\w-]+)">([^<]+)<\/a><\/li>/g;
  const TOPIC = /<section id="([\w-]+)">\s*<h2>([^<]+)<\/h2>/g;

  it('has every topic, in order, under the name its heading has', () => {
    const links = matchAll(TOC_LINK, guideHtml).map(([, id, name]) => [id, name]);
    const topics = matchAll(TOPIC, guideHtml).map(([, id, name]) => [id, name]);
    assert.ok(topics.length >= 5, 'found the topics');
    assert.deepEqual(links, topics);
  });
});

describe('the guide examples are real rhymes', () => {
  it('lists each example under the kind it claims', () => {
    const chips = matchAll(EXAMPLE_CHIP, guideHtml);
    assert.equal(chips.length, RHYME_TYPES.length, 'one example per kind');
    for (const [, type, base, example] of chips) {
      const results = findRhymes(index, base, filters);
      assert.ok(results[type].includes(example), `${example} is not a ${type} rhyme of ${base}`);
    }
  });
});

describe('the sample verse in the guide matches the editor', () => {
  const lines = SAMPLE_VERSE.split('\n');
  const ARIA_HIDDEN_CELL = /<span class="specimen-(count|letter)[^>]*>([^<]*)</g;
  const WHOLE_ARIA_HIDDEN_CELL = /<span class="specimen-(?:count|letter)[^>]*>[^<]*<\/span>/g;

  function specimenLines() {
    return matchAll(VERSE_LINE, guideHtml).map(([, html]) => html);
  }

  it('shows the verse itself', () => {
    const shown = specimenLines().map((html) => stripTags(html.replace(WHOLE_ARIA_HIDDEN_CELL, '')));
    assert.deepEqual(shown, lines);
  });

  it('shows the same syllable counts and rhyme letters', () => {
    const { labels } = groupRhymeMarks(index, lines);
    specimenLines().forEach((html, lineNumber) => {
      const cells = Object.fromEntries(
        matchAll(ARIA_HIDDEN_CELL, html).map(([, kind, text]) => [kind, text])
      );
      assert.equal(Number(cells.count), countSyllablesForLine(index, lines[lineNumber]));
      assert.equal(cells.letter, labels[lineNumber]);
    });
  });

  it('colours the same words in the same family and strength', () => {
    const { marks } = groupRhymeMarks(index, lines);
    const expected = marks.map((lineMarks, lineNumber) => lineMarks
      .map(({ start, end, family, isSlant }) => ({
        word: lines[lineNumber].slice(start, end),
        color: family % SCHEME_COLOR_COUNT,
        isSlant
      }))
      .sort((a, b) => lines[lineNumber].indexOf(a.word) - lines[lineNumber].indexOf(b.word)));

    const MARK_SPAN = /<span class="mark mark-(\d+)([^"]*)">(\w+)<\/span>/g;
    const shown = specimenLines().map((html) => matchAll(MARK_SPAN, html).map(
      ([, color, classes, word]) => ({
        word, color: Number(color), isSlant: classes.includes('is-slant')
      })
    ));
    assert.deepEqual(shown, expected);
  });
});

describe('the sample verse draws internal rhymes like the editor', () => {
  // The editor fills a wash behind each marked word, paler for a near rhyme.
  // The guide's copy has to use the same two tokens, so a restyle in one
  // place fails here until the other follows.
  const WASH_TOKENS = ['--mark-wash-rest', '--mark-wash-slant'];

  it('uses the editor wash tokens', async () => {
    const [app, guide] = await Promise.all([
      readRepoFile('styles.css'),
      readRepoFile('tools/rhymes/page.css')
    ]);
    for (const token of WASH_TOKENS) {
      assert.ok(app.includes(`var(${token})`), `the editor no longer uses ${token}`);
      assert.ok(guide.includes(`var(${token})`), `the guide's sample verse doesn't use ${token}`);
    }
  });
});

describe('what the guide says about repeats', () => {
  it('draws a word and its prefixed twin as a near rhyme', () => {
    const { marks } = groupRhymeMarks(index, ['I know the only way', 'And so I walk away']);
    assert.ok(marks.flat().length > 0 && marks.flat().every((mark) => mark.isSlant));
  });
});

describe('the shared stylesheet', () => {
  it('has its published copy identical to the source the build copies', async () => {
    const [source, published] = await Promise.all([
      readRepoFile('tools/rhymes/page.css'),
      readRepoFile('rhymes/rhymes.css')
    ]);
    assert.equal(published, source);
  });
});

describe('the buttons the guide names', () => {
  // Each name the guide sends a writer to find, and the app markup that has it.
  const NAMED_CONTROLS = [
    'Syllables', 'Rhyme Scheme', 'Internal Rhymes',
    'Notebook', 'Create', 'Light mode', 'Share', 'Rhymes'
  ];

  it('are all in the app under the same names', async () => {
    const appText = stripTags(await readRepoFile('index.html'));
    for (const name of NAMED_CONTROLS) {
      assert.ok(guideText.includes(name), `guide never says ${name}`);
      assert.ok(appText.includes(name), `the app has no ${name}`);
    }
  });
});

describe('the guide screenshots', () => {
  const SHOT = /<img src="\/(guide\/[\w-]+\.webp)" width="(\d+)" height="(\d+)"[^>]*alt="([^"]+)"/g;
  // tools/guide-shots.mjs saves each shot at twice its CSS size.
  const SHOT_SCALE = 2;

  // Chrome writes an extended WebP (a VP8X chunk first, for its colour
  // profile), which keeps the size minus one in 24 bits a side.
  function webpSize(bytes) {
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8X', 'an extended WebP');
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  }

  it('point at files the size the page says, with alt text', async () => {
    const shots = matchAll(SHOT, guideHtml);
    assert.ok(shots.length >= 2, 'found the screenshots');
    for (const [, path, width, height, alt] of shots) {
      const size = webpSize(await readFile(new URL(path, REPO_ROOT)));
      assert.deepEqual(size, { width: width * SHOT_SCALE, height: height * SHOT_SCALE }, path);
      assert.ok(alt.split(' ').length >= 12, `${path} needs alt text that says what it shows`);
    }
  });
});
