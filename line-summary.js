// The margins' marks for one line, as a sentence a screen reader can say.
// The syllable and rhyme margins are drawn for the eye and hidden from
// screen readers (index.html), so app.js speaks them through #line-summary.
// A separate file so its test can load it without the page.
(function defineLineSummary(root) {
  'use strict';

  // "Line 2: 8 syllables, rhyme A". A mark the writer switched off is left
  // out; a blank line, or a line with both marks off, says nothing.
  // syllables is 0 for a line in brackets, which the count skips.
  function describeLine({ lineNumber, syllables, letter, blank = false, syllablesShown, lettersShown }) {
    if (blank || (!syllablesShown && !lettersShown)) return '';
    if (syllablesShown && syllables === 0) return `Line ${lineNumber}: not counted`;
    const parts = [];
    if (syllablesShown) parts.push(`${syllables} ${syllables === 1 ? 'syllable' : 'syllables'}`);
    if (lettersShown) parts.push(letter ? `rhyme ${letter}` : 'no rhyme yet');
    return `Line ${lineNumber}: ${parts.join(', ')}`;
  }

  const lineSummary = { describeLine };

  if (typeof module === 'object' && module.exports) {
    module.exports = lineSummary;
  } else {
    root.LineSummary = lineSummary;
  }
})(this);
