// Dialogs draw no shadow in dark mode: over the dark scrim it cannot be
// seen, and drawing it made the first open stutter (a 55ms frame).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tokens = read('tokens.css');
const dark = tokens.slice(tokens.indexOf(':root {'), tokens.indexOf(':root[data-theme="light"]'));
const light = tokens.slice(tokens.indexOf(':root[data-theme="light"]'));

describe('dialog shadow', () => {
  it('is none in dark mode and the panel shadow in light mode', () => {
    assert.match(dark, /--dialog-shadow: none;/);
    assert.match(light, /--dialog-shadow: var\(--panel-shadow\);/);
  });

  it('is what the dialogs use', () => {
    const rule = read('styles.css').match(/\n\.modal-panel \{([^}]*)\}/);
    assert.match(rule[1], /box-shadow: var\(--dialog-shadow\);/);
  });
});
