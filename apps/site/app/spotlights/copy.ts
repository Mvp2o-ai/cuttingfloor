// /spotlights in words, for the page and its Markdown twin: spotlight videos (one person's story,
// narrated, with their own words and music) made with cuttingfloor and posted on YouTube, the
// prompt behind each, and what an agent does with one.

export const TITLE = 'Make a player spotlight with AI, from one prompt';
export const DESCRIPTION =
  'A narrated spotlight on any player or person, from one prompt: your AI researches their story, finds the footage, writes and voices the script, scores it and cuts it on cuttingfloor. Three we made and posted on YouTube, and the prompts behind them.';

export type Spotlight = {
  slug: string;
  /** The YouTube video id. */
  youtube: string;
  title: string;
  kind: string;
  channel: string;
  length: string;
  poster: string;
  blurb: string;
  /** A prompt that asks for it in one go: everything the make-a-spotlight skill asks up front. */
  prompt: string;
};

export const SPOTLIGHTS: Spotlight[] = [
  {
    slug: 'mitchell-robinson',
    youtube: 'dcdOSwJDNRk',
    title: 'Mitchell Robinson: Two Cups, One Ring, and a Goodbye',
    kind: 'Player story',
    channel: 'Sports by AI',
    length: '5:06',
    poster: '/demo/spotlights/mitchell-robinson.jpg',
    blurb:
      'Pensacola to the 36th pick, the Knicks’ block record, the offensive glass, the 2026 title, then Boston. Broadcast calls and his own words break through the narration.',
    prompt:
      'With cuttingfloor, make a 5-minute player spotlight on Mitchell Robinson for YouTube. His whole career: growing up in Pensacola, Chalmette, draft night at 36, the Knicks’ blocks and offensive rebounds, the injuries, the 2025 NBA Cup, the 2026 title, then signing with Boston. Open on his offensive rebound in Game 5 of the Finals and build to it. A deep, warm narrator; you pick the music. Find the footage yourself and use his own words from interviews wherever you can, ending on his own line.',
  },
  {
    slug: 'aj-dybantsa',
    youtube: 'Ff5gDKGOjXc',
    title: 'AJ Dybantsa: From a High School Gym to the #1 Pick',
    kind: 'Rise story',
    channel: 'Sports by AI',
    length: '4:10',
    poster: '/demo/spotlights/aj-dybantsa.jpg',
    blurb:
      'The high school gyms where it started, one season at BYU, the night he bowed his head and heard his name called first, and his first games as a Wizard.',
    prompt:
      'With cuttingfloor, make a 4-minute spotlight on AJ Dybantsa for YouTube: from high school gyms and his season at BYU to the number one pick and his first games with the Wizards. Open on him as a rookie and build to draft night, the moment his name is called. A narrator with energy, music that builds; you choose both. Find the footage, and let his own words carry the big moments.',
  },
  {
    slug: 'lee-majors',
    youtube: 'fGKhPHcLPVU',
    title: 'Lee Majors: The Man They Rebuilt',
    kind: 'Tribute',
    channel: 'Tributes by AI',
    length: '5:43',
    poster: '/demo/spotlights/lee-majors.jpg',
    blurb:
      'From the coal country of Kentucky to The Big Valley, The Six Million Dollar Man and The Fall Guy: a career of 54 years, in his own words.',
    prompt:
      'With cuttingfloor, make a 5-minute tribute to Lee Majors for YouTube: his whole life, from Middlesboro, Kentucky and football to The Big Valley, The Six Million Dollar Man and The Fall Guy. A warm, unhurried narrator and period-feeling music that settles at the close. Use lines from his roles and his interviews, and end on his own words.',
  },
];

/** What the agent does with one prompt, in order (the make-a-spotlight skill). */
export const STEPS: Array<{ what: string; how: string }> = [
  {
    what: 'Researches the story',
    how: 'The record, the milestones, the years before anyone knew the name, in their own and their family’s words.',
  },
  {
    what: 'Finds the footage',
    how: 'Every chapter from its own era: early clips, the first games or roles, the defining moment, what came after.',
  },
  {
    what: 'Writes the script',
    how: 'A cold open on the big moment, the story in order, each chapter ending on a real line from the tape. Every number checked.',
  },
  {
    what: 'Voices it',
    how: 'One narrator, every name checked in the transcript so it is said right.',
  },
  {
    what: 'Scores it',
    how: 'Music under the whole story, ducked under every voice, landing its last hit on the last frame.',
  },
  {
    what: 'Cuts and checks it',
    how: 'Titles for each era, the defining moment played twice, then a QA pass that hears every quote whole.',
  },
];
