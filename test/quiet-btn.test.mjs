// The quiet button: a grey icon and word that sits beside content
// without a fill or border of its own. These check styles.css keeps it to
// the colors the rest of the page already uses.
//
//   node --test test/quiet-btn.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const COMMENT = /\/\*[\s\S]*?\*\//g;
const CSS = readFileSync(new URL('../styles.css', import.meta.url), 'utf8').replace(COMMENT, '');
const TOKENS = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');

// Every rule whose selector names .quiet-btn, as { selector, body }.
function quietRules() {
  const rules = [];
  const pattern = /([^{}]*\.quiet-btn[^{}]*)\{([^}]*)\}/g;
  for (const match of CSS.matchAll(pattern)) {
    rules.push({ selector: match[1].trim(), body: match[2] });
  }
  return rules;
}

function ruleFor(selector) {
  return quietRules().find(rule => rule.selector.split(',').map(s => s.trim()).includes(selector));
}

function tokenValue(name) {
  const match = TOKENS.match(new RegExp(`${name}:\\s*([^;]+);`));
  return match && match[1].trim();
}

describe('.quiet-btn', () => {
  it('is grey and borderless at rest', () => {
    const base = ruleFor('.quiet-btn');
    assert.ok(base, 'no .quiet-btn rule');
    assert.match(base.body, /color:\s*var\(--ink-faded\)/);
    assert.match(base.body, /border:\s*(0|none)/);
    assert.match(base.body, /background:\s*(transparent|none)/);
    assert.match(base.body, /border-radius:\s*var\(--radius-sm\)/);
  });

  // The same size as the buttons in the bar under the lyrics.
  it('is the size of the bar buttons', () => {
    const base = ruleFor('.quiet-btn');
    assert.match(base.body, /min-height:\s*var\(--bar-button-height\)/);
    assert.match(base.body, /padding:\s*0 var\(--space-3\)/);
    assert.match(base.body, /font-size:\s*var\(--bar-text\)/);
    assert.match(base.body, /font-weight:\s*var\(--weight-semibold\)/);
  });

  it('turns white with a wash on hover', () => {
    const hover = ruleFor('.quiet-btn:hover');
    assert.ok(hover, 'no hover rule');
    assert.match(hover.body, /color:\s*var\(--ink\)/);
    assert.match(hover.body, /background:\s*var\(--ink-wash\)/);
  });

  it('shows on with the stronger wash', () => {
    const on = ruleFor('.quiet-btn.active');
    assert.ok(on, 'no .active rule');
    assert.ok(on.selector.includes('.quiet-btn[aria-pressed="true"]'), 'aria-pressed not in the same rule');
    assert.match(on.body, /color:\s*var\(--ink\)/);
    assert.match(on.body, /background:\s*var\(--ink-wash-strong\)/);
  });

  it('sizes its icon at 16px', () => {
    const icon = ruleFor('.quiet-btn svg');
    assert.ok(icon, 'no svg rule');
    const width = icon.body.match(/width:\s*var\((--[\w-]+)\)/);
    const height = icon.body.match(/height:\s*var\((--[\w-]+)\)/);
    assert.ok(width && height, 'icon size not from a token');
    assert.equal(tokenValue(width[1]), '16px');
    assert.equal(tokenValue(height[1]), '16px');
  });

  // The page-wide :focus-visible draws the amber ring; nothing here may hide it.
  it('keeps the focus ring', () => {
    for (const rule of quietRules()) {
      assert.doesNotMatch(rule.body, /outline\s*:/, rule.selector);
    }
  });

  it('uses none of the slate fills', () => {
    for (const rule of quietRules()) {
      assert.doesNotMatch(rule.body, /--switch-fill|--bar-chip/, rule.selector);
    }
  });
});
