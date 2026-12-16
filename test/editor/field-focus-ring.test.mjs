// Fields draw their focus ring as an outline. As a box-shadow, the email
// field focused while the log in popup grew open held that frame ~120ms.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('field focus ring', () => {
  for (const selector of ['.modal-input:focus', '.field-with-action:has(> .modal-input:focus)']) {
    it(`${selector} is an outline`, () => {
      const at = css.indexOf('\n' + selector + ' {');
      assert.ok(at >= 0, selector + ' rule missing');
      const rule = css.slice(at, css.indexOf('}', at));
      assert.match(rule, /outline: 2px solid var\(--border-focus\);/);
      assert.doesNotMatch(rule, /--accent/, "a chosen field is grey, not amber (owner asked)");
      assert.doesNotMatch(rule, /box-shadow/);
    });
  }

  it('the field no longer fades a shadow', () => {
    const at = css.indexOf('\n.modal-input {');
    const rule = css.slice(at, css.indexOf('}', at));
    assert.doesNotMatch(rule, /transition:[^;]*box-shadow/);
  });
});
