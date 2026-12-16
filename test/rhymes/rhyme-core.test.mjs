// Rhyme logic against a small hand-written dictionary, so every expected
// result can be checked by reading the phonemes below.
//
//   node --test "test/*.test.mjs"

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import rhymeCore from '../../rhyme-core.js';

const {
  RHYME_TYPES, buildRhymeIndex, classifyRhyme, computeRhymeScheme, countSyllables,
  countSyllablesForLine, createRhymeIndex, extractEndRhymePart, extractRhymePart,
  findRhymes, indexMoreWords, isRhymeIndexComplete, rankRhymeWords,
  getStressedSyllable, normalizeWord, groupRhymeMarks, tierRhymeWords, FUNCTION_WORDS,
  RHYME_SORT_ORDERS, isRhymeSortOrder, rhymeShuffleSeed, shuffleKey, sortRhymeEntries,
  OVERFLOW_FAMILY
} = rhymeCore;

const DICTIONARY = {
  bat: [['B', 'AE1', 'T']],
  cap: [['K', 'AE1', 'P']],
  cast: [['K', 'AE1', 'S', 'T']],
  cat: [['K', 'AE1', 'T']],
  caught: [['K', 'AO1', 'T']],
  cunning: [['K', 'AH1', 'N', 'IH0', 'NG']],
  cut: [['K', 'AH1', 'T']],
  ham: [['HH', 'AE1', 'M']],
  happy: [['HH', 'AE1', 'P', 'IY0']],
  hat: [['HH', 'AE1', 'T']],
  hmm: [['HH', 'M']],
  hot: [['HH', 'AA1', 'T']],
  hotel: [['HH', 'OW0', 'T', 'EH1', 'L']],
  log: [['L', 'AO1', 'G']],
  long: [['L', 'AO1', 'NG']],
  me: [['M', 'IY1']],
  running: [['R', 'AH1', 'N', 'IH0', 'NG']],
  sat: [['S', 'AE1', 'T']],
  sea: [['S', 'IY1']],
  the: [['DH', 'AH0']],
  to: [['T', 'UW1']],
  two: [['T', 'UW1']],
  yell: [['Y', 'EH1', 'L']],
  zat: [['Z', 'AE1', 'T']]
};

const INDEX = buildRhymeIndex(DICTIONARY);
const ENGLISH_WORDS = new Set(Object.keys(DICTIONARY).filter((word) => word !== 'zat'));
const BLOCKLIST = new Set(['bat']);
const FILTERS = { englishWords: ENGLISH_WORDS, blocklist: BLOCKLIST };

function classifyWords(targetWord, candidateWord) {
  return classifyRhyme(
    extractRhymePart(DICTIONARY[targetWord][0]),
    extractRhymePart(DICTIONARY[candidateWord][0])
  );
}

describe('extractRhymePart', () => {
  it('splits at the stressed vowel and drops stress marks', () => {
    assert.deepEqual(extractRhymePart(DICTIONARY.hotel[0]), {
      onset: ['HH', 'OW', 'T'], vowel: 'EH', coda: ['L']
    });
  });

  it('falls back to the last vowel when nothing carries primary stress', () => {
    assert.deepEqual(extractRhymePart(DICTIONARY.the[0]), {
      onset: ['DH'], vowel: 'AH', coda: []
    });
  });

  it('returns null when there is no vowel', () => {
    assert.equal(extractRhymePart(DICTIONARY.hmm[0]), null);
    assert.equal(extractRhymePart([]), null);
  });
});

describe('extractEndRhymePart', () => {
  it('returns the unstressed final syllable', () => {
    assert.deepEqual(extractEndRhymePart(DICTIONARY.happy[0]), {
      onset: ['HH', 'AE', 'P'], vowel: 'IY', coda: []
    });
  });

  it('returns null when the final syllable is the stressed one', () => {
    assert.equal(extractEndRhymePart(DICTIONARY.cat[0]), null);
  });
});

describe('classifyRhyme', () => {
  const cases = [
    ['cat', 'hat', 'perfect'],
    ['hat', 'cap', 'family'],
    ['cat', 'cast', 'additive'],
    ['cast', 'cat', 'subtractive'],
    ['cat', 'ham', 'assonance'],
    ['cat', 'cut', 'consonance'],
    // A shared opening sound rules out family, leaving only the vowel match.
    ['cat', 'cap', 'assonance'],
    ['hotel', 'yell', 'perfect'],
    // Cot-caught merger.
    ['hot', 'caught', 'perfect'],
    ['hot', 'log', 'family'],
    // Merged vowels need matching consonants; the vowel alone is not assonance.
    ['hot', 'long', null],
    // Identical sounds are the same word to the ear, not a rhyme.
    ['to', 'two', null]
  ];

  for (const [target, candidate, expected] of cases) {
    it(`${target} / ${candidate} is ${expected}`, () => {
      assert.equal(classifyWords(target, candidate), expected);
    });
  }

  it('returns null when either side has no rhyme part', () => {
    assert.equal(classifyRhyme(null, extractRhymePart(DICTIONARY.cat[0])), null);
  });
});

describe('the vowel before R in "year"', () => {
  const NEAR_WORDS = {
    year: ['Y', 'IH1', 'R'],
    here: ['HH', 'IY1', 'R'],
    weird: ['W', 'IH1', 'R', 'D'],
    sit: ['S', 'IH1', 'T'],
    mirror: ['M', 'IH1', 'R', 'ER0'],
    fifth: ['F', 'IH1', 'F', 'TH']
  };

  function classifyNear(target, candidate) {
    return classifyRhyme(
      extractRhymePart(NEAR_WORDS[target]),
      extractRhymePart(NEAR_WORDS[candidate])
    );
  }

  it('rhymes "year" with "here", though CMUdict spells them IH R and IY R', () => {
    assert.equal(classifyNear('year', 'here'), 'perfect');
  });

  it('keeps "year" from matching the "sit" vowel', () => {
    assert.equal(classifyNear('year', 'sit'), null);
    assert.equal(classifyNear('weird', 'sit'), null);
  });

  it('leaves "mirror" on plain IH, its R starting the next syllable', () => {
    assert.equal(extractRhymePart(NEAR_WORDS.mirror).vowel, 'IH');
    assert.equal(classifyNear('mirror', 'fifth'), 'assonance');
  });
});

