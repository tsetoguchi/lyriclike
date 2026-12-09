// The globals motion.js gives the page, read straight from tokens.css, for
// tests that run a script in a bare context with no styles to compute.

import { readFileSync } from 'node:fs';

const TOKENS = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');

function readMotionToken(token) {
  const match = TOKENS.match(new RegExp(`${token}:\\s*([^;]+);`));
  if (!match) throw new Error(`${token} is missing from tokens.css`);
  return match[1].trim();
}

export function readMotionMs(token) {
  const value = readMotionToken(token);
  const amount = parseFloat(value);
  return value.endsWith('ms') ? amount : amount * 1000;
}

export const motionGlobals = {
  readMotionMs,
  readMotionEase: readMotionToken,
  isMotionReduced: () => false,
};
