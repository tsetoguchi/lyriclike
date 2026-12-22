// Runs the tests for one or more areas, or only the areas a change touches.
//
//   node tools/test-areas.mjs              areas touched since origin/main
//   node tools/test-areas.mjs rhymes live  those areas
//   node tools/test-areas.mjs all          every test
//   add --list to print the areas and files instead of running them,
//   --base <ref> to compare against another ref, --files a,b to name the
//   changed files yourself.
//
// The core area always runs. A test lives at test/<area>/<name>.test.mjs.
// To pick areas for a change, it reads every test and the files the test
// loads (imports, requires and quoted repo paths, through test/support and
// through the source files' own relative imports). A changed file that no
// test loads falls back to PATH_RULES, and failing that runs everything.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const AREAS = {
  core: 'repo-wide guards: script syntax, module order, hidden repo files, NOTICE',
  accounts: 'sign-in, sign-up, passwords, sessions, Apple and Google, the account button',
  server: 'functions/ outside sign-in: pages, sharing, limits, events, reminders',
  live: 'live co-editing: collab/ room, the live client, its bundle and deploy',
  rhymes: 'the rhyme engine and word lists',
  site: 'rhyme pages, sitemap, guide, privacy and other static pages, word check',
  gestures: 'swipes, springs, haptics and press states',
  phone: 'the iOS app shell, phone layout, glass, hub, quiet start',
  editor: 'the web app: notebook, panels, dialogs, bottom bar, motion, shortcuts',
};

// Changed files that never need a test.
const IGNORE = [/^plans\//, /^design_ideas\//, /^content\//, /^\.claude\//, /^\.superpowers\//,
  /\.md$/, /\.(png|jpe?g|gif|webp|mp4|mov)$/i, /^LICENSE$/];

// For changed files no test loads: path prefix → areas.
const PATH_RULES = [
  ['functions/', ['accounts', 'server']],
  ['migrations/', ['accounts', 'server', 'live']],
  ['collab/', ['live']],
  ['reminders/', ['server']],
  ['mobile/', ['phone']],
  ['tools/rhymes/', ['site']],
  ['rhymes/', ['site']],
  ['guide/', ['site']],
  ['compare/', ['site']],
  ['tools/compare/', ['site']],
  // Dev scripts and CI files no test loads: core is enough.
  ['tools/', ['core']],
  ['.github/', ['core']],
  ['.gitattributes', ['core']],
  ['.gitignore', ['core']],
];

// Files that load others by a list the scan can't read as quoted paths.
const LOADS_MORE = {
  // Every script index.html loads, in order.
  'test/support/app-scripts.mjs': () =>
    [...readFileSync(join(ROOT, 'index.html'), 'utf8').matchAll(/<script[^>]* src="([^"]+\.js)"/g)].map((m) => m[1]),
};

const rel = (p) => relative(ROOT, p).replaceAll('\\', '/');

export function testFiles() {
  const out = [];
  for (const area of readdirSync(join(ROOT, 'test'))) {
    const dir = join(ROOT, 'test', area);
    if (!statSync(dir).isDirectory() || area === 'support' || area === 'fixtures') continue;
    for (const f of readdirSync(dir)) if (f.endsWith('.test.mjs')) out.push(`test/${area}/${f}`);
  }
  return out.sort();
}