describe('findRhymes', () => {
  it('groups rhymes by type, filtered and ranked', () => {
    assert.deepEqual(findRhymes(INDEX, 'cat', FILTERS), {
      perfect: ['hat', 'sat'],
      family: [],
      additive: ['cast'],
      subtractive: [],
      assonance: ['cap', 'ham', 'happy'],
      consonance: ['cut', 'hot', 'caught']
    });
  });

  it('ranks the words nearest the target first', () => {
    const results = findRhymes(INDEX, 'cat', FILTERS);
    // "cap" and "ham" are the target's own one syllable; "happy" has two.
    assert.deepEqual(results.assonance, ['cap', 'ham', 'happy']);
  });

  it('returns one list per rhyme type, in display order', () => {
    const results = findRhymes(INDEX, 'cat', FILTERS);
    assert.deepEqual(Object.keys(results), RHYME_TYPES.map(({ key }) => key));
  });

  it('finds merged-vowel rhymes from either side', () => {
    const results = findRhymes(INDEX, 'caught', FILTERS);
    assert.deepEqual(results.perfect, ['hot']);
    assert.deepEqual(results.family, ['log']);
  });

  it('skips the English filter when that list is not loaded yet', () => {
    const results = findRhymes(INDEX, 'cat', { englishWords: null, blocklist: BLOCKLIST });
    assert.deepEqual(results.perfect, ['hat', 'sat', 'zat']);
  });

  it('never lists a blocked word, even unfiltered', () => {
    const results = findRhymes(INDEX, 'cat', { englishWords: null, blocklist: BLOCKLIST });
    const listed = RHYME_TYPES.flatMap(({ key }) => results[key]);
    assert.equal(listed.includes('bat'), false);
  });

  it('gives no rhymes for a blocked word typed as the target', () => {
    assert.equal(findRhymes(INDEX, 'bat', FILTERS), null);
  });

  it('never lists the word itself', () => {
    const results = findRhymes(INDEX, 'cat', FILTERS);
    const listed = RHYME_TYPES.flatMap(({ key }) => results[key]);
    assert.equal(listed.includes('cat'), false);
  });

  it('returns null for words it cannot rhyme', () => {
    assert.equal(findRhymes(INDEX, 'zzyzx', FILTERS), null);
    assert.equal(findRhymes(INDEX, 'hmm', FILTERS), null);
    assert.equal(findRhymes(INDEX, '', FILTERS), null);
  });
});

describe('findRhymes with more than one reading', () => {
  const READINGS_INDEX = buildRhymeIndex({
    bed: [['B', 'EH1', 'D']],
    give: [['G', 'IH1', 'V']],
    live: [['L', 'AY1', 'V'], ['L', 'IH1', 'V']],
    need: [['N', 'IY1', 'D']],
    read: [['R', 'EH1', 'D'], ['R', 'IY1', 'D']],
    red: [['R', 'EH1', 'D']]
  });
  const UNFILTERED = { englishWords: null, blocklist: new Set() };

  it('rhymes every reading of the target', () => {
    const results = findRhymes(READINGS_INDEX, 'read', UNFILTERED);
    assert.deepEqual(results.perfect, ['bed', 'need']);
  });

  it('rhymes a candidate through any of its readings', () => {
    assert.deepEqual(findRhymes(READINGS_INDEX, 'give', UNFILTERED).perfect, ['live']);
  });

  it('never lists a word that sounds like one reading of the target', () => {
    const results = findRhymes(READINGS_INDEX, 'read', UNFILTERED);
    const listed = RHYME_TYPES.flatMap(({ key }) => results[key]);
    assert.equal(listed.includes('red'), false);
  });
});

describe('building the index a slice at a time', () => {
  const WORD_COUNT = Object.keys(DICTIONARY).length;
  const SLICE_WORDS = 5;
  const UNFILTERED = { englishWords: null, blocklist: new Set() };

  function indexInSlices() {
    const index = createRhymeIndex(DICTIONARY);
    while (!indexMoreWords(index, SLICE_WORDS));
    return index;
  }

  it('can read pronunciations before any word is indexed', () => {
    const index = createRhymeIndex(DICTIONARY);
    assert.equal(countSyllablesForLine(index, 'the happy cat'), 4);
    assert.equal(isRhymeIndexComplete(index), false);
  });

  it('says it is done only once every word is in', () => {
    const index = createRhymeIndex(DICTIONARY);
    assert.equal(indexMoreWords(index, WORD_COUNT - 1), false);
    assert.equal(indexMoreWords(index, 1), true);
    assert.equal(isRhymeIndexComplete(index), true);
  });

  it('ends with the same buckets as building it all at once', () => {
    const sliced = indexInSlices();
    assert.deepEqual(sliced.rhymeParts, INDEX.rhymeParts);
    assert.deepEqual(sliced.vowelBuckets, INDEX.vowelBuckets);
    assert.deepEqual(sliced.codaBuckets, INDEX.codaBuckets);
  });

  it('finishes a half-built index before searching it', () => {
    const index = createRhymeIndex(DICTIONARY);
    indexMoreWords(index, SLICE_WORDS);
    assert.deepEqual(findRhymes(index, 'cat', UNFILTERED), findRhymes(INDEX, 'cat', UNFILTERED));
    assert.equal(isRhymeIndexComplete(index), true);
  });

  it('finishes a half-built index before ranking against it', () => {
    const index = createRhymeIndex(DICTIONARY);
    const words = ['zat', 'cast', 'hat'];
    assert.deepEqual(rankRhymeWords(index, 'cat', words), rankRhymeWords(INDEX, 'cat', words));
  });
});

describe('tierRhymeWords', () => {
  // Positions as english-words.json would give them, commonest first.
  const RANKS = new Map([['pain', 700], ['wayne', 3100], ['slain', 12000], ['legerdemain', 46000]]);
  const NAMES = new Set(['wayne']);
  const WORDS = ['wayne', 'legerdemain', 'slain', 'pain', 'unknown'];

  it('puts common words first and names and rare words last', () => {
    assert.deepEqual(tierRhymeWords(WORDS, RANKS, NAMES), [
      { word: 'pain', tier: 'common' },
      { word: 'slain', tier: 'plain' },
      { word: 'wayne', tier: 'buried' },
      { word: 'legerdemain', tier: 'buried' },
      { word: 'unknown', tier: 'buried' }
    ]);
  });

  it('keeps the order it was given within a tier', () => {
    const tiered = tierRhymeWords(['slain', 'pain', 'drain'], new Map([['pain', 1], ['drain', 2]]), null);
    assert.deepEqual(tiered.map(({ word }) => word), ['pain', 'drain', 'slain']);
  });

  it('buries crude words and filler however common they are', () => {
    const ranks = new Map([['the', 1], ['uh', 2], ['fuck', 3], ['glove', 900]]);
    const tiered = tierRhymeWords(['the', 'uh', 'fuck', 'glove'], ranks, null, new Set(['fuck']));
    assert.deepEqual(tiered, [
      { word: 'glove', tier: 'common' },
      { word: 'the', tier: 'buried' },
      { word: 'uh', tier: 'buried' },
      { word: 'fuck', tier: 'buried' }
    ]);
  });

  it('changes nothing before the word lists have loaded', () => {
    assert.deepEqual(tierRhymeWords(WORDS, null, null).map(({ word }) => word), WORDS);
  });
});

describe('normalizeWord', () => {
  it('lowercases and keeps only letters and apostrophes', () => {
    assert.equal(normalizeWord('Heart!'), 'heart');
    assert.equal(normalizeWord("Runnin'"), "runnin'");
  });
});

