// Turns page models into HTML. The pages are static and work with no script.
// They load analytics.js, and the guide's toc.js to mark the topic being read.

import { COMPARE_PAGES, comparePath } from '../compare/pages.mjs';

export const SITE_ORIGIN = 'https://lyriclike.com';
export const RHYMES_PATH = '/rhymes/';
// The app's shared values come first; the page's own rules use them.
const TOKENS_PATH = '/tokens.css';
const STYLESHEET_PATH = '/rhymes/rhymes.css';
const ANALYTICS_PATH = '/analytics.js';
const TOC_SCRIPT_PATH = '/guide/toc.js';
const SITE_NAME = 'LyricLike';
// The editor reads this query parameter as the word to open on (storage.js).
const EDITOR_WORD_PARAM = 'rhymes';
// The card shown when any page is shared; the homepage uses the same image.
const PREVIEW_IMAGE_URL = `${SITE_ORIGIN}/assets/lyriclike.png`;
const PREVIEW_IMAGE_WIDTH = 1200;
const PREVIEW_IMAGE_HEIGHT = 630;
const PREVIEW_IMAGE_ALT = 'Two lines of a song in LyricLike, with syllable counts and rhyme letters';
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
// Bing flags meta descriptions longer than this; Google truncates near it.
const MAX_DESCRIPTION_LENGTH = 160;
const MAX_DESCRIPTION_EXAMPLES = 4;
const FEATURED_HEADING = 'Rhymes people search for';
const FEATURED_ID = 'searched-for';
const RELATED_HEADING = 'More words to rhyme';
const RELATED_ID = 'more-words';
const MEANING_ID = 'meaning';
// The editor takes one word of letters and apostrophes (storage.js) and
// trims it, so spaces around the word are let through here too.
const SEARCH_WORD_PATTERN = "\\s*[A-Za-z][A-Za-z']*\\s*";
const SEARCH_WORD_MAX_LENGTH = 40;
const SEARCH_LABEL = 'Find rhymes for any word';

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

