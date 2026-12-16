// A chosen field draws no ring at all: the owner asked that its edge not
// light up. Never as a box-shadow either: the email field focused while the
// log in popup grew open held that frame ~120ms.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function rule(selector) {
  const at = css.indexOf('\n' + selector + ' {');
  assert.ok(at >= 0, selector + ' rule missing');
  return css.slice(at, css.indexOf('}', at));
}

describe('field focus', () => {
  for (const selector of ['.modal-input:focus', '.field-with-action:has(> .modal-input:focus)', '.panel-field:focus-visible']) {
    it(`${selector} draws no ring`, () => {
      const body = rule(selector);
      assert.match(body, /outline: none;/);
      assert.doesNotMatch(body, /border-color|box-shadow|--accent/, 'a chosen field keeps its plain edge (owner asked)');
    });
  }

  it('the field no longer fades a shadow', () => {
    assert.doesNotMatch(rule('.modal-input'), /transition:[^;]*box-shadow/);
  });
});
