// The globals motion.js gives the page, read straight from tokens.css, for
// tests that run a script in a bare context with no styles to compute.

import { readFileSync } from 'node:fs';

const TOKENS = readFileSync(new URL('../../tokens.css', import.meta.url), 'utf8');

function readMotionToken(token) {
  const match = TOKENS.match(new RegExp(`${token}:\\s*([^;]+);`));
  if (!match) throw new Error(`${token} is missing from tokens.css`);
  // A token may name another, as the page's own styles resolve it.
  const value = match[1].trim();
  const alias = value.match(/^var\((--[\w-]+)\)$/);
  return alias ? readMotionToken(alias[1]) : value;
}

export function readMotionMs(token) {
  const value = readMotionToken(token);
  const amount = parseFloat(value);
  return value.endsWith('ms') ? amount : amount * 1000;
}

export function readMotionNumber(token) {
  const value = readMotionToken(token);
  const number = /\ds$/.test(value) ? readMotionMs(token) : parseFloat(value);
  if (!Number.isFinite(number)) throw new Error(`${token} is not a number in tokens.css`);
  return number;
}

export const motionGlobals = {
  readMotionMs,
  readMotionNumber,
  readMotionEase: readMotionToken,
  isMotionReduced: () => false,
};