describe('syllables', () => {
  it('counts and locates stress from the dictionary', () => {
    assert.equal(countSyllables(INDEX, 'hotel'), 2);
    assert.equal(getStressedSyllable(INDEX, 'hotel'), 2);
    assert.equal(getStressedSyllable(INDEX, 'happy'), 1);
  });

  it('totals a line', () => {
    assert.equal(countSyllablesForLine(INDEX, 'The happy cat'), 4);
  });

  it('leaves bracketed and parenthesised text out', () => {
    assert.equal(countSyllablesForLine(INDEX, '[Chorus] the cat (oh yeah) sat'), 3);
  });

  it('guesses from vowel letters for words the dictionary lacks', () => {
    assert.equal(countSyllablesForLine(INDEX, 'zebra'), 2);
    assert.equal(countSyllablesForLine(INDEX, 'hmm'), 1);
  });

  // Vowel letters miscount these: "furled" has two vowel runs, one beat.
  describe('a word the dictionary lacks but can guess', () => {
    const GUESS_INDEX = buildRhymeIndex({
      furl: [['F', 'ER1', 'L']],
      stop: [['S', 'T', 'AA1', 'P']],
      resting: [['R', 'EH1', 'S', 'T', 'IH0', 'NG']],
      place: [['P', 'L', 'EY1', 'S']],
      "you're": [['Y', 'UH1', 'R']]
    });

    it('counts an added ending on the dictionary word', () => {
      assert.equal(countSyllablesForLine(GUESS_INDEX, 'furled'), 1);
      assert.equal(countSyllablesForLine(GUESS_INDEX, 'stopped'), 1);
    });

    it('counts a joined word as its two parts', () => {
      assert.equal(countSyllablesForLine(GUESS_INDEX, 'restingplace'), 3);
    });

    it('counts a contraction typed without its apostrophe', () => {
      assert.equal(countSyllablesForLine(GUESS_INDEX, 'youre'), 1);
    });
  });

  it('splits words joined by a dash or hyphen', () => {
    assert.equal(countSyllablesForLine(INDEX, 'cat—hat'), 2);
    assert.equal(countSyllablesForLine(INDEX, 'happy-cat'), 3);
  });

  it('counts nothing for a stray quote mark', () => {
    assert.equal(countSyllablesForLine(INDEX, "the cat '"), 2);
  });

  it('guesses every word while the dictionary is still loading', () => {
    assert.equal(countSyllablesForLine(null, 'beautiful day'), 4);
  });

  it('counts nothing on an empty line', () => {
    assert.equal(countSyllablesForLine(INDEX, ''), 0);
    assert.equal(countSyllablesForLine(INDEX, '   '), 0);
    assert.equal(countSyllablesForLine(INDEX, undefined), 0);
  });
});

