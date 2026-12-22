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
    description: 'LyricLike vs RhymeZone: write your lyrics with rhymes one click away, syllables counted on every line and your rhyme scheme marked. Free, no ads.',
    shareDescription: 'Rhymes one click away, syllables counted on every line and your rhyme scheme marked, all on the page you write on.',
    lede: 'RhymeZone makes you leave your song to find a rhyme. LyricLike puts the rhymes right next to your lyrics, counts every syllable and marks your rhyme scheme while you write. Free, no ads, no sign-up.',
    verseCaption: "What RhymeZone can't show you: your own verse, with syllable counts, rhyme letters and internal rhymes marked.",
    steps: {
      heading: 'One click instead of six steps',
      rival: [
        'Stop writing',
        'Open a new tab',
        'Type the word',
        'Pick one from the list',
        'Go back to your lyrics',
        'Find your place and type the rhyme',
      ],
      ours: "Click the word. Click a rhyme. It's in your line.",
    },
    // Each row: what is compared, LyricLike, the rival.
    wins: [
      ['A page to write your lyrics on', 'Yes', 'No'],
      ['Rhymes for any word in your lyrics', 'One click', 'Search for it'],
      ['Drop a rhyme into your line', 'One click, capitals kept', 'Copy and paste'],
      ['See what a rhyme means', 'Rest the pointer on it', 'A separate search'],
      ['Syllables counted on every line', 'Yes, as you write', 'No'],
      ['Rhyme scheme marked', 'Yes', 'No'],
      ['Internal rhymes highlighted', 'Yes', 'No'],
      ['Near rhymes', 'Six kinds, color coded', 'A separate search'],
      ['Your lyrics saved, on any device', 'Yes, free account', 'No'],
      ['Write with a friend live', 'Yes', 'No'],
      ['Ads', 'None', 'Yes'],
    ],
    losses: [
      ['Thesaurus and other word tools', 'No', 'Yes'],
    ],
    closing: [
      {
        heading: 'Made for writing songs',
        text: "A rhyming dictionary gives you a list. A song needs more. LyricLike counts syllables on each line, labels your rhyme scheme and marks rhymes inside lines, right on the page you're writing.",
      },
      {
        heading: 'Still want a thesaurus?',
        text: 'RhymeZone is a fine word reference. Keep it for synonyms. Write the song in LyricLike.',
      },
    ],
  },
  {
    slug: 'masterwriter',
    rival: 'MasterWriter',
    title: 'A free MasterWriter alternative for writing lyrics',
    description: 'LyricLike vs MasterWriter: a free lyric editor with no sign-up that counts syllables, marks your rhyme scheme and puts rhymes one click away.',
    shareDescription: 'Free, no sign-up, and it checks your syllables and rhyme scheme as you write.',
    lede: 'MasterWriter asks you to buy a license before you write a line. LyricLike opens in your browser for free, with no sign-up, and checks your syllables and rhyme scheme while you write.',
    verseCaption: 'Your verse in LyricLike: syllable counts, rhyme letters and internal rhymes marked as you write.',
    steps: {
      heading: 'Start in one step instead of four',
      rival: [
        'Buy a license',
        'Make an account',
        'Log in',
        'Start writing',
      ],
      ours: 'Open the page and write. No account needed.',
    },
    beforeTable: {
      heading: 'LyricLike checks your verse',
      text: "A big dictionary helps when you know what you're looking for. LyricLike also tells you what you didn't think to look for: a line that runs two syllables long, a rhyme scheme that slipped, or a rhyme hiding inside a line. It's all on the page you're writing.",
    },
    wins: [
      ['Start writing', 'Free, no sign-up', 'Buy a license first'],
      ['Rhymes for any word in your lyrics', 'One click', 'Search the dictionary'],
      ['Drop a rhyme into your line', 'One click, capitals kept', 'Not listed'],
      ['Syllables counted on every line', 'Yes, as you write', 'Not listed'],
      ['Rhyme scheme marked', 'Yes', 'Not listed'],
      ['Internal rhymes highlighted', 'Yes', 'Not listed'],
      ['Near rhymes', 'Six kinds, color coded', 'Three filters: perfect, close, wide'],
      ['Write with a friend live', 'Yes', 'Not listed'],
      ['Use it on two devices at once', 'Yes', 'One at a time'],
    ],
    losses: [
      ['Thesaurus, phrases and figures of speech', 'No', 'Yes'],
    ],
    hasNotListedNote: true,
    closing: [
      {
        heading: 'Made for writing the song',
        text: 'MasterWriter is a reference library first. LyricLike is a writing page first. The rhymes sit next to your lyrics, so you click a word, pick a rhyme, and keep going.',
      },
      {
        heading: 'Where MasterWriter is deeper',
        text: "If you want a thesaurus, a phrase book and a list of figures of speech in one place, MasterWriter has more of them. For writing the song itself, start with LyricLike. It's free to try.",
      },
    ],
  },
  {
    slug: 'rhymebrain',
    rival: 'RhymeBrain',
    title: 'The RhymeBrain alternative built for writing lyrics',
    description: 'LyricLike vs RhymeBrain: click a rhyme and it goes into your line, with syllables counted on every line and your rhyme scheme marked. Free.',
    shareDescription: 'Click a rhyme and it goes into your line, with syllables counted and your rhyme scheme marked as you write.',
    lede: 'RhymeBrain shows you rhymes. LyricLike puts them in your line with one click, counts every syllable and marks your rhyme scheme while you write. Free, no ads, no sign-up.',
    verseCaption: "What a plain text box can't show you: syllable counts, rhyme letters and internal rhymes, marked as you write.",
    steps: {
      heading: 'Click instead of retype',
      rival: [
        'Put your cursor on the word',
        'Find a rhyme in the list',
        'Select the old word',
        'Type the new one',
      ],
      ours: "Click the word. Click a rhyme. It's in your line.",
    },
    wins: [
      ['A page to write your lyrics on', 'With counts and marks built in', 'A plain text box'],
      ['Drop a rhyme into your line', 'One click, capitals kept', 'Type it yourself'],
      ['See what a rhyme means', 'Rest the pointer on it', 'Not listed'],
      ['Syllables counted on every line', 'Yes, as you write', 'No'],
      ['Rhyme scheme marked', 'Yes', 'No'],
      ['Internal rhymes highlighted', 'Yes', 'No'],
      ['Near rhymes', 'Six kinds, color coded', 'One "almost rhyme" list'],
      ['Your lyrics saved, on any device', 'Yes, free account', 'No accounts'],
      ['Write with a friend live', 'Yes', 'No'],
    ],
    losses: [
      ['Other languages', 'English only', 'Yes'],
    ],
    hasNotListedNote: true,
    closing: [
      {
        heading: 'Made for writing songs',
        text: "A rhyme list gives you options. A song needs more. LyricLike counts syllables on each line, labels your rhyme scheme and marks rhymes inside lines, right on the page you're writing.",
      },
      {
        heading: 'Writing in another language?',
        text: 'RhymeBrain covers French, Spanish, German and more. For songs in English, write them in LyricLike.',
      },
    ],
  },
  {
    slug: 'rhymegenie',
    rival: 'Rhyme Genie',
    title: 'A Rhyme Genie alternative that runs in your browser',
    description: 'LyricLike vs Rhyme Genie: a free lyric editor in any browser that counts syllables, marks your rhyme scheme and puts rhymes one click away.',
    shareDescription: 'Free, no download, and it checks your syllables and rhyme scheme as you write.',
    lede: 'Rhyme Genie is an app for Mac, iPhone and iPad that finds rhymes. LyricLike is a page you write your lyrics on, in any browser, for free. It checks your syllables and rhyme scheme while you write.',
    verseCaption: 'Your verse in LyricLike: syllable counts, rhyme letters and internal rhymes marked as you write.',
    steps: {
      heading: 'Start in one step',
      rival: [
        'Use a Mac, iPhone or iPad',
        'Get the app from the App Store',
        'Search for a rhyme',
        'Take it back to your lyrics',
      ],
      ours: 'Open the page and write. Any computer or phone, no account needed.',
    },
    beforeTable: {
      heading: 'LyricLike checks your verse',
      text: "A rhyme finder answers the question you ask it. LyricLike also tells you what you didn't think to ask: a line that runs two syllables long, a rhyme scheme that slipped, or a rhyme hiding inside a line. It's all on the page you're writing.",
    },
    wins: [
      ['Where it runs', 'Any browser, Windows included, plus an iPhone app', 'Mac, iPhone and iPad'],
      ['A page to write your lyrics on', 'With counts and marks built in', 'Not listed'],
      ['Drop a rhyme into your line', 'One click, capitals kept', 'Not listed'],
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
        heading: 'Made for writing the song',
        text: 'Rhyme Genie is a rhyme search first. LyricLike is a writing page first. The rhymes sit next to your lyrics, so you click a word, pick a rhyme, and keep going.',
      },
      {
        heading: 'Where Rhyme Genie is deeper',
        text: "Rhyme Genie sorts rhymes into 30 kinds, finds rhymes that span several syllables, and has a large thesaurus. If you want to dig through every possible rhyme on a Mac, it goes further. For writing the song itself, in any browser, start with LyricLike. It's free to try.",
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
