// The checks on what an extension passes to the page slots. They touch no
// page, so Node can run them.
//
//   node --test test/editor/slot-inputs.test.mjs

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import slotInputs from '../../slot-inputs.js';

const {
  readAction,
  readWords,
  readPreview,
  readNote,
  readPanelTab,
  readPlacedWord,
  previewLines,
  MAX_LABEL_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_BODY_LENGTH,
  MAX_TAG_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_WORD_LENGTH,
  LINE_MARKS,
} = slotInputs;

const ICON = '<svg viewBox="0 0 1 1"></svg>';

describe('constants', () => {
  it('has the agreed limits', () => {
    assert.equal(MAX_LABEL_LENGTH, 40);
    assert.equal(MAX_TITLE_LENGTH, 300);
    assert.equal(MAX_BODY_LENGTH, 500000);
    assert.equal(MAX_TAG_LENGTH, 64);
    assert.equal(MAX_NOTE_LENGTH, 200);
    assert.deepEqual(LINE_MARKS, ['added', 'removed']);
  });
});

describe('readAction', () => {
  const onClick = () => {};

  it('returns a good action', () => {
    const action = { label: 'Open', icon: ICON, onClick };
    assert.deepEqual(readAction(action), { label: 'Open', icon: ICON, onClick });
  });

  it('refuses a bad label', () => {
    assert.equal(readAction({ label: '', icon: ICON, onClick }), null);
    assert.equal(readAction({ label: 'x'.repeat(41), icon: ICON, onClick }), null);
    assert.equal(readAction({ label: 5, icon: ICON, onClick }), null);
  });

  it('refuses a label that is only spaces', () => {
    assert.equal(readAction({ label: '   ', icon: ICON, onClick }), null);
    assert.equal(readAction({ label: '\t\n', icon: ICON, onClick }), null);
  });

  it('accepts a label of exactly 40 characters', () => {
    assert.notEqual(readAction({ label: 'x'.repeat(40), icon: ICON, onClick }), null);
  });

  it('refuses an icon that is not svg', () => {
    assert.equal(readAction({ label: 'Open', icon: '<img src=x>', onClick }), null);
  });

  it('refuses a missing onClick', () => {
    assert.equal(readAction({ label: 'Open', icon: ICON }), null);
  });

  it('refuses null and a string', () => {
    assert.equal(readAction(null), null);
    assert.equal(readAction('Open'), null);
  });
});

describe('readWords', () => {
  it('gives a null tag when none is passed', () => {
    assert.deepEqual(readWords({ title: 'T', body: 'b' }), {
      title: 'T',
      body: 'b',
      tag: null,
    });
  });

  it('keeps a good tag', () => {
    assert.equal(readWords({ title: 'T', body: 'b', tag: 'x' }).tag, 'x');
  });

  it('refuses a long tag, a bad body, and a long title', () => {
    assert.equal(readWords({ title: 'T', body: 'b', tag: 'x'.repeat(65) }), null);
    assert.equal(readWords({ title: 'T', body: 5 }), null);
    assert.equal(readWords({ title: 'T', body: 'x'.repeat(MAX_BODY_LENGTH + 1) }), null);
    assert.equal(readWords({ title: 'x'.repeat(301), body: 'b' }), null);
  });

  it('refuses null', () => {
    assert.equal(readWords(null), null);
  });
});

describe('previewLines', () => {
  it('pairs each line with its mark', () => {
    assert.deepEqual(previewLines('a\nb\nc', ['added', 'removed', null]), [
      { text: 'a', mark: 'added', isCounted: true },
      { text: 'b', mark: 'removed', isCounted: false },
      { text: 'c', mark: null, isCounted: true },
    ]);
  });

  it('has no marks when none are passed', () => {
    assert.deepEqual(previewLines('a\nb'), [
      { text: 'a', mark: null, isCounted: true },
      { text: 'b', mark: null, isCounted: true },
    ]);
  });
});

describe('readPreview', () => {
  it('returns title, lines and no bar for a good call', () => {
    assert.deepEqual(readPreview({ title: 'T', body: 'a\nb' }), {
      title: 'T',
      lines: previewLines('a\nb'),
      bar: null,
    });
  });

  it('refuses lineMarks of the wrong length', () => {
    assert.equal(readPreview({ title: 'T', body: 'a\nb', lineMarks: [null] }), null);
  });

  it('refuses an unknown mark', () => {
    const lineMarks = ['changed', null];
    assert.equal(readPreview({ title: 'T', body: 'a\nb', lineMarks }), null);
  });

  it('refuses a bar that is not an element', () => {
    assert.equal(readPreview({ title: 'T', body: 'a', bar: {} }), null);
  });

  it('refuses null', () => {
    assert.equal(readPreview(null), null);
  });
});

describe('readNote', () => {
  it('returns a good note', () => {
    assert.equal(readNote('A note.'), 'A note.');
  });

  it('returns an empty string, which removes the note', () => {
    assert.equal(readNote(''), '');
  });

  it('accepts a note of the longest length', () => {
    assert.equal(readNote('a'.repeat(MAX_NOTE_LENGTH)).length, MAX_NOTE_LENGTH);
  });

  it('refuses a note one character too long', () => {
    assert.equal(readNote('a'.repeat(MAX_NOTE_LENGTH + 1)), null);
  });

  it('refuses a number', () => {
    assert.equal(readNote(5), null);
  });

  it('refuses null', () => {
    assert.equal(readNote(null), null);
  });
});

describe('readPanelTab', () => {
  const onOpen = () => {};

  it('takes a label and an onOpen', () => {
    assert.deepEqual(readPanelTab({ label: 'More', onOpen }),
      { label: 'More', onOpen, onClose: null });
  });

  it('keeps an onClose that is a function', () => {
    const onClose = () => {};
    assert.equal(readPanelTab({ label: 'More', onOpen, onClose }).onClose, onClose);
  });

  it('refuses a blank label', () => {
    assert.equal(readPanelTab({ label: ' ', onOpen }), null);
  });

  it('refuses a label one character too long', () => {
    const label = 'x'.repeat(MAX_LABEL_LENGTH + 1);
    assert.equal(readPanelTab({ label, onOpen }), null);
  });

  it('refuses a tab with no onOpen', () => {
    assert.equal(readPanelTab({ label: 'More' }), null);
  });

  it('refuses an onClose that is not a function', () => {
    assert.equal(readPanelTab({ label: 'More', onOpen, onClose: 'no' }), null);
  });

  it('refuses null', () => {
    assert.equal(readPanelTab(null), null);
  });
});

describe('readPlacedWord', () => {
  it('has the agreed limit', () => {
    assert.equal(MAX_WORD_LENGTH, 64);
  });

  it('trims and returns a word', () => {
    assert.equal(readPlacedWord(' gloomy '), 'gloomy');
  });

  it('accepts a word of the longest length', () => {
    assert.equal(readPlacedWord('x'.repeat(MAX_WORD_LENGTH)).length, MAX_WORD_LENGTH);
  });

  it('refuses what is not one short word', () => {
    const tooLong = 'x'.repeat(MAX_WORD_LENGTH + 1);
    for (const bad of [null, 7, '', '   ', 'two\nlines', tooLong]) {
      assert.equal(readPlacedWord(bad), null, String(bad));
    }
  });
});