describe('computeRhymeScheme', () => {
  it('gives the same letters again when only words inside the lines change', () => {
    const lines = ['the cat sat', 'a big hat', 'run fast', 'so vast'];
    const first = computeRhymeScheme(INDEX, lines);
    const edited = ['the dog sat', 'one small hat', 'run fast', 'so vast'];
    assert.deepEqual(computeRhymeScheme(INDEX, edited), first);
  });

  it('hands back a copy, so a caller cannot change what is kept', () => {
    const lines = ['the cat sat', 'a big hat'];
    computeRhymeScheme(INDEX, lines).fill('Z');
    assert.deepEqual(computeRhymeScheme(INDEX, lines), ['A', 'A']);
  });

  it('labels couplets', () => {
    const lines = ['I saw a cat', 'wearing a hat', 'out by the sea', 'with me'];
    assert.deepEqual(computeRhymeScheme(INDEX, lines), ['A', 'A', 'B', 'B']);
  });

  it('labels alternating rhymes', () => {
    const lines = ['cat', 'sea', 'hat', 'me'];
    assert.deepEqual(computeRhymeScheme(INDEX, lines), ['A', 'B', 'A', 'B']);
  });

  it('leaves lines with no word unlabelled', () => {
    const lines = ['cat', '', '[Chorus]', 'hat'];
    assert.deepEqual(computeRhymeScheme(INDEX, lines), ['A', '', '', 'A']);
  });

  it('reads the last word before any bracketed aside', () => {
    assert.deepEqual(computeRhymeScheme(INDEX, ['cat', 'hat (yeah)']), ['A', 'A']);
  });

  it('gives unknown words a group of their own', () => {
    assert.deepEqual(computeRhymeScheme(INDEX, ['cat', 'zzyzx', 'hat']), ['A', 'B', 'A']);
  });

  it('pairs an unknown word with itself', () => {
    const lines = ['zzyzx', 'cat', 'zzyzx'];
    assert.deepEqual(computeRhymeScheme(INDEX, lines), ['A', 'B', 'A']);
  });

  it('understands dropped-g endings', () => {
    assert.deepEqual(computeRhymeScheme(INDEX, ['running', "cunnin'"]), ['A', 'A']);
  });

  describe('when two lines share only an unstressed ending', () => {
    const ENDINGS_INDEX = buildRhymeIndex({
      running: [['R', 'AH1', 'N', 'IH0', 'NG']],
      sun: [['S', 'AH1', 'N']],
      walking: [['W', 'AO1', 'K', 'IH0', 'NG']]
    });

    it('still gives them one letter', () => {
      const lines = ['walking', 'running'];
      assert.deepEqual(computeRhymeScheme(ENDINGS_INDEX, lines), ['A', 'A']);
    });

    it('lets a rhyme on the stressed syllable win', () => {
      const lines = ['walking', 'sun', 'running'];
      assert.deepEqual(computeRhymeScheme(ENDINGS_INDEX, lines), ['A', 'B', 'B']);
    });
  });

  it('rhymes an unstressed ending with a stressed syllable', () => {
    assert.deepEqual(computeRhymeScheme(INDEX, ['happy', 'me']), ['A', 'A']);
  });

  it('rhymes across the cot-caught merger', () => {
    assert.deepEqual(computeRhymeScheme(INDEX, ['hot', 'caught']), ['A', 'A']);
  });

  // A weak "uh", "ih" or "er" at the end of a word is not heard as the vowel
  // on a beat: "heaven" does not rhyme with "one". Full vowels still do.
  describe('an unstressed ending with a weak vowel', () => {
    const WEAK_INDEX = buildRhymeIndex({
      heaven: [['HH', 'EH1', 'V', 'AH0', 'N']],
      one: [['W', 'AH1', 'N']],
      flower: [['F', 'L', 'AW1', 'ER0']],
      her: [['HH', 'ER1']],
      falling: [['F', 'AA1', 'L', 'IH0', 'NG']],
      him: [['HH', 'IH1', 'M']],
      meadow: [['M', 'EH1', 'D', 'OW0']],
      go: [['G', 'OW1']],
      happy: [['HH', 'AE1', 'P', 'IY0']],
      me: [['M', 'IY1']],
      daffodil: [['D', 'AE1', 'F', 'AH0', 'D', 'IH2', 'L']],
      still: [['S', 'T', 'IH1', 'L']]
    });

    it('does not pair heaven with one', () => {
      assert.deepEqual(computeRhymeScheme(WEAK_INDEX, ['heaven', 'one']), ['A', 'B']);
    });

    it('does not pair flower with her', () => {
      assert.deepEqual(computeRhymeScheme(WEAK_INDEX, ['flower', 'her']), ['A', 'B']);
    });

    it('does not pair falling with him', () => {
      assert.deepEqual(computeRhymeScheme(WEAK_INDEX, ['falling', 'him']), ['A', 'B']);
    });

    it('still pairs meadow with go and happy with me', () => {
      assert.deepEqual(computeRhymeScheme(WEAK_INDEX, ['meadow', 'go', 'happy', 'me']),
        ['A', 'A', 'B', 'B']);
    });

    it('still pairs daffodil with still: its last vowel has a weaker beat', () => {
      assert.deepEqual(computeRhymeScheme(WEAK_INDEX, ['daffodil', 'still']), ['A', 'A']);
    });

    it('does not mark heaven and one inside lines', () => {
      const { marks } = groupRhymeMarks(WEAK_INDEX, ['up in heaven', 'one']);
      assert.deepEqual(marks, [[], []]);
    });
  });

  // Writers join words the dictionary only has apart ("firelight") and drop
  // the g of "-ing" without an apostrophe ("mornin").
  describe('a word the dictionary lacks', () => {
    const JOINED_INDEX = buildRhymeIndex({
      fire: [['F', 'AY1', 'ER0']],
      light: [['L', 'AY1', 'T']],
      night: [['N', 'AY1', 'T']],
      resting: [['R', 'EH1', 'S', 'T', 'IH0', 'NG']],
      place: [['P', 'L', 'EY1', 'S']],
      face: [['F', 'EY1', 'S']],
      un: [['AH1', 'N']],
      returning: [['R', 'IH0', 'T', 'ER1', 'N', 'IH0', 'NG']],
      burning: [['B', 'ER1', 'N', 'IH0', 'NG']],
      morning: [['M', 'AO1', 'R', 'N', 'IH0', 'NG']],
      warning: [['W', 'AO1', 'R', 'N', 'IH0', 'NG']],
      for: [['F', 'AO1', 'R']],
      eland: [['IY1', 'L', 'AH0', 'N', 'D']],
      fore: [['F', 'AO1', 'R']],
      land: [['L', 'AE1', 'N', 'D']],
      hand: [['HH', 'AE1', 'N', 'D']],
      comrade: [['K', 'AA1', 'M', 'R', 'AE2', 'D']],
      less: [['L', 'EH1', 'S']],
      guess: [['G', 'EH1', 'S']],
      river: [['R', 'IH1', 'V', 'ER0']],
      hut: [['HH', 'AH1', 'T']],
      but: [['B', 'AH1', 'T']],
      fur: [['F', 'ER1']],
      led: [['L', 'EH1', 'D']],
      bed: [['B', 'EH1', 'D']]
    });

    it('hears a joined word on its last part: firelight / night', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['firelight', 'night']), ['A', 'A']);
    });

    it('rhymes restingplace with face', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['restingplace', 'face']), ['A', 'A']);
    });

    it('reads a prefix in front of a known word: unreturning / burning', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['unreturning', 'burning']), ['A', 'A']);
    });

    it('reads mornin as morning', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['mornin', 'warning']), ['A', 'A']);
    });

    it('picks the even split, fore + land, over for + eland', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['foreland', 'hand']), ['A', 'A']);
    });

    it('takes a short last part after a long first one: riverhut / but', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['riverhut', 'but']), ['A', 'A']);
    });

    it('does not read furled as fur + led', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['furled', 'bed']), ['A', 'B']);
    });

    describe('a known word with an ending added', () => {
      const ENDINGS = buildRhymeIndex({
        furl: [['F', 'ER1', 'L']],
        world: [['W', 'ER1', 'L', 'D']],
        gloom: [['G', 'L', 'UW1', 'M']],
        rooms: [['R', 'UW1', 'M', 'Z']],
        ecstasy: [['EH1', 'K', 'S', 'T', 'AH0', 'S', 'IY0']],
        seas: [['S', 'IY1', 'Z']],
        ghost: [['G', 'OW1', 'S', 'T']],
        posted: [['P', 'OW1', 'S', 'T', 'IH0', 'D']],
        vibe: [['V', 'AY1', 'B']],
        bribing: [['B', 'R', 'AY1', 'B', 'IH0', 'NG']],
        lance: [['L', 'AE1', 'N', 'S']],
        dances: [['D', 'AE1', 'N', 'S', 'IH0', 'Z']],
        stop: [['S', 'T', 'AA1', 'P']],
        dropped: [['D', 'R', 'AA1', 'P', 'T']]
      });

      it('reads furled as furl + ed', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['furled', 'world']), ['A', 'A']);
      });

      it('reads glooms as gloom + s', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['glooms', 'rooms']), ['A', 'A']);
      });

      it('reads ecstasies as ecstasy with y turned to ies', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['ecstasies', 'seas']), ['A', 'A']);
      });

      it('says -ed after a t as its own syllable: ghosted / posted', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['ghosted', 'posted']), ['A', 'A']);
      });

      it('drops the silent e before -ing: vibing / bribing', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['vibing', 'bribing']), ['A', 'A']);
      });

      it('says -s after an s sound as its own syllable: lances / dances', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['lances', 'dances']), ['A', 'A']);
      });

      it('undoes a doubled letter: stopped / dropped', () => {
        assert.deepEqual(computeRhymeScheme(ENDINGS, ['stopped', 'dropped']), ['A', 'A']);
      });
    });

    it('does not split off a weak suffix like -less', () => {
      assert.deepEqual(computeRhymeScheme(JOINED_INDEX, ['comradeless', 'guess']), ['A', 'B']);
    });
  });

  it('pairs a repeated word with itself', () => {
    assert.deepEqual(computeRhymeScheme(INDEX, ['cat', 'cat']), ['A', 'A']);
  });

  it('wraps labels after Z', () => {
    const lines = Array.from({ length: 27 }, (_, i) => 'q'.repeat(i + 1));
    const scheme = computeRhymeScheme(INDEX, lines);
    assert.equal(scheme[25], 'Z');
    assert.equal(scheme[26], 'A');
  });
});

describe('FUNCTION_WORDS', () => {
  it('is a closed grammatical class, not a frequency cutoff', () => {
    for (const word of ['a', 'the', 'and', 'is', 'to', 'it', 'my', 'he']) {
      assert.ok(FUNCTION_WORDS.has(word), `${word} should be a function word`);
    }
    // Common words that must stay markable — the whole reason the list is
    // hand-written rather than a frequency threshold.
    assert.equal(FUNCTION_WORDS.has('night'), false);
    assert.equal(FUNCTION_WORDS.has('love'), false);
  });

  it('lists wh-words and sung fillers', () => {
    for (const word of ['when', 'where', 'why', 'how', 'yeah', 'oh', 'hey']) {
      assert.ok(FUNCTION_WORDS.has(word), `${word} should be a function word`);
    }
  });

  it('lists a contraction with its apostrophe when stripped it spells a word', () => {
    assert.ok(FUNCTION_WORDS.has("we'll"));
    assert.equal(FUNCTION_WORDS.has('well'), false);
  });

  it('lists contractions without their apostrophe', () => {
    for (const word of ['aint', 'cant', 'dont', 'im', 'ill', 'gonna', 'wanna', 'em', 'ya', 'imma']) {
      assert.ok(FUNCTION_WORDS.has(word), `${word} should be listed unapostrophised`);
    }
  });
});

