// The one layout behind every comparison page. The words are in pages.mjs.

import { COMPARE_PAGES, comparePath } from './pages.mjs';

const SITE_ORIGIN = 'https://lyriclike.com';

function escapeText(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function escapeAttribute(text) {
  return escapeText(text).replaceAll('"', '&quot;');
}

function renderRow([label, ours, theirs], oursClass) {
  return `<tr><th scope="row">${escapeText(label)}</th><td${oursClass}>${escapeText(ours)}</td><td>${escapeText(theirs)}</td></tr>`;
}

function renderSection({ heading, text }) {
  return `<section>
<h2>${escapeText(heading)}</h2>
<p>${escapeText(text)}</p>
</section>

`;
}

// One step needs no number.
function renderStepList(steps) {
  if (steps.length === 1) return `<p>${escapeText(steps[0])}</p>`;
  return `<ol>
${steps.map((step) => `<li>${escapeText(step)}</li>`).join('\n')}
</ol>`;
}

function renderSteps({ rival, steps }) {
  return `<section>
<h2>${escapeText(steps.heading)}</h2>
<div class="steps">
<div>
<h3>With ${rival}</h3>
${renderStepList(steps.rival)}
</div>
<div>
<h3>With LyricLike</h3>
${renderStepList(steps.ours)}
</div>
</div>
</section>

`;
}

function renderNotListedNote({ rival }) {
  return `\n<p class="updated">"Not listed" means ${rival}'s own site doesn't mention it, as of November 2026.</p>`;
}

function renderOtherPages(page) {
  return COMPARE_PAGES
    .filter((other) => other.slug !== page.slug)
    .map((other) => `<a href="${comparePath(other)}">LyricLike vs ${other.rival}</a>`)
    .join('\n');
}

export function renderComparePage(page) {
  const url = `${SITE_ORIGIN}${comparePath(page)}`;
  const rows = [
    ...page.wins.map((row) => renderRow(row, ' class="is-win"')),
    ...page.losses.map((row) => renderRow(row, '')),
  ];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="apple-itunes-app" content="app-id=6831974243">
<title>${escapeText(page.title)} | LyricLike</title>
<meta name="description" content="${escapeAttribute(page.description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="LyricLike">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${escapeAttribute(page.title)}">
<meta property="og:description" content="${escapeAttribute(page.shareDescription)}">
<meta property="og:image" content="https://lyriclike.com/assets/lyriclike.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Two lines of a song in LyricLike, with syllable counts and rhyme letters">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0a0d13">
<link rel="apple-touch-icon" href="/assets/icons/icon-v3-180.png">
<script src="/theme-boot.js"></script>
<link rel="stylesheet" href="/tokens.css">
<link rel="stylesheet" href="/rhymes/rhymes.css">
<script src="/analytics.js"></script>
</head>
<body class="compare-page">
<header class="site-header"><div class="site-header-inner">
<a class="wordmark" href="/">Lyric<span>Like</span></a>
<a class="header-link" href="/">Open the editor</a>
</div></header>
<main class="page guide manual">
<h1>${escapeText(page.title)}</h1>
<p class="lede">${escapeText(page.lede)}</p>

<section>
<h2>${escapeText(page.verse.heading)}</h2>
<p>${escapeText(page.verse.text)}</p>
<figure class="specimen">
<div class="specimen-verse">
<p class="specimen-line"><span class="specimen-count" aria-hidden="true">8</span><span class="specimen-text">I left the <span class="mark mark-1 is-slant">porch</span> <span class="mark mark-2 is-slant">light</span> on for <span class="mark mark-0 is-picked">you</span></span><span class="specimen-letter letter-a" aria-hidden="true">A</span></p>
<p class="specimen-line"><span class="specimen-count" aria-hidden="true">8</span><span class="specimen-text">The way I did the year <span class="mark mark-1 is-slant">before</span></span><span class="specimen-letter letter-b" aria-hidden="true">B</span></p>
<p class="specimen-line"><span class="specimen-count" aria-hidden="true">8</span><span class="specimen-text">The tea is cold, the <span class="mark mark-2 is-slant">sky</span> is <span class="mark mark-0">blue</span></span><span class="specimen-letter letter-a" aria-hidden="true">A</span></p>
<p class="specimen-line"><span class="specimen-count" aria-hidden="true">8</span><span class="specimen-text">And still I listen for the <span class="mark mark-1 is-slant">door</span></span><span class="specimen-letter letter-b" aria-hidden="true">B</span></p>
</div>
<figcaption>Numbers count syllables, letters show the rhyme scheme and colors mark rhymes inside the lines.</figcaption>
</figure>
</section>

${page.steps ? renderSteps(page) : ''}<section>
<h2>Side by side</h2>
<table class="versus">
<thead><tr><td></td><th scope="col">LyricLike</th><th scope="col">${page.rival}</th></tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>${page.hasNotListedNote ? renderNotListedNote(page) : ''}
</section>

${page.closing.map(renderSection).join('')}<aside class="cta">
<p>Paste in a verse to see its syllables and rhymes. Free, no sign-up.</p>
<a class="cta-button" href="/">Open the editor</a>
</aside>

</main>
<footer class="site-footer">
<p>
${renderOtherPages(page)}
</p>
<p>
<a href="/">LyricLike</a>
<a href="https://apps.apple.com/us/app/id6831974243">iPhone app</a>
<a href="/rhymes/">Rhyming dictionary</a>
<a href="/guide/">How it works</a>
<a href="/privacy/">Privacy</a>
</p>
</footer>
</body>
</html>
`;
}
