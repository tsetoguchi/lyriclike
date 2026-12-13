// For the browser checks: answers a site's own requests from files in a
// folder, so a branch can be checked with no server running. Anything not
// there (the API, sign-in) goes on to the network.
//
//   await serveFromRoot(context, 'https://lyriclike.com/', '.');
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain',
};

// context is a Playwright BrowserContext or Page.
export async function serveFromRoot(context, siteUrl, root) {
  await context.route(`${new URL(siteUrl).origin}/**`, async route => {
    const { pathname } = new URL(route.request().url());
    const path = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    try {
      const body = await readFile(join(resolve(root), decodeURIComponent(path)));
      await route.fulfill({ body, contentType: TYPES[extname(path)] || 'application/octet-stream' });
    } catch {
      await route.continue();
    }
  });
}
