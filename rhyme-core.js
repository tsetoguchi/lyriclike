// Rhyme detection shared by the editor and the rhyme-page build. The browser
// loads this as a plain script before app.js and reads window.RhymeCore; Node
// loads it with require. Nothing here touches the page, so all of it is covered
// by the tests in test/.
(function exposeRhymeCore(root) {
  'use strict';

  const VOWELS = new Set([
    'AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER',
    'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW'
  ]);
  const PLOSIVES = new Set(['B', 'D', 'G', 'P', 'T', 'K']);
  const FRICATIVES = new Set(['V', 'DH', 'Z', 'ZH', 'JH', 'F', 'TH', 'S', 'SH', 'CH']);
  const NASALS = new Set(['M', 'N', 'NG']);
  // CMUdict spells the vowel of "year" IH R and of "here" IY R, but before an
  // R that ends the syllable both are one sound, closer to "see" than "sit".
  // Treated as its own vowel, "year" rhymes with "here" and stops matching
  // "sit". An R that starts the next syllable ("mirror") keeps the plain IH.
  const NEAR_SOURCE_VOWELS = new Set(['IH', 'IY']);
  const NEAR_VOWEL = 'IR';
  const R_CONSONANT = 'R';
  // Cot-caught merger: AA (got/hot) ≈ AO (lost/caught). Before an R the two
  // stay apart for nearly every American ("card" is not "cord"), so
  // classifyRhyme() does not merge them there: "star/door" is not perfect.
  const MERGED_VOWELS = new Map([['AA', 'AO'], ['AO', 'AA']]);
  const PRIMARY_STRESS = 1;
  // CMUdict writes the same weak "uh" two ways after the beat: "often" ends
  // AH0 N but "coffin" IH0 N. In an ending they are one sound.
  const WEAK_IH = 'IH0';
  const WEAK_UH = 'AH';
  const SECONDARY_MARK = '2';
  const WEAK_Y_VOWEL = 'IY';
  const WEAK_Y_SPELLING = /(y|ie|ey)$/;
  // The vowel a rhyme part is split at, which no phoneme list of its own holds.
  const STRESSED_VOWEL_COUNT = 1;
  // Where a word with no frequency rank sorts: behind every word that has one.
  const UNRANKED = Number.POSITIVE_INFINITY;
  // Tiers by frequency rank. The top five thousand are words anyone would
  // sing, few enough that bolding them still picks some out; past thirty
  // thousand the frequency list is running out of words
  // and what is left is "legerdemain".
  const COMMON_RANK_LIMIT = 5000;
  const RARE_RANK_LIMIT = 30000;
  // Display order: common words first, names and rare words last.
  const RHYME_TIERS = ['common', 'plain', 'buried'];
  const NO_STRESS_MARK = -1;
  const NOT_FOUND = -1;

  // name and desc are the terms the /rhymes/ pages use, which people search
  // for. The editor's panel says plainName and plainDesc, in a songwriter's
  // words, with dots out of 5 for how tight the rhyme is.
  const RHYME_TYPES = [
    {
      key: 'perfect', name: 'Perfect', desc: 'Same vowel and ending consonants',
      plainName: 'Perfect', plainDesc: 'Sounds the same from the vowel on.', dots: 5
    },
    {
      key: 'family', name: 'Family',
      desc: 'Same vowel, ending consonants in same phonetic family',
      plainName: 'Almost perfect', plainDesc: 'Same vowel, and an ending that sounds close, like t and d.', dots: 4
    },
    {
      key: 'additive', name: 'Additive',
      desc: 'Same vowel, with extra consonants on the end',
      plainName: 'Extra sound', plainDesc: 'Same vowel, with extra sounds on the end.', dots: 3
    },
    {
      key: 'subtractive', name: 'Subtractive',
      desc: 'Same vowel, with fewer consonants on the end',
      plainName: 'Dropped sound', plainDesc: 'Same vowel, with fewer sounds on the end.', dots: 2
    },
    {
      key: 'assonance', name: 'Assonance',
      desc: 'Same vowel, unrelated ending consonants',
      plainName: 'Same vowel', plainDesc: 'Same vowel, a different ending.', dots: 1
    },
    {
      key: 'consonance', name: 'Consonance',
      desc: 'Different vowel, same ending consonants',
      plainName: 'Ending only', plainDesc: 'A different vowel, the same ending.', dots: 1
    }
  ];
  // Strongest first, the order RHYME_TYPES is listed in.
  const RHYME_TYPE_KEYS = RHYME_TYPES.map(({ key }) => key);

  // Consonance is too loose to tie two lines together, so it scores nothing.
  const RHYME_STRENGTH = { perfect: 5, family: 4, additive: 3, subtractive: 2, assonance: 1 };
  const SAME_WORD_STRENGTH = 6;
  // A word's unstressed ending against another's stressed syllable is weaker
  // evidence, so assonance alone does not pair the lines.
  const MIN_CROSS_STRENGTH = 2;
  // An unstressed "uh", "ih" or "er" at the end of a word is not heard as
  // the vowel on a beat: "heaven/one", "flower/her" and "falling/him" don't
  // rhyme. Full vowels do ("happy/me", "meadow/go"), and so does a weak vowel
  // with secondary stress ("daffodil/still").
  const WEAK_ENDING_VOWELS = new Set(['AH0', 'IH0', 'ER0']);
  // Two unstressed endings ("walking/running", "nation/motion") share a suffix,
  // not a rhyme. They still pair two lines, but any rhyme on the stressed
  // syllable beats them.
  const ENDING_ONLY_STRENGTH = RHYME_STRENGTH.assonance;
  // Inside a line only an exact match counts: "happy/me" is heard, but
  // "money/feel" and "morning/win" are not.
  const MIN_MARK_CROSS_STRENGTH = RHYME_STRENGTH.perfect;
  const FIRST_LABEL_CODE = 'A'.charCodeAt(0);
  const LABEL_COUNT = 26;
  const UNLABELLED = -1;
  const VOWEL_LETTER_RUNS = /[aeiouy]+/gi;
  // Phones and word processors type ’ for an apostrophe; it has to read as '
  // or "you’re" splits into "you" and "re".
  const CURLY_APOSTROPHES = /[‘’]/g;
  // Accented letters belong to the word too, or "café" splits into "caf" and
  // "é". Some keyboards type the accent as a mark of its own.
  const WORD_CHARS = "a-zA-Z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F\\u0300-\\u036F'‘’";
  const WORD_RUNS_SOURCE = `[${WORD_CHARS}]+`;
  const ACCENT_MARKS = /[\u0300-\u036F]/g;
  // A stray quote mark matches WORD_RUNS_SOURCE but is not a syllable.
  const HAS_LETTER = /[a-z]/;

  // ── Phoneme helpers ──

  function getFamily(consonant) {
    if (PLOSIVES.has(consonant)) return 'plosive';
    if (FRICATIVES.has(consonant)) return 'fricative';
    if (NASALS.has(consonant)) return 'nasal';
    return null;
  }

  function stripStress(phoneme) {
    return phoneme.replace(/[012]$/, '');
  }

  function isVowel(phoneme) {
    return VOWELS.has(stripStress(phoneme));
  }

  function vowelsMatch(vowel1, vowel2) {
    return vowel1 === vowel2 || MERGED_VOWELS.get(vowel1) === vowel2;
  }

  function getStress(phoneme) {
    const match = phoneme.match(/([012])$/);
    return match ? parseInt(match[1], 10) : NO_STRESS_MARK;
  }

  // ── Rhyme part extraction ──

  function findStressedVowelIndex(phonemes) {
    for (let i = phonemes.length - 1; i >= 0; i--) {
      if (isVowel(phonemes[i]) && getStress(phonemes[i]) === PRIMARY_STRESS) return i;
    }
    return findLastVowelIndex(phonemes);
  }

  function findLastVowelIndex(phonemes) {
    for (let i = phonemes.length - 1; i >= 0; i--) {
      if (isVowel(phonemes[i])) return i;
    }
    return NOT_FOUND;
  }

  function isNearVowel(vowel, coda) {
    if (!NEAR_SOURCE_VOWELS.has(vowel) || coda[0] !== R_CONSONANT) return false;
    return coda.length === 1 || !isVowel(coda[1]);
  }

  function toEndingSound(phoneme) {
    return phoneme === WEAK_IH ? WEAK_UH : stripStress(phoneme);
  }

  function splitAtVowel(phonemes, vowelIdx) {
    const vowel = stripStress(phonemes[vowelIdx]);
    const coda = phonemes.slice(vowelIdx + 1).map(toEndingSound);
    return {
      onset: phonemes.slice(0, vowelIdx).map(stripStress),
      vowel: isNearVowel(vowel, coda) ? NEAR_VOWEL : vowel,
      coda
    };
  }

  function extractRhymePart(phonemes) {
    if (!Array.isArray(phonemes) || phonemes.length === 0) return null;
    const vowelIdx = findStressedVowelIndex(phonemes);
    return vowelIdx === NOT_FOUND ? null : splitAtVowel(phonemes, vowelIdx);
  }

  // The final syllable when it is not the stressed one. "happy" ends on an
  // unstressed "-py", which is what lets it rhyme with "me".
  function extractEndRhymePart(phonemes) {
    if (!Array.isArray(phonemes) || phonemes.length === 0) return null;
    const lastVowelIdx = findLastVowelIndex(phonemes);
    if (lastVowelIdx === NOT_FOUND) return null;
    if (lastVowelIdx === findStressedVowelIndex(phonemes)) return null;
    return splitAtVowel(phonemes, lastVowelIdx);
  }

  // ── Coda comparison helpers ──

  function checkFamilyCoda(coda1, coda2) {
    if (coda1.length === 0 || coda2.length === 0) return false;
    if (coda1.length !== coda2.length) return false;
    let hasFamilySwap = false;
    for (let i = 0; i < coda1.length; i++) {
      if (coda1[i] === coda2[i]) continue;
      const family1 = getFamily(coda1[i]);
      if (family1 === null || family1 !== getFamily(coda2[i])) return false;
      hasFamilySwap = true;
    }
    return hasFamilySwap;
  }

  function checkCodaContains(longer, shorter) {
    if (shorter.length === 0) return true;
    const longerStr = longer.join(' ');
    const shorterStr = shorter.join(' ');
    const prefixMatch = longerStr.startsWith(shorterStr)
      && (longerStr.length === shorterStr.length || longerStr[shorterStr.length] === ' ');
    if (prefixMatch) return true;
    return longerStr.endsWith(shorterStr)
      && (longerStr.length === shorterStr.length
        || longerStr[longerStr.length - shorterStr.length - 1] === ' ');
  }

  // ── Rhyme classification ──

  function classifyRhyme(target, candidate) {
    if (!target || !candidate) return null;
    const exactVowelMatch = target.vowel === candidate.vowel;
    const sameVowel = exactVowelMatch
      || (vowelsMatch(target.vowel, candidate.vowel)
        && target.coda[0] !== R_CONSONANT && candidate.coda[0] !== R_CONSONANT);
    const sameCoda = target.coda.join(' ') === candidate.coda.join(' ');
    const sameOnset = target.onset.join(' ') === candidate.onset.join(' ');

    if (sameVowel && sameCoda && !sameOnset) return 'perfect';
    if (sameVowel && !sameCoda && !sameOnset && checkFamilyCoda(target.coda, candidate.coda)) {
      return 'family';
    }
    if (sameVowel && !sameCoda) {
      const candidateLonger = candidate.coda.length > target.coda.length;
      const targetLonger = target.coda.length > candidate.coda.length;
      if (candidateLonger && checkCodaContains(candidate.coda, target.coda)) return 'additive';
      if (targetLonger && checkCodaContains(target.coda, candidate.coda)) return 'subtractive';
    }
    // Assonance requires exact vowel match — merged vowels (AA/AO) need coda
    // evidence from stronger categories above to avoid false positives
    if (exactVowelMatch && !sameCoda) return 'assonance';
    if (!sameVowel && sameCoda && target.coda.length > 0) return 'consonance';
    return null;
  }

  // ── Index ──

  function rhymePartKey(part) {
    return [part.onset.join(' '), part.vowel, part.coda.join(' ')].join('|');
  }

  // A word whose last beat carries only secondary stress ("SPOT-light",
  // "RE-al-ize", "EV-ery-one") is heard to rhyme on that beat too, so it gets
  // a second part there: "spotlight" rhymes with "night" as well as "got".
  // A "-y" ending is left out: the dictionary marks it stressed in "kenny"
  // and "company" but not in "happy" or "city", and none of them rhyme with
  // "free". The spelling tells it apart from "carefree" and "oversee".
  function isWeakYEnding(word, phonemes, idx) {
    return idx === phonemes.length - 1 && stripStress(phonemes[idx]) === WEAK_Y_VOWEL
      && WEAK_Y_SPELLING.test(word);
  }

  // The last secondary stress after the main one: "BON-fire" rhymes on "fire"
  // and "SOME-bod-y" on "body".
  function findTrailingSecondaryIndex(word, phonemes, stressedIdx) {
    for (let i = phonemes.length - 1; i > stressedIdx; i--) {
      // Only vowels carry a stress digit, so the digit alone finds them.
      if (!phonemes[i].endsWith(SECONDARY_MARK)) continue;
      return isWeakYEnding(word, phonemes, i) ? NOT_FOUND : i;
    }
    return NOT_FOUND;
  }

  function extractRhymeParts(word, phonemes) {
    if (!Array.isArray(phonemes) || phonemes.length === 0) return [];
    const stressedIdx = findStressedVowelIndex(phonemes);
    if (stressedIdx === NOT_FOUND) return [];
    const part = splitAtVowel(phonemes, stressedIdx);
    const secondaryIdx = findTrailingSecondaryIndex(word, phonemes, stressedIdx);
    if (secondaryIdx === NOT_FOUND) return [part];
    return [part, { ...splitAtVowel(phonemes, secondaryIdx), weakerBeat: true }];
  }

  // One part per way of saying the word: "read" is both "red" and "reed".
  // Readings that give the same rhyme part are kept once.
  function listDistinctRhymeParts(word, pronunciations) {
    // Most words have one reading; skipping the dedupe for them keeps the
    // index build, which the writer waits on, as fast as it was.
    if (pronunciations.length === 1) return extractRhymeParts(word, pronunciations[0]);
    const parts = new Map();
    for (const phonemes of pronunciationsWorthRhyming(pronunciations)) {
      for (const part of extractRhymeParts(word, phonemes)) {
        if (!parts.has(rhymePartKey(part))) parts.set(rhymePartKey(part), part);
      }
    }
    return [...parts.values()];
  }

  // A word lands in a bucket once, however many of its readings share it.
  function pushToBucket(buckets, key, word) {
    if (!buckets[key]) buckets[key] = [];
    const bucket = buckets[key];
    if (bucket[bucket.length - 1] !== word) bucket.push(word);
  }

  function indexRhymePart(index, word, rhymePart) {
    pushToBucket(index.vowelBuckets, rhymePart.vowel, word);
    if (MERGED_VOWELS.has(rhymePart.vowel)) {
      pushToBucket(index.vowelBuckets, MERGED_VOWELS.get(rhymePart.vowel), word);
    }
    if (rhymePart.coda.length > 0) {
      pushToBucket(index.codaBuckets, rhymePart.coda.join(' '), word);
    }
  }

  function indexWord(index, word) {
    const rhymeParts = listDistinctRhymeParts(word, index.dictionary[word]);
    if (rhymeParts.length === 0) return;
    index.rhymeParts[word] = rhymeParts;
    for (const rhymePart of rhymeParts) indexRhymePart(index, word, rhymePart);
  }

  // Pronunciations can be read from the start; the buckets fill as
  // indexMoreWords() runs. The editor's gutters only need the pronunciations,
  // so it fills the buckets in slices rather than freezing the page on load.
  function createRhymeIndex(dictionary) {
    return {
      dictionary, rhymeParts: {}, vowelBuckets: {}, codaBuckets: {},
      unindexedWords: Object.keys(dictionary), nextWordAt: 0
    };
  }

  function isRhymeIndexComplete(index) {
    return index.unindexedWords === null;
  }

  // Indexes up to `count` more words, in dictionary order so bucket order
  // matches a build done in one go. Returns whether the index is complete.
  function indexMoreWords(index, count) {
    if (isRhymeIndexComplete(index)) return true;
    const words = index.unindexedWords;
    const stopAt = Math.min(index.nextWordAt + count, words.length);
    for (let i = index.nextWordAt; i < stopAt; i++) indexWord(index, words[i]);
    index.nextWordAt = stopAt;
    if (stopAt === words.length) index.unindexedWords = null;
    return isRhymeIndexComplete(index);
  }

  function completeRhymeIndex(index) {
    indexMoreWords(index, Number.POSITIVE_INFINITY);
  }

  function buildRhymeIndex(dictionary) {
    const index = createRhymeIndex(dictionary);
    completeRhymeIndex(index);
    return index;
  }

  // Object.hasOwn is newer than some iPhones still in use.
  function hasOwnKey(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function hasRhymeEntry(index, word) {
    return hasOwnKey(index.rhymeParts, word);
  }

  // A word the dictionary lacks is read the way the rhyme letters read it
  // ("sayin", "snitches", "firelight"), so the list never says it does not
  // know a word the margin has already lettered.
  function rhymePartsFor(index, word) {
    if (hasRhymeEntry(index, word)) return index.rhymeParts[word];
    const pronunciations = lookupPronunciations(index, word);
    if (!pronunciations) return null;
    const parts = listDistinctRhymeParts(word, pronunciations);
    return parts.length > 0 ? parts : null;
  }

  // ── Rhyme search ──

  // The dictionary has no accents: "café" is "cafe" there.
  function normalizeWord(text) {
    const plain = text.normalize('NFD').replace(ACCENT_MARKS, '');
    return plain.toLowerCase().replace(CURLY_APOSTROPHES, "'").replace(/[^a-z']/g, '');
  }

  function isSamePhonemeList(list1, list2) {
    if (list1.length !== list2.length) return false;
    return list1.every((phoneme, i) => phoneme === list2[i]);
  }

  // Runs for every word in a bucket, so it checks the vowel before building
  // anything.
  function isSameSound(part1, part2) {
    return part1.vowel === part2.vowel
      && isSamePhonemeList(part1.coda, part2.coda)
      && isSamePhonemeList(part1.onset, part2.onset);
  }

  function isStrongerType(type, than) {
    if (than === null) return true;
    return RHYME_TYPE_KEYS.indexOf(type) < RHYME_TYPE_KEYS.indexOf(than);
  }

  // The best way any reading of the target rhymes with any reading of the
  // candidate. A word that sounds just like one reading ("red" for "read") is
  // that word to the ear, so it is not listed under the other reading either.
  function classifyBestRhyme(targets, candidates) {
    let best = null;
    for (const target of targets) {
      for (const candidate of candidates) {
        if (isSameSound(target, candidate)) return null;
        const type = classifyRhyme(target, candidate);
        if (type && isStrongerType(type, best)) best = type;
      }
    }
    return best;
  }

  function classifyBucket(index, targets, words, seen, results) {
    for (const word of words) {
      if (seen.has(word)) continue;
      seen.add(word);
      const type = classifyBestRhyme(targets, index.rhymeParts[word]);
      if (type) results[type].push(word);
    }
  }

  function isListable(word, filters) {
    if (filters.blocklist.has(word)) return false;
    return !filters.englishWords || filters.englishWords.has(word);
  }

  function filterResults(results, filters) {
    for (const { key } of RHYME_TYPES) {
      results[key] = results[key].filter((word) => isListable(word, filters));
    }
  }

  // filters.englishWords and filters.wordRanks may both be null: the editor
  // searches before those lists have arrived rather than making the writer
  // wait for them.
  // A blocked word is never looked up either, so typing one gives no rhymes.
  function findRhymes(index, targetWord, filters) {
    if (filters.blocklist.has(targetWord)) return null;
    // A half-built index would quietly leave rhymes out.
    completeRhymeIndex(index);
    const targets = rhymePartsFor(index, targetWord);
    if (!targets) return null;
    const results = Object.fromEntries(RHYME_TYPES.map(({ key }) => [key, []]));
    const seen = new Set([targetWord]);

    for (const target of targets) {
      const vowelWords = index.vowelBuckets[target.vowel] || [];
      classifyBucket(index, targets, vowelWords, seen, results);
      if (target.coda.length === 0) continue;
      const codaWords = index.codaBuckets[target.coda.join(' ')] || [];
      classifyBucket(index, targets, codaWords, seen, results);
    }
    filterResults(results, filters);
    rankResults(index, targets, results, filters.wordRanks);
    return results;
  }

  // ── Result ranking ──

  // Every word in a group already rhymes the same way, so what orders them is
  // how close they land. Plain alphabetical order buried the usable matches
  // under whatever happened to start with an "a".

  function countPartSyllables(part) {
    return part.onset.filter(isVowel).length
      + part.coda.filter(isVowel).length + STRESSED_VOWEL_COUNT;
  }

  function countSharedCodaStart(coda1, coda2) {
    const limit = Math.min(coda1.length, coda2.length);
    let shared = 0;
    while (shared < limit && coda1[shared] === coda2[shared]) shared++;
    return shared;
  }

  function countSharedCodaEnd(coda1, coda2) {
    const limit = Math.min(coda1.length, coda2.length);
    let shared = 0;
    while (shared < limit
      && coda1[coda1.length - shared - 1] === coda2[coda2.length - shared - 1]) shared++;
    return shared;
  }

  // "cast" against "mask" shares the S opening its coda; "night" against
  // "iced" shares the T closing it. Either one is a sound the ear catches.
  function countSharedCoda(coda1, coda2) {
    return Math.max(countSharedCodaStart(coda1, coda2), countSharedCodaEnd(coda1, coda2));
  }

  // The categories treat AA and AO as one vowel away from an R, which is what
  // lets "hot" list "caught" as a perfect rhyme. Putting exact matches first
  // keeps "not" and "got" ahead of it without dropping it.
  function compareCloseness(entry1, entry2) {
    if (entry1.vowelMiss !== entry2.vowelMiss) return entry1.vowelMiss - entry2.vowelMiss;
    if (entry1.weakerBeat !== entry2.weakerBeat) return entry1.weakerBeat - entry2.weakerBeat;
    if (entry1.sharedCoda !== entry2.sharedCoda) return entry2.sharedCoda - entry1.sharedCoda;
    if (entry1.syllableGap !== entry2.syllableGap) return entry1.syllableGap - entry2.syllableGap;
    if (entry1.rank !== entry2.rank) return entry1.rank < entry2.rank ? -1 : 1;
    if (entry1.word.length !== entry2.word.length) return entry1.word.length - entry2.word.length;
    if (entry1.word !== entry2.word) return entry1.word < entry2.word ? -1 : 1;
    return 0;
  }

  // target is { part, syllables }, counted once per search.
  function toPairEntry(word, rank, target, part) {
    return {
      word,
      rank,
      vowelMiss: part.vowel === target.part.vowel ? 0 : 1,
      // A match on a weaker beat ("SUN-day" for "away") sorts behind one on
      // the main stress.
      weakerBeat: part.weakerBeat || target.part.weakerBeat ? 1 : 0,
      sharedCoda: countSharedCoda(target.part.coda, part.coda),
      syllableGap: Math.abs(target.syllables - countPartSyllables(part))
    };
  }

  // ranks may be null: the editor searches before the word list has arrived,
  // and word length stands in for commonness until it does. A word is placed
  // by its closest pairing of readings, so "need" sits with "seed" under the
  // "reed" reading of "read".
  function toClosenessEntry(context, word) {
    const rank = context.ranks ? context.ranks.get(word) ?? UNRANKED : UNRANKED;
    let closest = null;
    for (const target of context.targets) {
      for (const part of context.index.rhymeParts[word]) {
        const entry = toPairEntry(word, rank, target, part);
        if (closest === null || compareCloseness(entry, closest) < 0) closest = entry;
      }
    }
    return closest;
  }

  function rankByCloseness(context, words) {
    return words
      .map((word) => toClosenessEntry(context, word))
      .sort(compareCloseness)
      .map((entry) => entry.word);
  }

  function toRankingContext(index, targets, ranks) {
    const counted = targets.map(
      (part) => ({ part, syllables: countPartSyllables(part) }));
    return { index, targets: counted, ranks: ranks || null };
  }

  function rankResults(index, targets, results, ranks) {
    const context = toRankingContext(index, targets, ranks);
    for (const { key } of RHYME_TYPES) {
      results[key] = rankByCloseness(context, results[key]);
    }
  }

  // Exposed for the rhyme-page build, which ranks its own word lists with the
  // order the editor uses rather than one of its own.
  function rankRhymeWords(index, targetWord, words, ranks) {
    completeRhymeIndex(index);
    if (!hasRhymeEntry(index, targetWord)) return [...words];
    const context = toRankingContext(index, index.rhymeParts[targetWord], ranks);
    return rankByCloseness(context, words);
  }

  // ── Result tiers ──

  // Closeness orders a group, but it cannot tell "pain" from "legerdemain" or
  // "wayne". Tiers put the words a lyric can use first: common words, then the
  // rest, then names, rare words and crude words, each tier keeping the
  // closeness order.

  // Sounds, not words: "the" and "a" only rhyme in their rare stressed
  // readings, and "uh" leading the list for "love" reads as noise.
  const FILLER_WORDS = new Set(['a', 'an', 'the', 'uh', 'um', 'huh', 'hmm', 'mm', 'er', 'erm']);

  // A word is buried for what it is before how common it is: "fuck" is
  // common, and still not what a rhyme list should open on.
  function isBuriedWord(word, buried) {
    if (FILLER_WORDS.has(word)) return true;
    if (buried.names && buried.names.has(word)) return true;
    return Boolean(buried.crude && buried.crude.has(word));
  }

  function rhymeTier(word, ranks, buried) {
    if (isBuriedWord(word, buried)) return 'buried';
    // Before the word list lands nothing is known about commonness, and
    // burying every word would be the same as burying none.
    if (!ranks) return 'plain';
    const rank = ranks.get(word) ?? UNRANKED;
    if (rank < COMMON_RANK_LIMIT) return 'common';
    return rank < RARE_RANK_LIMIT ? 'plain' : 'buried';
  }

  // ranks, names and crude may each be null, like findRhymes' filters.
  // Returns { word, tier } so the panel can draw common words heavier.
  function tierRhymeWords(words, ranks, names, crude) {
    const buried = { names: names || null, crude: crude || null };
    const tiers = Object.fromEntries(RHYME_TIERS.map((tier) => [tier, []]));
    for (const word of words) {
      const tier = rhymeTier(word, ranks, buried);
      tiers[tier].push({ word, tier });
    }
    return RHYME_TIERS.flatMap((tier) => tiers[tier]);
  }

  // ── Result sorting ──

  // The panel's sort orders. 'closest' is the order findRhymes() and
  // tierRhymeWords() already hand over, so it needs no comparator.
  const RHYME_SORT_ORDERS = ['closest', 'popular', 'alphabetical', 'random'];
  const BURIED_TIER = 'buried';
  // Built once: localeCompare with options builds a collator on every call.
  const ALPHABETICAL_COLLATOR = new Intl.Collator('en', { sensitivity: 'base' });
  const FNV_OFFSET_BASIS = 0x811c9dc5;
  const FNV_PRIME = 0x01000193;
  const FMIX_MULTIPLIER_1 = 0x85ebca6b;
  const FMIX_MULTIPLIER_2 = 0xc2b2ae35;
  const FMIX_SHIFT_1 = 16;
  const FMIX_SHIFT_2 = 13;

  function isRhymeSortOrder(value) {
    return RHYME_SORT_ORDERS.includes(value);
  }

  // FNV-1a over the seed and word, then murmur3's fmix32 so that seeds one
  // character apart ("heart:0", "heart:1") give unrelated keys.
  function shuffleKey(seed, word) {
    const text = seed + ':' + word;
    let hash = FNV_OFFSET_BASIS;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, FNV_PRIME);
    }
    hash ^= hash >>> FMIX_SHIFT_1;
    hash = Math.imul(hash, FMIX_MULTIPLIER_1);
    hash ^= hash >>> FMIX_SHIFT_2;
    hash = Math.imul(hash, FMIX_MULTIPLIER_2);
    hash ^= hash >>> FMIX_SHIFT_1;
    return hash >>> 0;
  }

  // The panel is handed "Heart", "ain’t" or "heart" for the same word
  // depending on the caller; the seed must not change between them.
  function rhymeShuffleSeed(word, shuffleCount) {
    return normalizeWord(word) + ':' + shuffleCount;
  }

  function compareAlphabetical(a, b) {
    return ALPHABETICAL_COLLATOR.compare(a.word, b.word);
  }

  function comparePopularity(ranks) {
    return (a, b) => {
      const rankA = ranks.get(a.word) ?? UNRANKED;
      const rankB = ranks.get(b.word) ?? UNRANKED;
      if (rankA !== rankB) return rankA < rankB ? -1 : 1;
      return compareAlphabetical(a, b);
    };
  }

  // Keys are computed once per entry, not twice per comparison.
  function sortByShuffleKey(entries, seed) {
    const keyed = entries.map((entry) => ({ entry, key: shuffleKey(seed, entry.word) }));
    keyed.sort((a, b) => (a.key - b.key) || compareAlphabetical(a.entry, b.entry));
    return keyed.map(({ entry }) => entry);
  }

  // Buried words stay last, sorted by the same rule. The panel folds them
  // behind their own button, so A–Z starting over there does not read as broken.
  function sortHeadAndTail(entries, sortPart) {
    const head = entries.filter(({ tier }) => tier !== BURIED_TIER);
    const tail = entries.filter(({ tier }) => tier === BURIED_TIER);
    return sortPart(head).concat(sortPart(tail));
  }

  // context is { ranks, seed }. Returns a new array; an unknown order, or
  // Popular before the ranks have loaded, keeps the closeness order.
  function sortRhymeEntries(entries, order, context) {
    const { ranks = null, seed = '' } = context || {};
    if (order === 'popular' && ranks) {
      return sortHeadAndTail(entries, (part) => part.sort(comparePopularity(ranks)));
    }
    if (order === 'alphabetical') {
      return sortHeadAndTail(entries, (part) => part.sort(compareAlphabetical));
    }
    if (order === 'random') {
      return sortHeadAndTail(entries, (part) => sortByShuffleKey(part, seed));
    }
    return entries.slice();
  }

  // ── Pronunciation facts ──

  function hasPronunciation(index, word) {
    return hasOwnKey(index.dictionary, word);
  }

  function getPronunciation(index, word) {
    return index.dictionary[word][0];
  }

  function countSyllables(index, word) {
    return getPronunciation(index, word).filter(isVowel).length;
  }

  // Which syllable carries the stress, counting from 1.
  function getStressedSyllable(index, word) {
    const phonemes = getPronunciation(index, word);
    const stressedIdx = findStressedVowelIndex(phonemes);
    return phonemes.slice(0, stressedIdx + 1).filter(isVowel).length;
  }

  // Lyrics drop letters the dictionary keeps: "runnin'" is "running", and
  // "'round" is "round". A word in single quotes ('goodnight') reads the same.
  function lookupPronunciations(index, word) {
    if (hasPronunciation(index, word)) return index.dictionary[word];
    if (word.endsWith("in'")) {
      const expanded = word.slice(0, -3) + 'ing';
      if (hasPronunciation(index, expanded)) return index.dictionary[expanded];
    }
    if (word.endsWith("'")) {
      const trimmed = word.slice(0, -1);
      if (hasPronunciation(index, trimmed)) return index.dictionary[trimmed];
    }
    const contraction = restoreApostrophe(index, word);
    if (contraction) return index.dictionary[contraction];
    if (!word.startsWith("'")) return guessMissingPronunciations(index, word);
    return lookupPronunciations(index, word.replace(/^'+/, ''));
  }

  // Quick typing drops the apostrophe: "wasnt", "thats", "youre". Only a word
  // the dictionary lacks gets here, so "ill" and "well" keep their own sounds.
  const CONTRACTION_ENDINGS = ["n't", "'s", "'re", "'ve", "'ll", "'d", "'m"];

  function restoreApostrophe(index, word) {
    for (const ending of CONTRACTION_ENDINGS) {
      const bare = ending.replace("'", '');
      if (!word.endsWith(bare)) continue;
      const spelled = word.slice(0, -bare.length) + ending;
      if (hasPronunciation(index, spelled)) return spelled;
    }
    return null;
  }

  // A word the dictionary lacks may be two it has, run together: "firelight",
  // "restingplace", "unreturning". At the end of a line it is heard on its
  // last part, so the first part's beat is made the weaker one. The first
  // part must be 3+ letters or a common prefix, and the last 4+, or 3 after a
  // first part of 4+ ("riverhut"): shorter pieces are mostly dictionary
  // scraps ("fur" + "led" is not "furled"). The most even split wins: "fore"
  // + "land", not "for" + "eland".
  const JOIN_PREFIXES = new Set(['a', 'un', 're', 'mis', 'dis', 'en', 'up']);
  const MIN_JOIN_LAST = 4;
  const MIN_JOIN_FIRST = 3;
  const MIN_SHORT_JOIN_LAST = 3;
  const MIN_FIRST_BEFORE_SHORT_LAST = 4;
  // Unstressed suffixes are not words of their own here: "comradeless" is not
  // "comrade" + a stressed "less".
  const WEAK_SUFFIXES = new Set(['less', 'ness', 'fully']);
  const DROPPED_G = /in$/;

  function isJoinableFirst(index, first) {
    return (first.length >= MIN_JOIN_FIRST || JOIN_PREFIXES.has(first))
      && hasPronunciation(index, first);
  }

  function isJoinableLast(index, last, first) {
    const minLength = first.length >= MIN_FIRST_BEFORE_SHORT_LAST
      ? MIN_SHORT_JOIN_LAST : MIN_JOIN_LAST;
    return last.length >= minLength && !WEAK_SUFFIXES.has(last) && hasPronunciation(index, last);
  }

  function findJoinSplit(index, word) {
    let best = null;
    for (let i = 1; i <= word.length - MIN_SHORT_JOIN_LAST; i++) {
      const first = word.slice(0, i);
      const last = word.slice(i);
      if (!isJoinableFirst(index, first) || !isJoinableLast(index, last, first)) continue;
      const evenness = Math.min(first.length, last.length);
      if (!best || evenness > best.evenness) best = { first, last, evenness };
    }
    return best;
  }

  function toWeakerBeat(phoneme) {
    return phoneme.endsWith('1') ? phoneme.slice(0, -1) + SECONDARY_MARK : phoneme;
  }

  // A known word with an ending added: "furled", "glooms", "ecstasies",
  // "ghosted". Longer spellings are tried first so "-iness" beats "-ness".
  // stemEnd is what the ending replaced: the y of "ecstasy" in "ecstasies".
  const WORD_ENDINGS = [
    { spelling: 'iness', stemEnd: 'y', sound: 'ness' },
    { spelling: 'ness', stemEnd: '', sound: 'ness' },
    { spelling: 'iest', stemEnd: 'y', sound: 'est' },
    { spelling: 'est', stemEnd: '', sound: 'est' },
    { spelling: 'ier', stemEnd: 'y', sound: 'er' },
    { spelling: 'er', stemEnd: '', sound: 'er' },
    { spelling: 'ies', stemEnd: 'y', sound: 's' },
    { spelling: 'ied', stemEnd: 'y', sound: 'ed' },
    { spelling: 'es', stemEnd: '', sound: 's' },
    { spelling: 's', stemEnd: '', sound: 's' },
    { spelling: 'ed', stemEnd: '', sound: 'ed' },
    { spelling: 'ing', stemEnd: '', sound: 'ing' },
    { spelling: 'ly', stemEnd: '', sound: 'ly' }
  ];
  const MIN_STEM_LETTERS = 3;
  // -s is its own syllable after these ("lances"), and -ed after T and D
  // ("ghosted"); after a voiceless sound both are voiceless ("stopped").
  const HISSING_SOUNDS = new Set(['S', 'Z', 'SH', 'ZH', 'CH', 'JH']);
  const VOICELESS_SOUNDS = new Set(['P', 'T', 'K', 'F', 'TH', 'S', 'SH', 'CH']);
  const ED_SYLLABLE_SOUNDS = new Set(['T', 'D']);
  const FIXED_ENDING_SOUNDS = {
    ness: ['N', 'AH0', 'S'],
    est: ['AH0', 'S', 'T'],
    er: ['ER0'],
    ing: ['IH0', 'NG'],
    ly: ['L', 'IY0']
  };

  function endingSounds(sound, stemPhonemes) {
    const last = stripStress(stemPhonemes[stemPhonemes.length - 1]);
    if (sound === 's') {
      if (HISSING_SOUNDS.has(last)) return ['IH0', 'Z'];
      return VOICELESS_SOUNDS.has(last) ? ['S'] : ['Z'];
    }
    if (sound === 'ed') {
      if (ED_SYLLABLE_SOUNDS.has(last)) return ['IH0', 'D'];
      return VOICELESS_SOUNDS.has(last) ? ['T'] : ['D'];
    }
    return FIXED_ENDING_SOUNDS[sound];
  }

  // "vibing" drops the e of "vibe"; "stopped" doubles the p of "stop".
  function stemSpellings(base, stemEnd) {
    if (stemEnd) return [base + stemEnd];
    const spellings = [base, base + 'e'];
    const lastTwo = base.slice(-2);
    if (lastTwo[0] === lastTwo[1]) spellings.push(base.slice(0, -1));
    return spellings;
  }

  function guessFromWordEnding(index, word) {
    for (const ending of WORD_ENDINGS) {
      if (!word.endsWith(ending.spelling)) continue;
      const base = word.slice(0, -ending.spelling.length);
      if (base.length < MIN_STEM_LETTERS) continue;
      const stem = stemSpellings(base, ending.stemEnd).find((s) => hasPronunciation(index, s));
      if (!stem) continue;
      return index.dictionary[stem].map((phonemes) => phonemes.concat(endingSounds(ending.sound, phonemes)));
    }
    return null;
  }

  function guessMissingPronunciations(index, word) {
    // "mornin" with no apostrophe is still "morning".
    if (DROPPED_G.test(word) && hasPronunciation(index, word + 'g')) {
      return index.dictionary[word + 'g'];
    }
    const withEnding = guessFromWordEnding(index, word);
    if (withEnding) return withEnding;
    const split = findJoinSplit(index, word);
    if (!split) return null;
    const first = getPronunciation(index, split.first).map(toWeakerBeat);
    return index.dictionary[split.last].map((last) => first.concat(last));
  }

  // ── Spelling hint ──

  // A tapped word the list does not know is often one slip from a word it
  // does: "proffesor", "thumder", "awya". Only common words are offered.
  // Words up to 7 letters get one slip, longer ones two: two slips turn a
  // short word into another word entirely ("sempre" into "demure").
  const SPELLING_POOL = 30000;
  const MIN_HINT_LETTERS = 4;
  const ONE_SLIP_MAX_LETTERS = 7;
  const FULL_SLIP = 1;

  // A finger landing on the next key ("thumder" for "thunder") is the
  // likeliest slip. It counts half only when choosing between words that are
  // equally close; how close a word must be is counted in full slips.
  const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const NEXT_KEY_SLIP = 0.5;

  function keyPlace(letter) {
    const row = KEY_ROWS.findIndex((keys) => keys.includes(letter));
    return row < 0 ? null : { row, col: KEY_ROWS[row].indexOf(letter) };
  }

  // Each row sits half a key right of the one above, so a key touches the
  // one above it and the one above and to the right.
  function areNextKeys(a, b) {
    const p = keyPlace(a);
    const q = keyPlace(b);
    if (!p || !q) return false;
    if (p.row === q.row) return Math.abs(p.col - q.col) === 1;
    const [upper, lower] = p.row < q.row ? [p, q] : [q, p];
    return lower.row - upper.row === 1 && (upper.col === lower.col || upper.col === lower.col + 1);
  }

  function plainChange(x, y) {
    return x === y ? 0 : FULL_SLIP;
  }

  function keyboardChange(x, y) {
    if (x === y) return 0;
    return areNextKeys(x, y) ? NEXT_KEY_SLIP : FULL_SLIP;
  }

  // Letters changed, added, dropped or swapped with the one beside them,
  // stopping early once the count passes max. changeCost says what a change counts as.
  function countSlips(a, b, max, changeCost) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let before = null;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = changeCost(a[i - 1], b[j - 1]);
        let slips = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
        const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
        if (swapped) slips = Math.min(slips, before[j - 2] + 1);
        row.push(slips);
        rowMin = Math.min(rowMin, slips);
      }
      if (rowMin > max) return max + 1;
      before = prev;
      prev = row;
    }
    return prev[b.length];
  }

  function countSharedStart(a, b) {
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  }

  // Compared in order: full slips, slips with next keys at half, letters
  // shared at the start ("alway" means "always", not "away"). A tie after
  // that goes to the more common word, which the list order reached first.
  function isCloserHint(a, b) {
    if (a.slips !== b.slips) return a.slips < b.slips;
    if (a.keySlips !== b.keySlips) return a.keySlips < b.keySlips;
    return a.shared > b.shared;
  }

  // rankedWords is the frequency-ordered word list; hasRhymes says whether a
  // word would show any.
  function suggestSpelling(word, rankedWords, hasRhymes) {
    if (typeof word !== 'string' || word.length < MIN_HINT_LETTERS) return null;
    const max = word.length <= ONE_SLIP_MAX_LETTERS ? 1 : 2;
    let best = null;
    const pool = Math.min(rankedWords.length, SPELLING_POOL);
    for (let rank = 0; rank < pool; rank++) {
      const candidate = rankedWords[rank];
      if (candidate === word) continue;
      const slips = countSlips(word, candidate, max, plainChange);
      if (slips > max) continue;
      const hint = {
        candidate,
        slips,
        keySlips: countSlips(word, candidate, max, keyboardChange),
        shared: countSharedStart(word, candidate)
      };
      if ((!best || isCloserHint(hint, best)) && hasRhymes(candidate)) best = hint;
    }
    return best ? best.candidate : null;
  }

  // ── Syllable counting ──

  function stripBrackets(text) {
    return text.replace(/\[.*?\]/g, '').replace(/\(.*?\)/g, '');
  }

  function guessSyllables(word) {
    const vowelRuns = word.match(VOWEL_LETTER_RUNS);
    return vowelRuns ? vowelRuns.length : 1;
  }

  // A word the dictionary lacks is counted from the same guess the rhymes
  // use ("furled" is "furl" + d, one beat), and only then from vowel letters.
  function countWordSyllables(index, word) {
    const pronunciations = index ? lookupPronunciations(index, word) : null;
    const count = pronunciations ? pronunciations[0].filter(isVowel).length : 0;
    return count > 0 ? count : guessSyllables(word);
  }

  // index may be null while the dictionary loads; every word is guessed then.
  // Words split where getLastWord() splits them: "love—hate" and "self-made"
  // are two words each, not one the dictionary has never seen.
  function countSyllablesForLine(index, line) {
    if (typeof line !== 'string') return 0;
    const tokens = stripBrackets(line).match(new RegExp(WORD_RUNS_SOURCE, 'g')) || [];
    let total = 0;
    for (const token of tokens) {
      const word = normalizeWord(token);
      if (HAS_LETTER.test(word)) total += countWordSyllables(index, word);
    }
    return total;
  }

  // ── Rhyme scheme ──

  function getLastWord(line) {
    const words = stripBrackets(line).match(new RegExp(WORD_RUNS_SOURCE, 'g'));
    return words ? normalizeWord(words[words.length - 1]) : '';
  }

  function listRhymeParts(pronunciations) {
    const parts = [];
    for (const phonemes of pronunciations) {
      const stressed = extractRhymePart(phonemes);
      const end = extractEndRhymePart(phonemes);
      if (stressed) parts.push(stressed);
      if (end) parts.push(end);
    }
    return parts;
  }

  function scoreRhyme(part1, part2) {
    const type = classifyRhyme(part1, part2);
    return type ? RHYME_STRENGTH[type] || 0 : 0;
  }

  // Only when exactly one word has an unstressed ending: "happy" against "me".
  function scoreCrossRhyme(parts1, parts2) {
    if (parts1.endOnBeat && !parts2.end) return scoreRhyme(parts1.end, parts2.stressed);
    if (!parts1.end && parts2.endOnBeat) return scoreRhyme(parts1.stressed, parts2.end);
    return 0;
  }

  function scoreEndingRhyme(end1, end2) {
    return Math.min(scoreRhyme(end1, end2), ENDING_ONLY_STRENGTH);
  }

  function scorePronunciations(parts1, parts2) {
    const sameTypeScore = Math.max(
      scoreRhyme(parts1.stressed, parts2.stressed),
      scoreEndingRhyme(parts1.end, parts2.end)
    );
    const crossScore = scoreCrossRhyme(parts1, parts2);
    return crossScore >= MIN_CROSS_STRENGTH ? Math.max(sameTypeScore, crossScore) : sameTypeScore;
  }

  function countCodaVowels(part) {
    return part.coda.filter(isVowel).length;
  }

  // "yeah/rather" share a vowel, but "-ther" is a whole extra syllable, so
  // the two are not heard as a rhyme; "okay/take" add only a consonant.
  function hasSameTailSyllables(part1, part2) {
    if (!part1 || !part2) return true;
    return countCodaVowels(part1) === countCodaVowels(part2);
  }

  // classifyRhyme() calls "sky" against "night" additive and "night" against
  // "sky" subtractive; whether a pair is marked must not depend on which word
  // the writer happened to use first.
  function scoreRhymeEitherOrder(part1, part2) {
    return Math.max(scoreRhyme(part1, part2), scoreRhyme(part2, part1));
  }

  // An unstressed ending is heard against a stressed word only where it lands
  // on the beat, at the end of its line: "happy" / "me" rhymes, but the
  // "-ery" of a mid-line "every" is just a weak syllable ("every" / "sea").
  function scoreMarkCrossRhyme(parts1, parts2, isEnd1, isEnd2) {
    if (parts1.endOnBeat && !parts2.end && isEnd1) {
      return scoreRhyme(parts1.end, parts2.stressed);
    }
    if (!parts1.end && parts2.endOnBeat && isEnd2) {
      return scoreRhyme(parts1.stressed, parts2.end);
    }
    return 0;
  }

  // Ending-against-ending is left out: inside a line, two shared suffixes
  // ("starting"/"staying") are not heard as a rhyme the way two line endings are.
  function scoreStressedPronunciations(parts1, parts2, isEnd1, isEnd2) {
    const stressedScore = hasSameTailSyllables(parts1.stressed, parts2.stressed)
      ? scoreRhymeEitherOrder(parts1.stressed, parts2.stressed) : 0;
    const crossScore = scoreMarkCrossRhyme(parts1, parts2, isEnd1, isEnd2);
    return crossScore >= MIN_MARK_CROSS_STRENGTH
      ? Math.max(stressedScore, crossScore) : stressedScore;
  }

  // An unstressed ending can rhyme against another word's beat only when its
  // vowel is a full one.
  function canEndRhymeOnBeat(phonemes, end) {
    return Boolean(end) && !WEAK_ENDING_VOWELS.has(phonemes[findLastVowelIndex(phonemes)]);
  }

  function splitPronunciation(phonemes) {
    const end = extractEndRhymePart(phonemes);
    return {
      stressed: extractRhymePart(phonemes),
      end,
      endOnBeat: canEndRhymeOnBeat(phonemes, end)
    };
  }

  function bestRhymeStrength(index, word1, word2) {
    if (!word1 || !word2) return 0;
    if (word1 === word2) return SAME_WORD_STRENGTH;
    const entries1 = lookupPronunciations(index, word1);
    const entries2 = lookupPronunciations(index, word2);
    if (!entries1 || !entries2) return 0;
    const splits2 = entries2.map(splitPronunciation);
    let best = 0;
    for (const phonemes of entries1) {
      const split1 = splitPronunciation(phonemes);
      for (const split2 of splits2) best = Math.max(best, scorePronunciations(split1, split2));
    }
    return best;
  }

  function candidateVowels(vowel) {
    return MERGED_VOWELS.has(vowel) ? [vowel, MERGED_VOWELS.get(vowel)] : [vowel];
  }

  function collectRhymeVowels(pronunciations) {
    const vowels = [];
    for (const part of listRhymeParts(pronunciations)) {
      if (!vowels.includes(part.vowel)) vowels.push(part.vowel);
    }
    return vowels;
  }

  // A later line only takes the group over when it rhymes strictly better, so
  // ties go to the line heard first.
  function pickStrongerEnding(index, word, candidates, best) {
    let stronger = best;
    for (const candidate of candidates) {
      const strength = bestRhymeStrength(index, word, candidate.word);
      if (strength > stronger.strength) stronger = { strength, label: candidate.label };
    }
    return stronger;
  }

  function findBestLabel(index, word, pronunciations, earlierEndings) {
    let best = { strength: 0, label: UNLABELLED };
    for (const vowel of collectRhymeVowels(pronunciations)) {
      for (const bucketVowel of candidateVowels(vowel)) {
        const candidates = earlierEndings.get(bucketVowel) || [];
        best = pickStrongerEnding(index, word, candidates, best);
      }
    }
    return best.label;
  }

  function recordEnding(earlierEndings, pronunciations, ending) {
    for (const part of listRhymeParts(pronunciations)) {
      if (!earlierEndings.has(part.vowel)) earlierEndings.set(part.vowel, []);
      earlierEndings.get(part.vowel).push(ending);
    }
  }

  function toLabelLetter(label) {
    if (label === UNLABELLED) return '';
    return String.fromCharCode(FIRST_LABEL_CODE + (label % LABEL_COUNT));
  }

  // One letter per line ("A", "B", ...) grouping lines whose last words rhyme;
  // lines with no word get ''. A word the dictionary lacks starts a new group,
  // unless it ended an earlier line too.
  //
  // Only each line's last word counts, so the letters are kept per
  // dictionary by the stanza's last words: typing inside a line, or in
  // another stanza, finds them already worked out.
  const schemeCache = new WeakMap();
  const SCHEME_CACHE_SIZE = 64;

  function computeRhymeScheme(index, lines) {
    if (!index || typeof index !== 'object') {
      return computeRhymeLabels(index, lines).map(toLabelLetter);
    }
    let cache = schemeCache.get(index);
    if (!cache) {
      cache = new Map();
      schemeCache.set(index, cache);
    }
    const key = lines.map(getLastWord).join('\n');
    let scheme = cache.get(key);
    if (!scheme) {
      scheme = computeRhymeLabels(index, lines).map(toLabelLetter);
      if (cache.size >= SCHEME_CACHE_SIZE) cache.delete(cache.keys().next().value);
      cache.set(key, scheme);
    }
    return scheme.slice();
  }

  // A word the dictionary lacks has no sound to compare, but the same made-up
  // word twice is still heard as a repeat.
  function findLineLabel(index, word, pronunciations, earlier) {
    if (pronunciations.length > 0) {
      return findBestLabel(index, word, pronunciations, earlier.endings);
    }
    return earlier.unknownWords.has(word) ? earlier.unknownWords.get(word) : UNLABELLED;
  }

  function recordLineEnding(earlier, pronunciations, ending) {
    recordEnding(earlier.endings, pronunciations, ending);
    if (pronunciations.length === 0 && !earlier.unknownWords.has(ending.word)) {
      earlier.unknownWords.set(ending.word, ending.label);
    }
  }

  // The same grouping as numbers, which unlike letters never wrap: the marks
  // pass needs "A" and the 27th group, also printed "A", kept apart.
  function computeRhymeLabels(index, lines) {
    const earlier = { endings: new Map(), unknownWords: new Map() };
    const labels = [];
    let nextLabel = 0;
    for (const line of lines) {
      const word = getLastWord(line);
      if (!word) {
        labels.push(UNLABELLED);
        continue;
      }
      const pronunciations = lookupPronunciations(index, word) || [];
      const matched = findLineLabel(index, word, pronunciations, earlier);
      const label = matched === UNLABELLED ? nextLabel++ : matched;
      labels.push(label);
      recordLineEnding(earlier, pronunciations, { word, label });
    }
    return labels;
  }

  // ── Internal rhyme marks ──
  // Marks the rhymes inside a line, not just its last word. Design:
  // plans/internal-rhyme-marks.md; the rules as they now stand:
  // plans/internal-rhyme-rules.md. Called once per stanza, mirroring how the
  // caller already calls computeRhymeScheme() per stanza.

  // Additive (3) and above. Pairs are scored in both orders
  // (scoreRhymeEitherOrder()), so subtractive never decides one; assonance
  // and consonance never qualify.
  const MIN_MARK_STRENGTH = 3;
  // Two words form a family only if their lines are this close; a rhyme
  // thirty lines up is not heard as one.
  const MARK_WINDOW_LINES = 4;
  // Per stanza. Ranked by member count, then by summed strength; the rest
  // still get a mark, in faded ink, rather than being silently dropped.
  const MAX_MARKED_FAMILIES = 4;
  // The page's --scheme-N colours. A floating family never takes a colour an
  // end-rhyme family in the same stanza is already drawn in.
  const MARK_COLOR_COUNT = 10;
  const OVERFLOW_FAMILY = -1;
  // app.js draws no word shorter than this (its MIN_WORD_LENGTH), so a mark on
  // "O" or "u" would leave its partner underlined alone.
  const MIN_MARK_LETTERS = 2;

  // A closed grammatical class, not merely common words: "night" and "love"
  // are common too and must stay markable. Contractions are listed without
  // their apostrophe, except where that spelling is a word of its own ("we'll"
  // is not "well") — see isFunctionWord(). Sung fillers are here too: "yeah"
  // against "there" is not a rhyme anyone wrote.
  const FUNCTION_WORDS = new Set([
    'a', 'an', 'the',
    'i', 'me', 'my', 'mine', 'myself', 'you', 'your', 'yours', 'yourself',
    'he', 'him', 'his', 'himself', 'she', 'her', 'hers', 'herself',
    'it', 'its', 'itself', 'we', 'us', 'our', 'ours', 'ourselves',
    'they', 'them', 'their', 'theirs', 'themselves',
    'this', 'that', 'these', 'those', 'who', 'whom', 'whose', 'what', 'which',
    'when', 'where', 'why', 'how', 'then', 'there', 'here',
    'no', 'not', 'all', 'some', 'any', 'each', 'both', 'just', 'too', 'very',
    'in', 'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between',
    'into', 'through', 'during', 'before', 'after', 'above', 'below', 'to',
    'from', 'up', 'down', 'of', 'off', 'over', 'under', 'again', 'further', 'out',
    'and', 'but', 'or', 'nor', 'so', 'yet', 'if', 'because', 'as', 'than',
    'though', 'while', 'unless', 'until',
    'am', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
    'have', 'has', 'had', 'do', 'does', 'did',
    'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'can', 'could',
    'aint', 'cant', 'dont', 'im', 'ill', 'gonna', 'wanna', 'em', 'ya', 'imma',
    'youre', 'theyre', 'ive', 'youve', 'weve', 'theyve', 'id', 'youd', 'hed', 'theyd',
    'youll', 'theyll', 'itll', 'hes', 'shes', 'thats', 'theres', 'whats', 'whos',
    'isnt', 'arent', 'wasnt', 'werent', 'doesnt', 'didnt', 'hasnt', 'havent',
    'wouldnt', 'couldnt', 'shouldnt', 'gotta', 'tryna', 'yall', 'cause', 'cuz', 'til',
    "we'll", "he'll", "she'll", "we'd", "she'd", "won't", "let's",
    'oh', 'ooh', 'ah', 'yeah', 'yea', 'hey', 'whoa', 'woah', 'uh', 'huh',
    'mm', 'hmm', 'na', 'la', 'da', 'ay', 'eh', 'yo'
  ]);

  // Checked as written, for the contractions listed with their apostrophe,
  // then stripped, for the rest ("don't" as "dont", "'cause" as "cause").
  function isFunctionWord(word) {
    return FUNCTION_WORDS.has(word) || FUNCTION_WORDS.has(word.replace(/'/g, ''));
  }

  // A function word only takes a mark as the last word of its line, and only
  // when it rhymes with a word nearby ("drown/around/down"); being grouped
  // with the line by the rhyme scheme alone is not enough, or a line ending
  // "yeah" would be underlined against a scheme letter it barely matches.
  // A word too short to draw may still anchor a family but never takes a mark.
  function isUnmarkable(word, isEarned) {
    return word.length < MIN_MARK_LETTERS || (!isEarned && isFunctionWord(word));
  }

  function isUnmarkableCandidate(candidate) {
    return isUnmarkable(candidate.text, candidate.isEnd && candidate.isLinked);
  }

  function findMaskedRanges(line) {
    const pattern = /\[[^\]]*\]|\([^)]*\)/g;
    const ranges = [];
    let match = pattern.exec(line);
    while (match !== null) {
      ranges.push([match.index, match.index + match[0].length]);
      match = pattern.exec(line);
    }
    return ranges;
  }

  function isMasked(ranges, offset) {
    for (const [start, end] of ranges) {
      if (offset >= start && offset < end) return true;
    }
    return false;
  }

  // Every markable word in a line with its offset, skipping bracketed and
  // parenthesised asides the same way getLastWord() does.
  function tokenizeLine(line) {
    const ranges = findMaskedRanges(line);
    const pattern = new RegExp(WORD_RUNS_SOURCE, 'g');
    const words = [];
    let match = pattern.exec(line);
    while (match !== null) {
      if (!isMasked(ranges, match.index)) {
        words.push({
          start: match.index, end: match.index + match[0].length,
          text: normalizeWord(match[0])
        });
      }
      match = pattern.exec(line);
    }
    return words;
  }

  function hasPrimaryStress(phonemes) {
    return phonemes.some((phoneme) => isVowel(phoneme) && getStress(phoneme) === PRIMARY_STRESS);
  }

  // A pronunciation with no stressed vowel is a word mumbled in passing ("good"
  // as G IH0 D, which would rhyme with "lit"), not how a writer hears it. It
  // is only used for a word that has no other.
  function pronunciationsWorthRhyming(pronunciations) {
    const stressed = pronunciations.filter(hasPrimaryStress);
    return stressed.length > 0 ? stressed : pronunciations;
  }

  // Split once per word, not once per pair: the pair loop is what runs on
  // every keystroke.
  function splitCandidatePronunciations(index, word) {
    const pronunciations = lookupPronunciations(index, word);
    if (!pronunciations) return null;
    return pronunciationsWorthRhyming(pronunciations).map(splitPronunciation);
  }

  // One candidate per markable word: every line's last word (however it
  // pronounces, even a function word — it may anchor another word's family,
  // see seedFamilies()), plus every other word that is not unmarkable.
  function collectCandidates(index, lines, labels) {
    const candidates = [];
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const words = tokenizeLine(lines[lineIdx]);
      for (let w = 0; w < words.length; w++) {
        const isEnd = w === words.length - 1;
        if (!isEnd && isUnmarkable(words[w].text, false)) continue;
        const hasLabel = isEnd && labels[lineIdx] !== UNLABELLED;
        const labelIndex = hasLabel ? labels[lineIdx] : null;
        candidates.push({
          lineIdx, start: words[w].start, end: words[w].end, text: words[w].text,
          isEnd, labelIndex, isLinked: false,
          splits: splitCandidatePronunciations(index, words[w].text)
        });
      }
    }
    return candidates;
  }

  // ── Pair tests ──

  // Whether the longer onset is the shorter one with whole syllables in front:
  // "dislike" is "like" under "dis", but "slight" is not "light" under "s".
  function isPrefixedOnset(longer, shorter) {
    const extra = longer.length - shorter.length;
    if (extra <= 0) return false;
    if (longer.slice(extra).join(' ') !== shorter.join(' ')) return false;
    return longer.slice(0, extra).some(isVowel);
  }

  function hasSameStressedOpening(part1, part2) {
    if (!part1 || !part2) return false;
    if (!vowelsMatch(part1.vowel, part2.vowel)) return false;
    return part1.onset.join(' ') === part2.onset.join(' ')
      || isPrefixedOnset(part1.onset, part2.onset)
      || isPrefixedOnset(part2.onset, part1.onset);
  }

  // The same word twice is a refrain, and so is the same stressed syllable
  // under a prefix or suffix ("way/away", "like/dislike", "keep/keeps") —
  // the call classifyRhyme() already makes for "knight/night". Two different
  // prefixes ("polite/delight") still rhyme.
  function isRepeat(a, b) {
    if (a.text === b.text) return true;
    if (!a.splits || !b.splits) return false;
    return a.splits.some((split1) => b.splits.some(
      (split2) => hasSameStressedOpening(split1.stressed, split2.stressed)));
  }

  // The strongest pairing of one pronunciation of each word, with which ones.
  function bestPronunciationMatch(a, b) {
    let best = { strength: 0, first: NOT_FOUND, second: NOT_FOUND };
    a.splits.forEach((split1, first) => {
      b.splits.forEach((split2, second) => {
        const strength = scoreStressedPronunciations(split1, split2, a.isEnd, b.isEnd);
        if (strength > best.strength) best = { strength, first, second };
      });
    });
    return best;
  }

  // null when the pair does not rhyme well enough to mark; otherwise the
  // match, whose strength feeds the ranking in assignFloatingColors().
  function findMarkableMatch(a, b) {
    if (!a.splits || !b.splits) return null;
    const match = bestPronunciationMatch(a, b);
    return match.strength >= MIN_MARK_STRENGTH ? match : null;
  }

  // Words further apart than the window are never compared, so they are
  // neither a rhyme nor a clash.
  function isWithinWindow(a, b) {
    return Math.abs(a.lineIdx - b.lineIdx) <= MARK_WINDOW_LINES;
  }

  // Whether two words may sit in one family: they rhyme, or they are a repeat
  // of one another (which never counts as a clash), or they are too far apart
  // to be heard together.
  function isCompatible(a, b) {
    return !isWithinWindow(a, b) || isRepeat(a, b) || findMarkableMatch(a, b) !== null;
  }

  // ── Families: union-find over candidates ──

  function find(parent, i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }

  function joinRoots(families, rootA, rootB) {
    families.parent[rootA] = rootB;
    families.members.get(rootB).push(...families.members.get(rootA));
    families.members.delete(rootA);
    const anchorA = families.anchorOf.get(rootA);
    if (anchorA === undefined) return;
    families.anchorOf.set(rootB, anchorA);
    families.anchorOf.delete(rootA);
  }

  // Lines sharing a scheme letter start already joined, each family carrying
  // that letter's index as its anchor. computeRhymeLabels() is called
  // unchanged for this, so turning marks on never moves a letter.
  function seedFamilies(candidates) {
    const families = {
      parent: candidates.map((_, i) => i),
      members: new Map(candidates.map((_, i) => [i, [i]])),
      anchorOf: new Map()
    };
    const firstWithLabel = new Map();
    candidates.forEach(({ labelIndex }, i) => {
      if (labelIndex === null) return;
      if (!firstWithLabel.has(labelIndex)) firstWithLabel.set(labelIndex, i);
      const root = find(families.parent, firstWithLabel.get(labelIndex));
      if (root !== i) joinRoots(families, i, root);
      families.anchorOf.set(root, labelIndex);
    });
    return families;
  }

  // A word bridging two different end-rhyme families would make the gutter
  // and the underlines disagree about which lines rhyme.
  function hasConflictingAnchors(families, rootA, rootB) {
    const anchorA = families.anchorOf.get(rootA);
    const anchorB = families.anchorOf.get(rootB);
    return anchorA !== undefined && anchorB !== undefined && anchorA !== anchorB;
  }

  // Chaining is transitive but rhyme is not: way ~ paint and way ~ shade are
  // each a rhyme, paint ~ shade is only assonance. A family is only ever
  // joined to another when every word in one that is close enough to be heard
  // with a word in the other also rhymes with it.
  function areFamiliesCompatible(candidates, membersA, membersB) {
    for (const i of membersA) {
      for (const j of membersB) {
        if (!isCompatible(candidates[i], candidates[j])) return false;
      }
    }
    return true;
  }

  // True when a and b end up in one family, whether or not this call joined them.
  function tryLink(families, candidates, a, b) {
    const rootA = find(families.parent, a);
    const rootB = find(families.parent, b);
    if (rootA === rootB) return true;
    if (hasConflictingAnchors(families, rootA, rootB)) return false;
    const membersA = families.members.get(rootA);
    const membersB = families.members.get(rootB);
    if (!areFamiliesCompatible(candidates, membersA, membersB)) return false;
    joinRoots(families, rootA, rootB);
    return true;
  }

  // A word is said one way, so once it links it keeps that pronunciation —
  // otherwise "re" (ray/ree) would join "say" and "feel" into one family.
  function pinPronunciations(a, b, match) {
    a.splits = [a.splits[match.first]];
    b.splits = [b.splits[match.second]];
  }

  function linkPair(families, candidates, i, j, linkStrength) {
    const a = candidates[i];
    const b = candidates[j];
    const match = findMarkableMatch(a, b);
    if (!match || !tryLink(families, candidates, i, j)) return;
    pinPronunciations(a, b, match);
    a.isLinked = true;
    b.isLinked = true;
    linkStrength[i] = Math.max(linkStrength[i], match.strength);
    linkStrength[j] = Math.max(linkStrength[j], match.strength);
  }

  // Candidates are in line order, so once a pair is further apart than the
  // window every later pair started from the same left side is too.
  function collectMarkablePairs(candidates) {
    const pairs = [];
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        if (candidates[j].lineIdx - candidates[i].lineIdx > MARK_WINDOW_LINES) break;
        if (isRepeat(candidates[i], candidates[j])) continue;
        const match = findMarkableMatch(candidates[i], candidates[j]);
        if (!match) continue;
        pairs.push({
          i, j, strength: match.strength,
          distance: candidates[j].lineIdx - candidates[i].lineIdx
        });
      }
    }
    return pairs;
  }

  // Strongest rhymes first, then nearest: when a family would have to give up
  // a word to stay consistent, it is the one with the weaker or further link.
  // Array.sort is stable, so equal pairs stay in the order they were read.
  function linkCandidates(candidates, families, linkStrength) {
    const pairs = collectMarkablePairs(candidates)
      .sort((p, q) => q.strength - p.strength || p.distance - q.distance);
    for (const { i, j } of pairs) linkPair(families, candidates, i, j, linkStrength);
  }

  // ── Colours and projection ──

  // A word that can't be marked doesn't count as something to rhyme with — a
  // word whose only partner in the group is a one-letter word is not marked,
  // even though that word may still sit in the group as its anchor. So a
  // group needs at least two distinct markable words to be a family.
  function groupQualifies(members, candidates) {
    const texts = new Set();
    for (const i of members) {
      const c = candidates[i];
      if (!isUnmarkableCandidate(c)) texts.add(c.text);
    }
    return texts.size >= 2;
  }

  function groupFirstAppearance(members, candidates) {
    let best = null;
    for (const i of members) {
      const c = candidates[i];
      if (!best || c.lineIdx < best.lineIdx || (c.lineIdx === best.lineIdx && c.start < best.start)) {
        best = c;
      }
    }
    return best;
  }

  // The smallest colour not already drawn by a *marked* end-rhyme family. A
  // pass-1 label that never turns into a mark (a lone line ending nothing
  // else rhymes with) reserves nothing, which is what keeps floating
  // families' colours from shifting every time an unrelated line is appended.
  // With every colour spoken for, the family is marked as overflow.
  function nextAvailableColorIndex(usedColors, taken) {
    for (let i = 0; i < MARK_COLOR_COUNT; i++) {
      if (usedColors.has(i) || taken.has(i)) continue;
      taken.add(i);
      return i;
    }
    return OVERFLOW_FAMILY;
  }

  // Rank decides which floating families get a colour at all; it does not
  // decide which colour. A family growing by one word could otherwise
  // overtake its neighbour and swap two colours across the whole stanza.
  function assignFloatingColors(floatingGroups, usedColors) {
    const ranked = floatingGroups.slice().sort((a, b) => {
      if (b.rank.memberCount !== a.rank.memberCount) return b.rank.memberCount - a.rank.memberCount;
      return b.rank.summedStrength - a.rank.summedStrength;
    });
    const coloured = ranked.slice(0, MAX_MARKED_FAMILIES);
    const overflow = ranked.slice(MAX_MARKED_FAMILIES);

    const taken = new Set();
    coloured
      .slice()
      .sort((a, b) => a.firstAppearance.lineIdx - b.firstAppearance.lineIdx
        || a.firstAppearance.start - b.firstAppearance.start)
      .forEach((group) => {
        group.family = nextAvailableColorIndex(usedColors, taken);
      });

    overflow.forEach((group) => { group.family = OVERFLOW_FAMILY; });
  }

  // How well a word rhymes with the least good match among the family words it
  // is heard against — a repeat of its own sound does not count. A line ending
  // with no such partner in range sits in the family only through its scheme
  // letter, so it is judged by its closest match among the far ones instead:
  // "cat" ten lines above "hat" is still a perfect rhyme. A word with no
  // partner at all keeps the strength it was linked with.
  function weakestLinkStrength(i, members, candidates, linkStrength) {
    const word = candidates[i];
    let weakest = Infinity;
    let bestFar = -Infinity;
    for (const j of members) {
      const other = candidates[j];
      if (j === i || !word.splits || !other.splits || isRepeat(word, other)) continue;
      const strength = bestPronunciationMatch(word, other).strength;
      if (isWithinWindow(word, other)) weakest = Math.min(weakest, strength);
      else bestFar = Math.max(bestFar, strength);
    }
    if (weakest !== Infinity) return weakest;
    return bestFar === -Infinity ? linkStrength[i] : bestFar;
  }

  // Unmarkable words never take a mark, even as a family's largest member —
  // they may still anchor the family (seedFamilies()) so the words that do
  // rhyme with them keep the right colour. A mark is slant unless the word
  // rhymes perfectly with everything it is heard against.
  function projectGroup(members, candidates, family, linkStrength, marks) {
    for (const i of members) {
      const c = candidates[i];
      if (isUnmarkableCandidate(c)) continue;
      const isSlant = weakestLinkStrength(i, members, candidates, linkStrength) < RHYME_STRENGTH.perfect;
      marks[c.lineIdx].push({ start: c.start, end: c.end, family, isSlant });
    }
  }

  function assignAndProjectMarks(candidates, families, linkStrength, marks) {
    const floatingGroups = [];
    const usedColors = new Set();
    const anchoredQualifying = [];
    for (const [root, members] of families.members) {
      if (!groupQualifies(members, candidates)) continue;
      const anchorLabel = families.anchorOf.get(root);
      if (anchorLabel !== undefined) {
        usedColors.add(anchorLabel % MARK_COLOR_COUNT);
        anchoredQualifying.push({ members, anchorLabel });
        continue;
      }
      const summedStrength = members.reduce((sum, i) => sum + linkStrength[i], 0);
      floatingGroups.push({
        members,
        rank: { memberCount: members.length, summedStrength },
        firstAppearance: groupFirstAppearance(members, candidates)
      });
    }
    for (const { members, anchorLabel } of anchoredQualifying) {
      projectGroup(members, candidates, anchorLabel, linkStrength, marks);
    }
    assignFloatingColors(floatingGroups, usedColors);
    for (const group of floatingGroups) {
      projectGroup(group.members, candidates, group.family, linkStrength, marks);
    }
  }

  // Lines in, marks out ({ start, end, family, isSlant }: isSlant when the word
  // does not rhyme perfectly with every word it is heard against). Offsets are
  // within their line; the caller knows where its lines start. Pass 1 is the rhyme scheme, unchanged, which both
  // supplies the returned labels and seeds the families pass 2 grows from —
  // see seedFamilies() and tryLink(). A mark's family is its own number, which
  // can run past MARK_COLOR_COUNT for end-rhyme families; the page wraps it
  // onto its colours the way the gutter does.
  function groupRhymeMarks(index, lines) {
    const labels = computeRhymeLabels(index, lines);
    const candidates = collectCandidates(index, lines, labels);
    const families = seedFamilies(candidates);
    const linkStrength = new Array(candidates.length).fill(0);
    linkCandidates(candidates, families, linkStrength);
    const marks = lines.map(() => []);
    assignAndProjectMarks(candidates, families, linkStrength, marks);
    return { labels: labels.map(toLabelLetter), marks };
  }

  const RhymeCore = {
    RHYME_TYPES,
    WORD_CHARS,
    normalizeWord,
    extractRhymePart,
    extractEndRhymePart,
    classifyRhyme,
    createRhymeIndex,
    indexMoreWords,
    isRhymeIndexComplete,
    buildRhymeIndex,
    hasRhymeEntry,
    findRhymes,
    rankRhymeWords,
    tierRhymeWords,
    RHYME_SORT_ORDERS,
    isRhymeSortOrder,
    sortRhymeEntries,
    shuffleKey,
    rhymeShuffleSeed,
    countSyllables,
    getStressedSyllable,
    countSyllablesForLine,
    computeRhymeScheme,
    groupRhymeMarks,
    FUNCTION_WORDS,
    OVERFLOW_FAMILY,
    suggestSpelling
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = RhymeCore;
  } else {
    root.RhymeCore = RhymeCore;
  }
})(this);
