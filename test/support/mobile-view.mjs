// Runs the page's own mobile-view.js in a test's context, as index.html loads
// it before every script that asks whether the page shows its phone layout.
// It asks the context's window.matchMedia, so a test's stub decides.

import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../mobile-view.js', import.meta.url), 'utf8');

export function loadMobileView(context) {
  if (!vm.isContext(context)) vm.createContext(context);
  vm.runInContext(SOURCE, context, { filename: 'mobile-view.js' });
}