describe('groupRhymeMarks', () => {
  // A dictionary of its own: findRhymes' expectations above are exact lists
  // scoped to `cat`, and adding words that share its vowel would change them.
  const MARK_DICTIONARY = {
    cat: [['K', 'AE1', 'T']],
    hat: [['HH', 'AE1', 'T']],
    sea: [['S', 'IY1']],
    me: [['M', 'IY1']],
    free: [['F', 'R', 'IY1']],
    he: [['HH', 'IY1']],
    hand: [['HH', 'AE1', 'N', 'D']],
    man: [['M', 'AE1', 'N']],
    tan: [['T', 'AE1', 'N']],
    night: [['N', 'AY1', 'T']],
    sky: [['S', 'K', 'AY1']],
    light: [['L', 'AY1', 'T']],
    sight: [['S', 'AY1', 'T']],
    day: [['D', 'EY1']],
    way: [['W', 'EY1']],
    hot: [['HH', 'AA1', 'T']],
    caught: [['K', 'AO1', 'T']],
    wont: [['W', 'OW1', 'N', 'T']],
    dont: [['D', 'OW1', 'N', 'T']],
    tonight: [['T', 'AH0', 'N', 'AY1', 'T']],
    away: [['AH0', 'W', 'EY1']],
    like: [['L', 'AY1', 'K']],
    dislike: [['D', 'IH0', 'S', 'L', 'AY1', 'K']],
    slight: [['S', 'L', 'AY1', 'T']],
    delight: [['D', 'IH0', 'L', 'AY1', 'T']],
    polite: [['P', 'AH0', 'L', 'AY1', 'T']],
    yeah: [['Y', 'AE1']],
    o: [['OW1']],
    show: [['SH', 'OW1']],
    down: [['D', 'AW1', 'N']],
    drown: [['D', 'R', 'AW1', 'N']],
    around: [['AH0', 'R', 'AW1', 'N', 'D']],
    happy: [['HH', 'AE1', 'P', 'IY0']],
    every: [['EH1', 'V', 'R', 'IY0']],
    paint: [['P', 'EY1', 'N', 'T']],
    shade: [['SH', 'EY1', 'D']],
    // Two pronunciations, one rhyming with cat and one with sea.
    xat: [['B', 'AE1', 'T'], ['B', 'IY1']]
  };
  const MARK_INDEX = buildRhymeIndex(MARK_DICTIONARY);

  function textOf(line, mark) {
    return line.slice(mark.start, mark.end);
  }

  it('marks a function word that ends its line, like "down" with drown/around', () => {
    const lines = ['falling upside down', 'trying not to drown', 'you are not around'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const families = ['down', 'drown', 'around'].map((word, i) => {
      const mark = marks[i].find((m) => textOf(lines[i], m) === word);
      assert.ok(mark, `${word} should be marked`);
      return mark.family;
    });
    assert.equal(new Set(families).size, 1);
  });

  it('does not mark a function word in the middle of a line', () => {
    const lines = ['we sat down to drown around'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.equal(marks[0].some((m) => textOf(lines[0], m) === 'down'), false);
  });

  it('never marks a mid-line function word, even when it anchors a real family', () => {
    const lines = ['out on the sea', 'he ran so free'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.ok(marks[0].some((m) => textOf(lines[0], m) === 'sea'));
    assert.ok(marks[1].some((m) => textOf(lines[1], m) === 'free'));
    assert.equal(marks[1].some((m) => textOf(lines[1], m) === 'he'), false);
  });

  it('strips the apostrophe before checking the function-word list', () => {
    // If the strip were missing, "don't" would slip through as a normal
    // candidate and perfect-rhyme with "wont", marking both.
    const lines = ['it will not be wont', "but still you don't care"];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(marks[0], []);
    assert.deepEqual(marks[1], []);
  });

  it('never marks a word with no rhyme partner', () => {
    const lines = ['a lonely cat walked here'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(marks[0], []);
  });

  it('does not mark two occurrences of the same word by themselves', () => {
    const lines = ['the night was long and the night was still'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(marks[0], []);
  });

  it('marks a pair the same whichever word comes first', () => {
    const orders = [
      ['hand', 'man'], ['man', 'hand'], ['night', 'sky'], ['sky', 'night']
    ];
    for (const [first, second] of orders) {
      const lines = [`I saw the ${first} go`, `and then the ${second} went`];
      const { marks } = groupRhymeMarks(MARK_INDEX, lines);
      const firstMark = marks[0].find((m) => textOf(lines[0], m) === first);
      const secondMark = marks[1].find((m) => textOf(lines[1], m) === second);
      assert.ok(firstMark && secondMark, `${first}/${second} should both be marked`);
      assert.equal(firstMark.family, secondMark.family);
    }
  });

  it('gives two nearby words that rhyme the same colour, chaining through them', () => {
    // sky rhymes with night and with light; any two nearby words that rhyme
    // share a colour, even when a third word is what links them.
    const lines = ['the sky went on', 'a night went on', 'and light went on'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const families = ['sky', 'night', 'light'].map((word, i) =>
      marks[i].find((m) => textOf(lines[i], m) === word).family);
    assert.equal(new Set(families).size, 1);
  });

  it('does not mark the same stressed syllable under a prefix', () => {
    const lines = [
      'out tonight we go', 'under the night we went',
      'we ran away to go', 'find a way we went'
    ];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const marked = marks.flatMap((lineMarks, i) =>
      lineMarks.map((m) => textOf(lines[i], m)));
    for (const word of ['tonight', 'night', 'away', 'way']) {
      assert.equal(marked.includes(word), false, `${word} should not be marked`);
    }
  });

  it('does not mark a prefix that ends in a consonant, like dislike / like', () => {
    const lines = ['I like it but you dislike it', 'and so we go'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const marked = marks[0].map((m) => textOf(lines[0], m));
    assert.equal(marked.includes('like'), false);
    assert.equal(marked.includes('dislike'), false);
  });

  it('marks words whose extra opening is not a syllable, like slight / light', () => {
    const lines = ['a slight light', 'and so we go'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const marked = marks[0].map((m) => textOf(lines[0], m));
    assert.deepEqual(marked.sort(), ['light', 'slight']);
  });

  it('marks two different prefixes on one syllable, like polite / delight', () => {
    const lines = ['so polite and such delight', 'and so we go'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const marked = marks[0].map((m) => textOf(lines[0], m));
    assert.deepEqual(marked.sort(), ['delight', 'polite']);
  });

  it('never marks a sung filler', () => {
    const lines = ['yeah the cat sat down', 'a hat went by'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.equal(marks[0].some((m) => textOf(lines[0], m) === 'yeah'), false);
  });

  it('marks a rhyme four lines away but not five', () => {
    const filler = ['zzyzx', 'zzyzx', 'zzyzx'];
    const near = ['the light went out', ...filler, 'a sight to see'];
    const far = ['the light went out', ...filler, 'zzyzx', 'a sight to see'];
    const nearMarks = groupRhymeMarks(MARK_INDEX, near).marks;
    const farMarks = groupRhymeMarks(MARK_INDEX, far).marks;
    assert.ok(nearMarks[0].some((m) => textOf(near[0], m) === 'light'));
    assert.ok(nearMarks[4].some((m) => textOf(near[4], m) === 'sight'));
    assert.deepEqual(farMarks[0], []);
    assert.deepEqual(farMarks[5], []);
  });

  it('never marks a word inside brackets or parentheses', () => {
    const lines = ['the light (a sight) went out', '[light] we saw it go'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(marks, [[], []]);
  });

  it('never marks a one-letter word, so its partner is not left alone', () => {
    // The page draws no word shorter than two letters; marking "O" would
    // underline "show" with no visible partner.
    const lines = ['O we went to the show', 'and saw a cat'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(marks, [[], []]);
  });

  it('never lets one word join two rhyme-scheme letters', () => {
    // xat ends line 3 on cat's letter, but "free" beside it rhymes with sea.
    const lines = ['a cat', 'the sea', 'so free the xat'];
    const { labels, marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(labels, ['A', 'B', 'A']);
    const familyOf = (lineIdx, word) =>
      marks[lineIdx].find((m) => textOf(lines[lineIdx], m) === word).family;
    assert.equal(familyOf(0, 'cat'), 0);
    assert.equal(familyOf(2, 'xat'), 0);
    assert.equal(familyOf(1, 'sea'), 1);
    assert.equal(familyOf(2, 'free'), 1);
  });

  it("colours an end-rhyme family with its own gutter letter's index", () => {
    const lines = ['I saw a cat', 'wearing a hat'];
    const { labels, marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(labels, ['A', 'A']);
    const catMark = marks[0].find((m) => textOf(lines[0], m) === 'cat');
    const hatMark = marks[1].find((m) => textOf(lines[1], m) === 'hat');
    assert.ok(catMark && hatMark);
    assert.equal(catMark.family, 0);
    assert.equal(hatMark.family, 0);
  });

  it('keeps the 27th end-rhyme group apart from the first', () => {
    // Letters wrap after Z, so group 26 is printed "A" too; it must not be
    // joined to group 0, since cat and day do not rhyme.
    const unknownEndings = Array.from({ length: 25 }, (_, i) => 'q'.repeat(i + 1));
    const lines = ['a cat', ...unknownEndings, 'a day'];
    const { labels, marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.equal(labels[26], 'A');
    assert.deepEqual(marks[0], []);
    assert.deepEqual(marks[26], []);
  });

  it("never gives a floating family a colour an end-rhyme family already shows", () => {
    // Ten lone endings use up groups 0-9, so cat/hat is group 10 and is drawn
    // in the same colour as group 0 would be; light/sight must take another.
    const unknownEndings = Array.from({ length: 10 }, (_, i) => 'q'.repeat(i + 1));
    const lines = [
      ...unknownEndings, 'the light fell on the cat', 'a sight under a hat'
    ];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const familyOf = (lineIdx, word) =>
      marks[lineIdx].find((m) => textOf(lines[lineIdx], m) === word).family;
    assert.equal(familyOf(10, 'cat'), 10);
    assert.notEqual(familyOf(10, 'light') % 10, 0);
    assert.equal(familyOf(10, 'light'), familyOf(11, 'sight'));
  });

  it('marks the fifth family of a stanza in overflow rather than dropping it', () => {
    const lines = [
      'a cat and a hat sat down',
      'a man in a tan coat walked',
      'the light and the sight glowed',
      'a day and a way appeared',
      'it was hot and caught somehow'
    ];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    for (let i = 0; i < 4; i++) {
      assert.ok(marks[i].every((m) => m.family !== OVERFLOW_FAMILY), `line ${i} should have a real colour`);
      assert.ok(marks[i].length > 0, `line ${i} should still be marked`);
    }
    assert.ok(marks[4].length > 0, 'the fifth family is marked, not dropped');
    assert.ok(marks[4].every((m) => m.family === OVERFLOW_FAMILY));
  });

  it("keeps a family's colour index stable as the stanza grows", () => {
    const base = ['a cat and a hat sat down', 'a man in a tan coat walked'];
    const grown = base.concat(['the light and the sight glowed']);
    const before = groupRhymeMarks(MARK_INDEX, base).marks;
    const after = groupRhymeMarks(MARK_INDEX, grown).marks;
    const familyOf = (marks, lineIdx, line, word) =>
      marks[lineIdx].find((m) => textOf(line, m) === word).family;
    assert.equal(familyOf(before, 0, base[0], 'cat'), familyOf(after, 0, grown[0], 'cat'));
    assert.equal(familyOf(before, 1, base[1], 'man'), familyOf(after, 1, grown[1], 'man'));
  });

  it('does not mark a mid-line word that only matches through its unstressed ending', () => {
    // "every" ends on a weak "-ery"; against "sea" that is not a rhyme anyone
    // wrote, and it would fire on every stock "-y" word in a chorus.
    const lines = ['with every step', 'down by the sea'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.deepEqual(marks, [[], []]);
  });

  it('still marks an unstressed ending that ends its line, like happy / sea', () => {
    const lines = ['I am so happy', 'down by the sea'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.ok(marks[0].some((m) => textOf(lines[0], m) === 'happy'));
    assert.ok(marks[1].some((m) => textOf(lines[1], m) === 'sea'));
  });

  it('does not put two words that only chain through a third in one family', () => {
    // day rhymes with paint and with shade, but paint / shade is only
    // assonance: one of them joins day's family, never both.
    const lines = ['we paint the day', 'a shade on the way'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    const familyOf = (lineIdx, word) => {
      const mark = marks[lineIdx].find((m) => textOf(lines[lineIdx], m) === word);
      return mark ? mark.family : null;
    };
    assert.equal(familyOf(0, 'paint'), familyOf(0, 'day'));
    assert.notEqual(familyOf(1, 'shade'), familyOf(0, 'day'));
  });

  it('flags a mark as slant unless it rhymes perfectly with every word it is heard with', () => {
    const perfect = ['I saw a cat', 'wearing a hat'];
    const perfectMarks = groupRhymeMarks(MARK_INDEX, perfect).marks;
    assert.ok(perfectMarks.flat().length > 0);
    assert.ok(perfectMarks.flat().every((m) => m.isSlant === false));

    // sky / night: same vowel, but one adds a consonant.
    const slant = ['the sky went on', 'a night went on'];
    const slantMarks = groupRhymeMarks(MARK_INDEX, slant).marks;
    assert.equal(slantMarks.flat().length, 2);
    assert.ok(slantMarks.flat().every((m) => m.isSlant === true));
  });

  it('draws line endings that rhyme perfectly solid even when they are far apart', () => {
    // cat and hat share a scheme letter six lines apart, past the window.
    const perfect = ['cat', 'one', 'two', 'three', 'four', 'five', 'hat'];
    const perfectMarks = groupRhymeMarks(MARK_INDEX, perfect).marks.flat();
    assert.equal(perfectMarks.length, 2);
    assert.ok(perfectMarks.every((m) => m.isSlant === false));

    // sky / night far apart is still only additive.
    const slant = ['sky', 'one', 'two', 'three', 'four', 'five', 'night'];
    const slantMarks = groupRhymeMarks(MARK_INDEX, slant).marks.flat();
    assert.equal(slantMarks.length, 2);
    assert.ok(slantMarks.every((m) => m.isSlant === true));
  });

  it('calls a word slant when even one word in its family is a loose match', () => {
    // light / sight is perfect, but night is only additive against sky.
    const lines = ['the sky went on', 'a night went on', 'and light went on'];
    const { marks } = groupRhymeMarks(MARK_INDEX, lines);
    assert.ok(marks.flat().every((m) => m.isSlant === true));
  });
});

// Closeness order, as findRhymes() + tierRhymeWords() would hand it over.
const SORT_ENTRIES = [
  { word: 'start', tier: 'common' },   // rank 400
  { word: 'part', tier: 'common' },    // rank 150
  { word: 'sort', tier: 'common' },    // rank 900
  { word: 'apart', tier: 'common' },   // rank 2500
  { word: 'chart', tier: 'plain' },    // rank 6000
  { word: 'dart', tier: 'plain' },     // rank 9000
  { word: 'bart', tier: 'buried' },    // rank 3000, a name
  { word: 'smart', tier: 'buried' },   // rank 400, crude in this fixture
  { word: 'mozart', tier: 'buried' },  // unranked
  { word: 'rampart', tier: 'buried' }  // rank 41000
];
const SORT_RANKS = new Map([['part', 150], ['start', 400], ['smart', 400],
  ['sort', 900], ['apart', 2500], ['bart', 3000], ['chart', 6000],
  ['dart', 9000], ['rampart', 41000]]);
const SORT_CONTEXT = { ranks: SORT_RANKS, seed: 'heart:0' };
const LETTER_ENTRIES = Array.from('abcdefghijklmnopqrstuvwxyz', (word) => ({ word, tier: 'plain' }));
const BURIED_WORDS = ['bart', 'smart', 'mozart', 'rampart'];
const words = (entries) => entries.map(({ word }) => word);
const byWord = (a, b) => a.word.localeCompare(b.word);

describe('sortRhymeEntries, all orders', () => {
  for (const order of RHYME_SORT_ORDERS) {
    it(`${order}: never changes the input`, () => {
      const before = structuredClone(SORT_ENTRIES);
      const sorted = sortRhymeEntries(SORT_ENTRIES, order, SORT_CONTEXT);
      assert.deepEqual(SORT_ENTRIES, before);
      assert.notStrictEqual(sorted, SORT_ENTRIES);
    });

    it(`${order}: keeps every entry`, () => {
      const sorted = sortRhymeEntries(SORT_ENTRIES, order, SORT_CONTEXT);
      assert.deepEqual(sorted.slice().sort(byWord), SORT_ENTRIES.slice().sort(byWord));
    });

    it(`${order}: handles an empty list`, () => {
      assert.deepEqual(sortRhymeEntries([], order, SORT_CONTEXT), []);
    });
  }

  for (const order of ['closest', 'popular', 'random']) {
    it(`${order}: keeps buried words last`, () => {
      const sorted = sortRhymeEntries(SORT_ENTRIES, order, SORT_CONTEXT);
      assert.deepEqual(words(sorted.slice(-4)).sort(), BURIED_WORDS.slice().sort());
    });
  }

  it('changes nothing for an unknown order', () => {
    for (const order of ['bogus', undefined, '']) {
      assert.deepEqual(sortRhymeEntries(SORT_ENTRIES, order, SORT_CONTEXT), SORT_ENTRIES);
    }
  });
});

describe('sortRhymeEntries, closest', () => {
  it('returns the entries in the order given', () => {
    assert.deepEqual(sortRhymeEntries(SORT_ENTRIES, 'closest', SORT_CONTEXT), SORT_ENTRIES);
  });
});

describe('sortRhymeEntries, popular', () => {
  it('puts the commonest words first, across common and plain', () => {
    assert.deepEqual(words(sortRhymeEntries(SORT_ENTRIES, 'popular', SORT_CONTEXT)), [
      'part', 'start', 'sort', 'apart', 'chart', 'dart',
      'smart', 'bart', 'rampart', 'mozart'
    ]);
  });

  it('puts unranked words last in their part, A–Z', () => {
    const entries = SORT_ENTRIES.concat({ word: 'hart', tier: 'buried' });
    const sorted = words(sortRhymeEntries(entries, 'popular', SORT_CONTEXT));
    assert.deepEqual(sorted.slice(-3), ['rampart', 'hart', 'mozart']);
  });

  it('breaks equal ranks A–Z', () => {
    const ranks = new Map(SORT_RANKS).set('part', 400);
    const sorted = words(sortRhymeEntries(SORT_ENTRIES, 'popular', { ranks }));
    assert.deepEqual(sorted.slice(0, 2), ['part', 'start']);
  });

  it('keeps the closeness order before the ranks load', () => {
    assert.deepEqual(
      sortRhymeEntries(SORT_ENTRIES, 'popular', { ranks: null, seed: 'heart:0' }),
      sortRhymeEntries(SORT_ENTRIES, 'closest', SORT_CONTEXT)
    );
  });
});

describe('sortRhymeEntries, alphabetical', () => {
  it('sorts buried words A–Z after the rest, where the panel folds them', () => {
    assert.deepEqual(words(sortRhymeEntries(SORT_ENTRIES, 'alphabetical', SORT_CONTEXT)), [
      'apart', 'chart', 'dart', 'part', 'sort', 'start',
      'bart', 'mozart', 'rampart', 'smart'
    ]);
  });

  it('ignores case', () => {
    const entries = ['Zed', 'apple', 'Bee'].map((word) => ({ word, tier: 'plain' }));
    assert.deepEqual(words(sortRhymeEntries(entries, 'alphabetical', {})), ['apple', 'Bee', 'Zed']);
  });

  it('sorts a word with an apostrophe beside its letters', () => {
    const entries = ['zoo', "ain't", 'aint', 'bait'].map((word) => ({ word, tier: 'plain' }));
    const sorted = words(sortRhymeEntries(entries, 'alphabetical', {}));
    assert.equal(Math.abs(sorted.indexOf("ain't") - sorted.indexOf('aint')), 1);
    assert.equal(sorted.at(-1), 'zoo');
  });
});

describe('sortRhymeEntries, random', () => {
  const SEED_SPREAD_COUNT = 200;
  const MIN_DISTINCT_ENDS = 20;
  const TAIL_SEED_COUNT = 50;
  const shuffle = (entries, seed) => words(sortRhymeEntries(entries, 'random', { seed }));

  it('gives the same order for the same seed', () => {
    assert.deepEqual(shuffle(SORT_ENTRIES, 'heart:0'), shuffle(SORT_ENTRIES, 'heart:0'));
  });

  it('gives a different order for a different seed', () => {
    assert.notDeepEqual(shuffle(LETTER_ENTRIES, 'heart:0'), shuffle(LETTER_ENTRIES, 'heart:1'));
  });

  it('spreads the order across nearby seeds', () => {
    const firsts = new Set();
    const lasts = new Set();
    for (let i = 0; i < SEED_SPREAD_COUNT; i++) {
      const sorted = shuffle(LETTER_ENTRIES, `s:${i}`);
      firsts.add(sorted[0]);
      lasts.add(sorted.at(-1));
    }
    assert.ok(firsts.size >= MIN_DISTINCT_ENDS, `first position took ${firsts.size} words`);
    assert.ok(lasts.size >= MIN_DISTINCT_ENDS, `last position took ${lasts.size} words`);
  });

  it('keeps the order of words that stay when others come and go', () => {
    const before = shuffle(LETTER_ENTRIES, 'heart:0');
    const survivors = LETTER_ENTRIES.filter((_, i) => i % 3 !== 0);
    const changed = survivors.concat({ word: 'aa', tier: 'plain' }, { word: 'zz', tier: 'plain' });
    const surviving = new Set(words(survivors));
    const after = shuffle(changed, 'heart:0');
    assert.deepEqual(after.filter((word) => surviving.has(word)),
      before.filter((word) => surviving.has(word)));
  });

  it('shuffles the buried tail on its own', () => {
    const tails = new Set();
    for (let i = 0; i < TAIL_SEED_COUNT; i++) {
      const tail = shuffle(SORT_ENTRIES, `heart:${i}`).slice(-4);
      assert.deepEqual(tail.slice().sort(), BURIED_WORDS.slice().sort());
      tails.add(tail.join(' '));
    }
    assert.ok(tails.size > 1);
  });

  it('returns a one-word list as it is', () => {
    assert.deepEqual(shuffle([{ word: 'heart', tier: 'plain' }], 'heart:0'), ['heart']);
  });
});

describe('shuffleKey', () => {
  const MAX_KEY = 2 ** 32;
  const KEY_SAMPLE_SIZE = 1000;

  it('is deterministic, and the seed and word both matter', () => {
    assert.equal(shuffleKey('heart:0', 'part'), shuffleKey('heart:0', 'part'));
    assert.notEqual(shuffleKey('heart:0', 'part'), shuffleKey('heart:1', 'part'));
    assert.notEqual(shuffleKey('heart:0', 'part'), shuffleKey('heart:0', 'start'));
  });

  it('returns an unsigned 32-bit integer', () => {
    for (let i = 0; i < KEY_SAMPLE_SIZE; i++) {
      for (const seed of ['heart:0', '']) {
        const key = shuffleKey(seed, `word${i}`);
        assert.ok(Number.isInteger(key) && key >= 0 && key < MAX_KEY, `${key}`);
      }
    }
  });
});

describe('rhymeShuffleSeed', () => {
  it('ignores how the word was typed', () => {
    assert.equal(rhymeShuffleSeed('Heart,', 0), rhymeShuffleSeed('heart', 0));
  });

  it('includes the reshuffle counter', () => {
    assert.notEqual(rhymeShuffleSeed('heart', 0), rhymeShuffleSeed('heart', 1));
  });
});

describe('isRhymeSortOrder', () => {
  it('accepts the four orders', () => {
    for (const order of ['closest', 'popular', 'alphabetical', 'random']) {
      assert.equal(isRhymeSortOrder(order), true);
    }
  });

  it('rejects anything else', () => {
    for (const value of ['Closest', 'relevance', '', null, undefined, 'random ']) {
      assert.equal(isRhymeSortOrder(value), false);
    }
  });
});

describe('RHYME_SORT_ORDERS', () => {
  it('matches the data-order values in index.html', () => {
    assert.deepEqual(RHYME_SORT_ORDERS, ['closest', 'popular', 'alphabetical', 'random']);
  });
});

// Found by the rhyme audit of 2026-12-12 (RhymeZone used as the outside check).
describe('rhyme audit 2026-12-12: known bugs', () => {
  const AUDIT_INDEX = buildRhymeIndex({
    star: [['S', 'T', 'AA1', 'R']],
    car: [['K', 'AA1', 'R']],
    door: [['D', 'AO1', 'R']],
    heart: [['HH', 'AA1', 'R', 'T']],
    sort: [['S', 'AO1', 'R', 'T']],
    night: [['N', 'AY1', 'T']],
    spotlight: [['S', 'P', 'AA1', 'T', 'L', 'AY2', 'T']],
    eyes: [['AY1', 'Z']],
    realize: [['R', 'IY1', 'L', 'AY2', 'Z']],
    often: [['AO1', 'F', 'AH0', 'N']],
    coffin: [['K', 'AO1', 'F', 'IH0', 'N']],
    free: [['F', 'R', 'IY1']],
    kenny: [['K', 'EH1', 'N', 'IY2']],
    carefree: [['K', 'EH1', 'R', 'F', 'R', 'IY2']],
    fire: [['F', 'AY1', 'ER0']],
    bonfire: [['B', 'AA1', 'N', 'F', 'AY2', 'ER0']],
    away: [['AH0', 'W', 'EY1']],
    today: [['T', 'AH0', 'D', 'EY1']],
    sunday: [['S', 'AH1', 'N', 'D', 'EY2']]
  });
  const UNFILTERED = { englishWords: null, blocklist: new Set() };

  // "Cot" and "caught" merge for many Americans, but "card" and "cord" do
  // not: before R the two vowels stay apart. RhymeZone lists door/star as
  // near rhymes only.
  it('star does not list door as a perfect rhyme', () => {
    const results = findRhymes(AUDIT_INDEX, 'star', UNFILTERED);
    assert.deepEqual(results.perfect, ['car']);
  });

  it('heart does not list sort as a perfect rhyme', () => {
    const results = findRhymes(AUDIT_INDEX, 'heart', UNFILTERED);
    assert.equal(results.perfect.includes('sort'), false);
  });

  // The ear hears the last stressed beat of "SPOT-light" and "RE-al-ize",
  // even though the main stress is up front.
  it('night lists spotlight as a perfect rhyme', () => {
    const results = findRhymes(AUDIT_INDEX, 'night', UNFILTERED);
    assert.equal(results.perfect.includes('spotlight'), true);
  });

  it('eyes lists realize as a perfect rhyme', () => {
    const results = findRhymes(AUDIT_INDEX, 'eyes', UNFILTERED);
    assert.equal(results.perfect.includes('realize'), true);
  });

  it('spotlight still rhymes on its main stress too', () => {
    const results = findRhymes(AUDIT_INDEX, 'spotlight', UNFILTERED);
    assert.equal(results.perfect.includes('night'), true);
    assert.equal(results.consonance.includes('night'), false);
  });

  it('a final -y marked stressed adds no second part', () => {
    const perfect = findRhymes(AUDIT_INDEX, 'free', UNFILTERED).perfect;
    assert.equal(perfect.includes('kenny'), false);
    assert.equal(perfect.includes('carefree'), true);
  });

  // "SUN-day" only rhymes on its weaker beat, so "today" comes first.
  it('ranks a main-stress match ahead of a weaker-beat one', () => {
    const wordRanks = new Map([['sunday', 0], ['today', 1]]);
    const results = findRhymes(AUDIT_INDEX, 'away', { ...UNFILTERED, wordRanks });
    assert.deepEqual(results.perfect, ['today', 'sunday']);
  });

  it('a weak syllable after the secondary stress still counts', () => {
    assert.equal(findRhymes(AUDIT_INDEX, 'fire', UNFILTERED).perfect.includes('bonfire'), true);
  });

  it('a stressless last syllable adds no second part', () => {
    assert.equal(findRhymes(AUDIT_INDEX, 'often', UNFILTERED).perfect.includes('night'), false);
    assert.equal(findRhymes(AUDIT_INDEX, 'night', UNFILTERED).perfect.includes('often'), false);
  });

  // The dictionary spells the same weak vowel two ways (AH0 and IH0).
  it('often and coffin are a perfect rhyme', () => {
    const results = findRhymes(AUDIT_INDEX, 'often', UNFILTERED);
    assert.deepEqual(results.perfect, ['coffin']);
  });

  it('coffin lists often as a perfect rhyme too', () => {
    const results = findRhymes(AUDIT_INDEX, 'coffin', UNFILTERED);
    assert.deepEqual(results.perfect, ['often']);
  });
});
