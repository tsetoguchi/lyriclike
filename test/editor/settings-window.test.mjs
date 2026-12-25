// The settings window (settings-window.js) and the phone's account page share
// one copy of each row. These guard the markup they share: a row the window
// doesn't name would vanish off phones, and a name with no row would stop
// the script.
//
//   node --test test/editor/settings-window.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const css = read('styles.css');
const windowAt = html.indexOf('<div id="settings-window"');
const phonePage = html.slice(html.indexOf('<div id="account-menu"'), windowAt);
const settingsWindow = html.slice(windowAt, html.indexOf('</header>', windowAt));
const taken = [...settingsWindow.matchAll(/data-settings-rows="([^"]+)"/g)].flatMap((m) => m[1].split(' '));

describe('the settings window', () => {
  it('takes only rows that are on the phone page, each once', () => {
    assert.equal(new Set(taken).size, taken.length);
    for (const id of taken) assert.equal(phonePage.split(`id="${id}"`).length, 2, id);
  });

  it('takes every row the phone page has', () => {
    const rows = [...phonePage.matchAll(/<button[^>]*class="account-menu-item[^>]*>/g)]
      .filter((m) => !m[0].includes('account-menu-phone-only'))
      .map((m) => m[0].match(/\bid="([^"]+)"/)[1]);
    assert.ok(rows.length >= 9, String(rows.length));
    for (const id of [...rows, 'account-page-who', 'account-menu-slot', 'account-legal-slot']) {
      assert.ok(taken.includes(id), `${id} would vanish off phones`);
    }
  });

  it('leaves out only the rhymes button\'s switch, which no computer has a use for', () => {
    const phoneOnly = [...phonePage.matchAll(/<button id="([^"]+)" class="account-menu-item account-menu-phone-only"/g)];
    assert.deepEqual(phoneOnly.map((m) => m[1]), ['rhymes-button-toggle-btn']);
    assert.match(css, /\n\.account-menu-item\.account-menu-phone-only,\n\.account-menu-footer \{\n  display: none;\n\}/);
  });

  it('pairs each section with its panel, and opens on one', () => {
    const tabs = [...settingsWindow.matchAll(/id="([^"]+)" role="tab" aria-controls="([^"]+)"/g)];
    assert.equal(tabs.length, 3);
    for (const [, tab, panel] of tabs) {
      assert.match(settingsWindow, new RegExp(`id="${panel}" role="tabpanel" aria-labelledby="${tab}"`));
    }
    assert.equal(settingsWindow.match(/aria-selected="true"/g).length, 1);
  });

  it('never shows on a phone, and has no lines of its own', () => {
    assert.match(css, /\n\.account-photo-change,\n\.settings-window \{\n  display: none;\n\}/);
    const rules = css.match(/\n {2}\.settings-[^{]*\{[^}]*\}/g);
    assert.ok(rules.length > 15, String(rules.length));
    for (const rule of rules) assert.doesNotMatch(rule, /border(-top|-bottom)?: (?!0)|gradient/, rule);
  });
});
