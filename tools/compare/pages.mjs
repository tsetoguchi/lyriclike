// The words on each comparison page. render.mjs holds the shared layout.
// After an edit here, run: node tools/compare/build.mjs
//
// Every claim about a rival comes from its own site. A cell nobody could
// confirm says "Not listed", and `hasNotListedNote` explains that under the
// table.

export const COMPARE_PAGES = [
  {
    slug: 'rhymezone',
    rival: 'RhymeZone',
    title: 'The RhymeZone alternative built for writing lyrics',
    description: 'LyricLike vs RhymeZone: a lyric editor that counts syllables on every line and marks your rhyme scheme. Click a word to see its rhymes. Free, no ads.',
    shareDescription: 'LyricLike counts syllables on every line and marks your rhyme scheme as you write. Click a word to see its rhymes.',
    lede: 'RhymeZone makes you leave your song to find a rhyme. LyricLike puts the rhymes right next to your lyrics, counts every syllable and marks your rhyme scheme while you write. Free, no ads, no sign-up.',
    verse: {
      heading: 'Syllables and rhymes as you write',
      text: 'LyricLike counts the syllables on each line, puts the same letter on lines that rhyme and colors the words that rhyme inside them.',
    },
    steps: {
      heading: 'Three steps instead of six',
      rival: [
        'Stop writing',
        'Open a new tab',
        'Type the word',
        'Pick one from the list',
        'Go back to your lyrics',
        'Find your place and type the rhyme',
      ],
      ours: [
        'Click the word',
        'Pick one from the list beside it',
        'Type the rhyme',
      ],
    },
    // Each row: what is compared, LyricLike, the rival.
    wins: [
      ['A page to write your lyrics on', 'Yes', 'No'],
      ['Rhymes for any word in your lyrics', 'One click', 'Search for it'],
      ['See what a rhyme means', 'Click it', 'A separate search'],
      ['Syllables counted on every line', 'Yes, as you write', 'No'],
      ['Rhyme scheme marked', 'Yes', 'No'],
      ['Internal rhymes highlighted', 'Yes', 'No'],
      ['Near rhymes', 'Five kinds, color coded', 'A separate search'],
      ['Your lyrics saved, on any device', 'Yes, free account', 'No'],
      ['Write with a friend live', 'Yes', 'No'],
      ['Ads', 'None', 'Yes'],
    ],
    losses: [
      ['Thesaurus and other word tools', 'No', 'Yes'],
    ],
    closing: [
      {
        heading: 'What RhymeZone does better',
        text: "RhymeZone has a thesaurus and other word tools, and LyricLike doesn't. Use it to find synonyms.",
      },
    ],
  },
  {
    slug: 'masterwriter',
    rival: 'MasterWriter',
    title: 'A free MasterWriter alternative for writing lyrics',
    description: 'LyricLike vs MasterWriter: a lyric editor that counts syllables and marks your rhyme scheme. Click a word to see its rhymes. Free, no sign-up.',
    shareDescription: 'LyricLike counts syllables and marks your rhyme scheme as you write. Free, no sign-up.',
    lede: 'MasterWriter asks you to buy a license before you write a line. LyricLike opens in your browser for free, with no sign-up, and checks your syllables and rhyme scheme while you write.',
    verse: {
      heading: 'LyricLike checks your verse',
      text: 'LyricLike counts the syllables on each line, so you can see when one runs two syllables long. Lines that rhyme get the same letter, so you can see where the rhyme scheme breaks. Words that rhyme inside the lines get a color.',
    },
    steps: {
      heading: 'Start in one step instead of four',
      rival: [
        'Buy a license',
        'Make an account',
        'Log in',
        'Start writing',
      ],
      ours: ['Open the page and write. No account needed.'],
    },
    wins: [
      ['Start writing', 'Free, no sign-up', 'Buy a license first'],
      ['Rhymes for any word in your lyrics', 'One click', 'Search the dictionary'],
      ['Syllables counted on every line', 'Yes, as you write', 'Not listed'],
      ['Rhyme scheme marked', 'Yes', 'Not listed'],
      ['Internal rhymes highlighted', 'Yes', 'Not listed'],
      ['Near rhymes', 'Five kinds, color coded', 'Three filters: perfect, close, wide'],
      ['Write with a friend live', 'Yes', 'Not listed'],
      ['Use it on two devices at once', 'Yes', 'One at a time'],
    ],
    losses: [
      ['Thesaurus, phrases and figures of speech', 'No', 'Yes'],
    ],
    hasNotListedNote: true,
    closing: [
      {
        heading: 'Rhymes next to your lyrics',
        text: 'MasterWriter is a reference library. LyricLike is a page you write on. Click a word in your lyrics and its rhymes show beside them.',
      },
      {
        heading: 'What MasterWriter does better',
        text: "MasterWriter has a thesaurus, a phrase book and a list of figures of speech in one place. LyricLike has none of these.",
      },
    ],
  },
  {
    slug: 'rhymebrain',
    rival: 'RhymeBrain',
    title: 'The RhymeBrain alternative built for writing lyrics',
    description: 'LyricLike vs RhymeBrain: a lyric editor that shows rhymes next to your lyrics, counts syllables on every line and marks your rhyme scheme. Free.',
    shareDescription: 'LyricLike shows rhymes next to your lyrics. It counts syllables and marks your rhyme scheme as you write.',
    lede: 'RhymeBrain shows you rhymes. LyricLike shows them next to your lyrics, and it counts every syllable and marks your rhyme scheme while you write. Free, no ads, no sign-up.',
    verse: {
      heading: 'Syllables and rhymes as you write',
      text: 'LyricLike counts the syllables on each line, puts the same letter on lines that rhyme and colors the words that rhyme inside them.',
    },
    wins: [
      ['A page to write your lyrics on', 'With counts and marks built in', 'A plain text box'],
      ['See what a rhyme means', 'Click it', 'Not listed'],
      ['Syllables counted on every line', 'Yes, as you write', 'No'],
      ['Rhyme scheme marked', 'Yes', 'No'],
      ['Internal rhymes highlighted', 'Yes', 'No'],
      ['Near rhymes', 'Five kinds, color coded', 'One "almost rhyme" list'],
      ['Your lyrics saved, on any device', 'Yes, free account', 'No accounts'],
      ['Write with a friend live', 'Yes', 'No'],
    ],
    losses: [
      ['Other languages', 'English only', 'Yes'],
    ],
    hasNotListedNote: true,
    closing: [
      {
        heading: 'What RhymeBrain does better',
        text: 'RhymeBrain covers French, Spanish, German and more. LyricLike only finds rhymes in English.',
      },
    ],
  },
  {
    slug: 'rhymegenie',
    rival: 'Rhyme Genie',
    title: 'A Rhyme Genie alternative that runs in your browser',
    description: 'LyricLike vs Rhyme Genie: a free lyric editor in any browser that counts syllables and marks your rhyme scheme. Click a word to see its rhymes.',
    shareDescription: 'LyricLike counts syllables and marks your rhyme scheme as you write. Free, no download.',
    lede: 'Rhyme Genie is an app for Mac, iPhone and iPad that finds rhymes. LyricLike is a page you write your lyrics on, in any browser, for free. It checks your syllables and rhyme scheme while you write.',
    verse: {
      heading: 'LyricLike checks your verse',
      text: 'LyricLike counts the syllables on each line, so you can see when one runs two syllables long. Lines that rhyme get the same letter, so you can see where the rhyme scheme breaks. Words that rhyme inside the lines get a color.',
    },
    steps: {
      heading: 'Start in one step',
      rival: [
        'Use a Mac, iPhone or iPad',
        'Get the app from the App Store',
        'Search for a rhyme',
        'Take it back to your lyrics',
      ],
      ours: ['Open the page and write. Any computer or phone, no account needed.'],
    },
    wins: [
      ['Where it runs', 'Any browser, Windows included, plus an iPhone app', 'Mac, iPhone and iPad'],
      ['A page to write your lyrics on', 'With counts and marks built in', 'Not listed'],
      ['Syllables counted on every line', 'Yes, as you write', 'Not listed'],
      ['Rhyme scheme marked', 'Yes', 'Not listed'],
      ['Internal rhymes highlighted', 'Yes', 'Not listed'],
      ['Your lyrics saved, on any device', 'Yes, free account', 'Not listed'],
      ['Write with a friend live', 'Yes', 'Not listed'],
    ],
    losses: [
      ['Kinds of rhyme', 'Six, color coded', '30'],
      ['Rhymes that span several syllables', 'No', 'Yes'],
      ['Thesaurus', 'No', 'Yes'],
    ],
    hasNotListedNote: true,
    closing: [
      {
        heading: 'Rhymes next to your lyrics',
        text: 'In Rhyme Genie you search for a word. In LyricLike you click a word in your lyrics and its rhymes show beside them.',
      },
      {
        heading: 'What Rhyme Genie does better',
        text: "Rhyme Genie sorts rhymes into 30 kinds, finds rhymes that span several syllables, and has a large thesaurus. LyricLike sorts them into six kinds, and has no thesaurus or multi-syllable search.",
      },
    ],
  },
];

// The public address. _redirects serves the file in compare/ here, so the
// addresses search engines know never change.
export function comparePath({ slug }) {
  return `/${slug}-alternative/`;
}

export function compareFile({ slug }) {
  return `compare/${slug}.html`;
}