const QUOTED = /['"`]((?:\.\.?\/)[^'"`$\n]*|\.\.|[\w.\-]+(?:\/[\w.\-\[\]]+)*)(?:['"`]|\$\{)/g;

// Repo paths (files, or folders ending in /) that one file refers to.
function refsOf(file) {
  let src;
  try { src = readFileSync(file, 'utf8'); } catch { return []; }
  const out = new Set();
  for (const [, s] of src.matchAll(QUOTED)) {
    for (const cand of s.startsWith('.') ? [resolve(dirname(file), s)] : [join(ROOT, s), resolve(dirname(file), s)]) {
      if (!cand.startsWith(ROOT) || !existsSync(cand)) continue;
      const r = rel(cand);
      if (!r || r.startsWith('..')) continue;
      // A bare word like 'mobile' is a folder only by chance; '_headers' is a file.
      if (!/[./]/.test(s) && statSync(cand).isDirectory()) continue;
      out.add(statSync(cand).isDirectory() ? `${r}/` : r);
      break;
    }
  }
  return [...out];
}

// test file → every repo path it loads, directly or through what it loads.
export function testGraph() {
  const graph = {};
  for (const t of testFiles()) {
    const seen = new Set();
    const stack = [t];
    while (stack.length) {
      const cur = stack.pop();
      for (const r of [...refsOf(join(ROOT, cur)), ...(LOADS_MORE[cur]?.() ?? [])]) {
        if (seen.has(r)) continue;
        seen.add(r);
        const follow = /\.(m?js|cjs)$/.test(r) && !r.includes('node_modules/') && !r.startsWith('vendor/');
        if (follow) stack.push(r);
      }
    }
    graph[t] = [...seen];
  }
  return graph;
}

const areaOf = (testPath) => testPath.split('/')[1];

// Areas to run for a list of changed files. Returns { areas, why }.
export function pickAreas(changed, graph = testGraph()) {
  const all = Object.keys(AREAS);
  const picked = new Set(['core']);
  const why = [];
  const users = (file) => Object.keys(graph).filter((t) =>
    graph[t].some((r) => r === file || (r.endsWith('/') && file.startsWith(r))));
  for (const file of changed) {
    if (IGNORE.some((re) => re.test(file))) continue;
    const m = file.match(/^test\/([^/]+)\/[^/]+\.test\.mjs$/);
    if (m && AREAS[m[1]]) { picked.add(m[1]); why.push(`${file} → ${m[1]}`); continue; }
    const tests = users(file);
    if (tests.length) {
      const areas = [...new Set(tests.map(areaOf))];
      areas.forEach((a) => picked.add(a));
      why.push(`${file} → ${areas.join(', ')} (loaded by ${tests.length} test${tests.length > 1 ? 's' : ''})`);
      continue;
    }
    const rule = PATH_RULES.find(([prefix]) => file.startsWith(prefix));
    if (rule) { rule[1].forEach((a) => picked.add(a)); why.push(`${file} → ${rule[1].join(', ')} (path rule)`); continue; }
    why.push(`${file} → everything (${existsSync(join(ROOT, file)) ? 'no test loads it' : 'deleted, so the scan can\'t see who loaded it'}, no path rule)`);
    return { areas: all, why };
  }
  return { areas: all.filter((a) => picked.has(a)), why };
}

function changedFiles(base) {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  return [...new Set([
    ...git('diff', '--name-only', `${base}...HEAD`),
    ...git('diff', '--name-only', 'HEAD'),
    ...git('ls-files', '--others', '--exclude-standard'),
  ])];
}

function main(argv) {
  const list = argv.includes('--list');
  const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
  const base = opt('--base') || 'origin/main';
  const files = opt('--files');
  const named = argv.filter((a, i) => !a.startsWith('--') && !['--base', '--files'].includes(argv[i - 1]));

  let areas;
  if (named.includes('all')) areas = Object.keys(AREAS);
  else if (named.length) {
    const bad = named.filter((a) => !AREAS[a]);
    if (bad.length) { console.error(`Unknown area: ${bad.join(', ')}. Areas: ${Object.keys(AREAS).join(', ')}`); process.exit(2); }
    areas = ['core', ...named.filter((a) => a !== 'core')];
  } else {
    const changed = files ? files.split(',').filter(Boolean) : changedFiles(base);
    const picked = pickAreas(changed);
    areas = picked.areas;
    for (const line of picked.why) console.log(`  ${line}`);
  }
  const run = testFiles().filter((t) => areas.includes(areaOf(t)));
  console.log(`Areas: ${areas.join(', ')} (${run.length} test files)`);
  if (list) { run.forEach((t) => console.log(`  ${t}`)); return; }
  const res = spawnSync(process.execPath, ['--test', ...run], { cwd: ROOT, stdio: 'inherit' });
  process.exit(res.status ?? 1);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
