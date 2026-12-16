// Two checks axe failed on the desktop pass: the rhyming dictionary's
// letter links were 11px wide, and signed in the page had no h1.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('rhyming dictionary letter links', () => {
  it('are at least 24px to hit', () => {
    const rule = read('tools/rhymes/page.css').match(/\n\.letter-jump a \{([^}]*)\}/);
    assert.ok(rule, '.letter-jump a rule is missing');
    assert.match(rule[1], /min-width: var\(--space-(6|8)\);/);
    assert.match(rule[1], /min-height: var\(--space-(6|8)\);/);
  });

  it('the served stylesheet is the built copy of the source', () => {
    assert.equal(read('rhymes/rhymes.css'), read('tools/rhymes/page.css'));
  });
});

describe('signed-in page heading', () => {
  const styles = read('styles.css');

  it('moves the header off screen rather than removing it', () => {
    const rule = styles.match(/\n {2}body\.signed-in header \{([^}]*)\}/g)
      .find((r) => r.includes('clip-path'));
    assert.ok(rule, 'signed-in header should be clipped off screen');
    assert.doesNotMatch(rule, /display: none/);
  });

  it('hides the wordmark link so Tab cannot land on it', () => {
    assert.match(styles, /body\.signed-in header h1 a \{\s*visibility: hidden;/);
  });
});
