// TEMPORARY: records real iPhone swipes as test fixtures for the swipe feel.
// Serves the site from this repo on the local network and, only when the page
// is opened with ?touchlog, adds touch-log.js to it. Each swipe the phone
// sends is saved to test/fixtures/swipe-feel/<name>-<take>.json.
//
//   node tools/touch-log/server.mjs        then on the iPhone, in Safari:
//   http://<this PC's address>:8787/?touchlog
//
// Delete this folder once the fixtures are in.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 8787;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FIXTURES = join(ROOT, 'test', 'fixtures', 'swipe-feel');
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.txt': 'text/plain',
};

function saveSwipe(request, response) {
  let body = '';
  request.on('data', chunk => { body += chunk; });
  request.on('end', () => {
    const swipe = JSON.parse(body);
    const name = String(swipe.name).replace(/[^a-z0-9-]/gi, '');
    mkdirSync(FIXTURES, { recursive: true });
    const file = `${name}-${Number(swipe.take) || 1}.json`;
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
  return serveFile(url, response);
}).listen(PORT, '0.0.0.0', () => {
  const addresses = Object.values(networkInterfaces()).flat()
    .filter(net => net && net.family === 'IPv4' && !net.internal).map(net => net.address);
  for (const address of addresses) console.log(`open on the iPhone: http://${address}:${PORT}/?touchlog`);
});