export function rhymePagePath(word) {
  return `${RHYMES_PATH}${encodeURIComponent(word)}/`;
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function quoted(word) {
  return `"${escapeHtml(word)}"`;
}

function joinWithAnd(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// JSON-LD sits in a <script> tag, so "<" is escaped to keep a word from
// closing it early. It is data, not code: browsers never run it.
function renderStructuredData(data) {
  const json = JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c');
  return `\n<script type="application/ld+json">${json}</script>`;
}

function renderHead({ title, description, path, structuredData }) {
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`Description for ${path} is ${description.length} characters: ${description}`);
  }
  const url = SITE_ORIGIN + path;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:image" content="${PREVIEW_IMAGE_URL}">
<meta property="og:image:width" content="${PREVIEW_IMAGE_WIDTH}">
<meta property="og:image:height" content="${PREVIEW_IMAGE_HEIGHT}">
<meta property="og:image:alt" content="${PREVIEW_IMAGE_ALT}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0a0d13">
<link rel="apple-touch-icon" href="/assets/icons/icon-v3-180.png">
<script src="/theme-boot.js"></script>
<link rel="stylesheet" href="${TOKENS_PATH}">
<link rel="stylesheet" href="${STYLESHEET_PATH}">
<script src="${ANALYTICS_PATH}"></script>
<script src="${TOC_SCRIPT_PATH}" defer></script>${structuredData ? renderStructuredData(structuredData) : ''}
</head>`;
}

function renderSiteHeader() {
  return `<header class="site-header"><div class="site-header-inner">
<a class="wordmark" href="/">Lyric<span>Like</span></a>
<a class="header-link" href="/">Open the editor</a>
</div></header>`;
}

function renderCallToAction() {
  return `<aside class="cta">
<p>LyricLike counts syllables and labels your rhyme scheme as you type. Free, no sign-up.</p>
<a class="cta-button" href="/">Open the lyric editor</a>
</aside>`;
}

// A plain form, since the pages carry no script: it opens the editor on the
// typed word, where every word has rhymes, not only the ones with a page.
export function renderWordSearch() {
  return `<form class="word-search" action="/" method="get" role="search">
<input class="word-search-input" type="search" name="${EDITOR_WORD_PARAM}" aria-label="${SEARCH_LABEL}" placeholder="${SEARCH_LABEL}" required pattern="${SEARCH_WORD_PATTERN}" title="One word, letters only" maxlength="${SEARCH_WORD_MAX_LENGTH}" autocomplete="off" autocapitalize="none" spellcheck="false">
<button class="cta-button" type="submit">Find rhymes</button>
</form>`;
}

// Opens the editor with this word's rhymes already beside a blank page, so
// the reader carries on from where they are rather than starting over.
export function editorLinkFor(word) {
  return `/?${EDITOR_WORD_PARAM}=${encodeURIComponent(word)}`;
}

function renderWordCallToAction(word) {
  return `<aside class="cta">
<p>Write your lyrics next to every rhyme for ${quoted(word)}. LyricLike counts syllables and labels your rhyme scheme as you type. Free, no sign-up.</p>
<a class="cta-button" href="${editorLinkFor(word)}">Write with these rhymes</a>
</aside>`;
}

function renderFooter({ withMeanings }) {
  const meanings = withMeanings
    ? '\nMeanings from <a href="https://wordnet.princeton.edu/">WordNet</a>, © Princeton University.'
    : '';
  return `<footer class="site-footer">
<p>Pronunciations from the <a href="https://github.com/cmusphinx/cmudict">CMU Pronouncing Dictionary</a>.${meanings}</p>
</footer>`;
}

function renderDocument(head, main, { withMeanings = false } = {}) {
  return `${renderHead(head)}
<body class="has-toc">
${renderSiteHeader()}
<main class="page rhymes">
${main}
</main>
${renderFooter({ withMeanings })}
</body>
</html>
`;
}

// The list of topics, named exactly as their headings are. It sits beside the
// text in a wide window and under the intro in a narrow one.
function renderToc(topics, extra = '') {
  const links = topics.map(({ id, heading }) => `<li><a href="#${id}">${escapeHtml(heading)}</a></li>`);
  return `<nav class="toc" aria-labelledby="toc-title">
<p class="toc-title" id="toc-title">On this page</p>
<ul>${links.join('')}</ul>${extra}
</nav>`;
}

function renderWordLinks(words) {
  const links = words.map((word) => `<li><a href="${rhymePagePath(word)}">${escapeHtml(word)}</a></li>`);
  return `<ul class="word-list">${links.join('')}</ul>`;
}

// ── Rhyme page ──

function renderWordItem({ word }, pageWords) {
  const label = escapeHtml(word);
  if (!pageWords.has(word)) return `<li>${label}</li>`;
  return `<li><a href="${rhymePagePath(word)}">${label}</a></li>`;
}

function renderSyllableGroup(group, typeKey, pageWords) {
  const label = group.syllables === 1 ? '1 syllable' : `${group.syllables} syllables`;
  const items = group.words.map((entry) => renderWordItem(entry, pageWords)).join('');
  return `<div class="syllable-group">
<h3>${label}</h3>
<ul class="word-list color-${typeKey}">${items}</ul>
</div>`;
}

// One word on its own needs no count.
function renderSectionTotal({ total, shownCount }, word) {
  if (total === 1) return '';
  if (total <= shownCount) return `\n<p class="total">${total.toLocaleString('en-US')} in all.</p>`;
  return `\n<p class="total">Showing ${shownCount} of ${total.toLocaleString('en-US')}. <a href="${editorLinkFor(word)}">See them all in the editor</a>.</p>`;
}

function sectionTopic(section) {
  return { id: `${section.key}-rhymes`, heading: `${section.name} rhymes` };
}

function renderSection(section, pageWords, word) {
  const { id, heading } = sectionTopic(section);
  const groups = section.groups.map((group) => renderSyllableGroup(group, section.key, pageWords));
  return `<section id="${id}">
<h2>${heading}</h2>
<p class="type-desc">${escapeHtml(section.desc)}</p>
${groups.join('\n')}${renderSectionTotal(section, word)}
</section>`;
}

function renderSummarySentence(model) {
  const { summary, word } = model;
  const examples = joinWithAnd(summary.examples.map(escapeHtml));
  if (summary.kind === 'perfect' && summary.total === 1) {
    return `The only perfect rhyme for ${quoted(word)} is ${examples}.`;
  }
  if (summary.kind === 'perfect') return `The best perfect rhymes for ${quoted(word)} are ${examples}.`;
  const noPerfect = `${quoted(capitalize(word))} has no perfect rhymes in the CMU Pronouncing Dictionary.`;
  if (summary.kind === 'near') return `${noPerfect} The closest near rhymes are ${examples}.`;
  return `${noPerfect} Words that share its vowel or ending sound include ${examples}.`;
}

// The pronunciation is the word's own, so this line differs even between
// two pages whose rhyme lists are the same.
function renderSyllableFact(model) {
  const subject = `${quoted(capitalize(model.word))} <span class="ipa">/${model.ipa}/</span>`;
  if (model.syllables === 1) return `${subject} has one syllable.`;
  const ordinal = ORDINALS[model.stressedSyllable - 1] || `number ${model.stressedSyllable}`;
  return `${subject} has ${model.syllables} syllables, stressed on the ${ordinal}.`;
}

function renderSense({ pos, definition, example }) {
  const shown = example ? ` <q class="example">${escapeHtml(example)}</q>` : '';
  return `<li><span class="pos">${pos}</span> <span>${escapeHtml(definition)}.${shown}</span></li>`;
}

function meaningHeading(word) {
  return `What ${word} means`;
}

function renderMeaning(model) {
  const { meaning, word } = model;
  if (!meaning) return '';
  const form = meaning.base
    ? `\n<p class="meaning-base">${quoted(capitalize(word))} is a form of ${quoted(meaning.base)}.</p>`
    : '';
  return `<section id="${MEANING_ID}">
<h2>${escapeHtml(meaningHeading(word))}</h2>${form}
<ul class="sense-list">${meaning.senses.map(renderSense).join('')}</ul>
</section>`;
}

function renderRelated(related) {
  return `<section id="${RELATED_ID}">
<h2>${RELATED_HEADING}</h2>
${renderWordLinks(related)}
</section>`;
}

function rhymePageTopics(model) {
  return [
    ...(model.meaning ? [{ id: MEANING_ID, heading: meaningHeading(model.word) }] : []),
    ...model.sections.map(sectionTopic),
    { id: RELATED_ID, heading: RELATED_HEADING }
  ];
}

// Counts the words the page lists, not every match: "7,005 words" reads as a
// raw dump in a search result, and most of those are loose sound matches.
function countShownRhymes(model) {
  return model.sections.reduce((sum, section) => sum + section.shownCount, 0);
}

// Most searchers type "what rhymes with..." or "words that rhyme with...",
// and a result that shows real rhymes up front gets the click.
function describeExamples(summary, exampleCount) {
  const examples = joinWithAnd(summary.examples.slice(0, exampleCount));
  if (summary.kind === 'perfect') return ` ${capitalize(examples)}.`;
  const label = summary.kind === 'near' ? 'Closest' : 'Nearest sounds';
  return ` No perfect rhymes. ${label}: ${examples}.`;
}

function buildRhymeDescription(model, exampleCount) {
  const count = countShownRhymes(model).toLocaleString('en-US');
  const examples = exampleCount === 0 ? '' : describeExamples(model.summary, exampleCount);
  return `What rhymes with ${model.word}?${examples} See all ${count} rhymes for songs and poems, sorted by syllable count.`;
}

// Long example words can push past the limit, so drop examples until it fits.
export function describeRhymePage(model) {
  for (let exampleCount = MAX_DESCRIPTION_EXAMPLES; exampleCount > 0; exampleCount--) {
    const description = buildRhymeDescription(model, exampleCount);
    if (description.length <= MAX_DESCRIPTION_LENGTH) return description;
  }
  return buildRhymeDescription(model, 0);
}

// Matches the visible breadcrumb, so search results can show the same trail.
function rhymeBreadcrumb(word) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Rhyming dictionary', item: SITE_ORIGIN + RHYMES_PATH },
      { '@type': 'ListItem', position: 2, name: word, item: SITE_ORIGIN + rhymePagePath(word) }
    ]
  };
}

export function renderRhymePage(model, pageWords) {
  const head = {
    title: `Words That Rhyme With ${capitalize(model.word)} | ${SITE_NAME}`,
    description: describeRhymePage(model),
    path: rhymePagePath(model.word),
    structuredData: rhymeBreadcrumb(model.word)
  };
  const main = `<nav class="breadcrumb"><a href="${RHYMES_PATH}">Rhyming dictionary</a> › ${escapeHtml(model.word)}</nav>
<h1>Words that rhyme with ${escapeHtml(model.word)}</h1>
<p class="answer">${renderSummarySentence(model)}</p>
<p class="fact">${renderSyllableFact(model)}</p>
${renderWordSearch()}
${renderToc(rhymePageTopics(model))}
${renderMeaning(model)}
${renderWordCallToAction(model.word)}
${model.sections.map((section) => renderSection(section, pageWords, model.word)).join('\n')}
${renderRelated(model.related)}`;
  return renderDocument(head, main, { withMeanings: Boolean(model.meaning) });
}

// ── Hub page ──

function groupByInitial(words) {
  const groups = new Map();
  for (const word of [...words].sort()) {
    const initial = word.charAt(0);
    if (!groups.has(initial)) groups.set(initial, []);
    groups.get(initial).push(word);
  }
  return [...groups];
}

function renderInitialSection([initial, words]) {
  return `<section id="letter-${initial}">
<h2>${initial.toUpperCase()}</h2>
${renderWordLinks(words)}
</section>`;
}

// These words go first so a crawler meets them before the 5,000-word list.
function renderFeatured(featuredWords) {
  if (featuredWords.length === 0) return '';
  return `<section id="${FEATURED_ID}">
<h2>${FEATURED_HEADING}</h2>
${renderWordLinks(featuredWords)}
</section>
`;
}

export function renderHubPage(pageWordList, featuredWords = []) {
  const groups = groupByInitial(pageWordList);
  const jumpLinks = groups.map(([initial]) => `<a href="#letter-${initial}">${initial.toUpperCase()}</a>`);
  const topics = featuredWords.length > 0 ? [{ id: FEATURED_ID, heading: FEATURED_HEADING }] : [];
  const letters = `\n<div class="letter-jump">${jumpLinks.join(' ')}</div>`;
  const head = {
    title: `Rhyming Dictionary for Songwriters | ${SITE_NAME}`,
    description: `Rhymes for ${pageWordList.length.toLocaleString('en-US')} common words and the ones people look up most, from perfect rhymes to near rhymes, sorted by syllable count.`,
    path: RHYMES_PATH
  };
  const main = `<h1>Rhyming dictionary</h1>
<p class="answer">Rhymes for common words and the ones people look up most, matched by sound rather than spelling: perfect rhymes, near rhymes and slant rhymes, with syllable counts.</p>
${renderWordSearch()}
${renderToc(topics, letters)}
${renderCallToAction()}
${renderFeatured(featuredWords)}${groups.map(renderInitialSection).join('\n')}`;
  return renderDocument(head, main);
}

// ── Sitemap ──

// Hand-written pages. The build rewrites sitemap.xml from scratch, so a page
// added to that file by hand and not here is dropped on the next build.
const HAND_WRITTEN_PATHS = [
  '/guide/',
  ...COMPARE_PAGES.map(comparePath),
  '/privacy/',
  '/delete-account/'
];
// Served by the other worker, so no file in this repo backs it.
const PLANS_PATH = '/pricing'; // word-check: allow

export function sitemapPaths(rhymePaths) {
  return ['/', ...HAND_WRITTEN_PATHS, PLANS_PATH, RHYMES_PATH, ...rhymePaths];
}

export function renderSitemap(paths) {
  const entries = paths.map((path) => `  <url>\n    <loc>${SITE_ORIGIN}${path}</loc>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>
`;
}
