// TEMPORARY: records real iPhone touches as test fixtures for the swipe
// tuning. Serves the site from this repo on the local network and, only when
// the page is opened with ?touchlog, adds touch-log.js to it. Each touch the
// phone sends is saved to test/fixtures/swipe-feel/[<who>-]<name>-<take>.json.
//
//   node tools/touch-log/server.mjs [--extension path/to/script.js]
//   then on the iPhone, in Safari:
//   http://<this PC's address>:8787/?touchlog=accidents&who=<name>
//
// --extension is the site's extension script, the one that draws the
// versions list; with it the server answers as if signed out, with made-up
// versions, so ?touchlog=versions has a list and old versions to scroll.
//
// Delete this folder once the fixtures are in.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8787;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURES = join(ROOT, 'test', 'fixtures', 'swipe-feel');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.txt': 'text/plain',
};
const args = process.argv.slice(2);
const extensionPath = args.includes('--extension') ? resolve(args[args.indexOf('--extension') + 1]) : null;
const EXTENSION_URL = '/touch-log-extension.js';

// Enough versions, and lines in each, that both scroll.
const now = Date.now();
const VERSIONS = Array.from({ length: 30 }, (_, i) => ({
  id: `v${i}`, name: '', saved_at: new Date(now - i * 5 * 3600e3).toISOString(),
  snippet: `line ${i} of the song`, writers: [], can_delete: true,
}));
const OLD_BODY = Array.from({ length: 12 }, () => [
  'Streetlights hum a tune I used to know', 'Every window glowing soft and low',
  'I keep your name folded in my coat', 'Like a letter that I never wrote', '',
].join('\n')).join('\n');

function sendJson(response, body, status = 200) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

// Signed out, the site still loads its extension; the versions list asks
// only for the versions and, for an old one, its words.
function answerApi(url, response) {
  if (url.pathname === '/api/me') return sendJson(response, { extension_script_url: EXTENSION_URL }, 401);
  if (url.pathname.startsWith('/api/history/')) {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length > 3) return sendJson(response, { title: 'Old', body: OLD_BODY });
    return sendJson(response, { versions: VERSIONS, can_edit: true });
  }
  return false;
}

function saveSwipe(request, response) {
  let body = '';
  request.on('data', chunk => { body += chunk; });
  request.on('end', () => {
    const swipe = JSON.parse(body);
    const name = String(swipe.name).replace(/[^a-z0-9-]/gi, '');
    const who = String(swipe.who || '').replace(/[^a-z0-9]/gi, '');
    mkdirSync(FIXTURES, { recursive: true });
    const file = `${who ? `${who}-` : ''}${name}-${Number(swipe.take) || 1}.json`;
    writeFileSync(join(FIXTURES, file), `${JSON.stringify(swipe, null, 1)}\n`);
    const mark = swipe.result === swipe.meant ? 'ok  ' : 'MISS';
    console.log(`${mark} ${file}: ${swipe.start} -> ${swipe.result} (meant ${swipe.meant}), ${swipe.moves.length} moves`);
    response.writeHead(204).end();
  });
}

function serveFile(url, response) {
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (path === '' || path.endsWith('/') || path.endsWith('\\')) path = join(path, 'index.html');
  const file = join(ROOT, path);
  if (!file.startsWith(ROOT)) return response.writeHead(403).end();
  try {
    if (statSync(file).isDirectory()) return serveFile(new URL(`${url.pathname}/`, url), response);
    let content = readFileSync(file);
    if (url.searchParams.has('touchlog') && file.endsWith('index.html')) {
      content = content.toString().replace('</body>', '<script src="/tools/touch-log/touch-log.js"></script></body>');
    }
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
}

createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (request.method === 'POST' && url.pathname === '/touch-log') return saveSwipe(request, response);
  if (extensionPath && url.pathname === EXTENSION_URL) {
    response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    return response.end(readFileSync(extensionPath));
  }
  if (extensionPath && answerApi(url, response) !== false) return undefined;
  return serveFile(url, response);
}).listen(PORT, '0.0.0.0', () => {
  const addresses = Object.values(networkInterfaces()).flat()
    .filter(net => net && net.family === 'IPv4' && !net.internal).map(net => net.address);
  for (const address of addresses) console.log(`open on the iPhone: http://${address}:${PORT}/?touchlog=accidents&who=<name>`);
  if (!extensionPath) console.log('(no --extension: ?touchlog=versions will have no versions list)');
});
