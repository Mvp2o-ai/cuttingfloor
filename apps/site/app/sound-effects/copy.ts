// /sound-effects in words, for the page and its Markdown twin: adding sound effects to a video by
// asking an AI, the live demo in Kazi (a silent Big Buck Bunny scene given its sounds), what to
// ask ChatGPT or Claude, and the sounds the demo used.

export const TITLE = 'Add sound effects to any video, just by asking';
export const DESCRIPTION =
  'Ask your AI to add sound effects to your video: whooshes, hits, laughs, crowd cheers, meme sounds. It picks from thousands of free sounds, puts each on its moment and sets the level. Watch Kazi do it live, free, or ask ChatGPT or Claude.';

/** The demo's two videos: the silent scene, and the same scene given its sounds on cuttingfloor. */
export const BEFORE = {
  src: '/demo/sounds/bunny-pelted.mp4',
  poster: '/demo/sounds/bunny-pelted.jpg',
  label: 'The silent scene',
};
export const AFTER = {
  src: '/demo/sounds/bunny-with-sound.mp4',
  poster: '/demo/sounds/bunny-pelted.jpg',
  label: 'With 13 sounds from the library',
};

export const STEPS = [
  'Opens a silent scene from Big Buck Bunny',
  'Asks what kind of sounds you like',
  'Finds each sound in the library',
  'Lines every sound up with its moment',
  'Plays you the finished video',
];

/** Requests to send your AI, each a job creators bring; cuttingfloor named so the AI uses it. */
export const ASKS = [
  'With cuttingfloor, add sound effects to my video: a whoosh on every cut and a pop when each title appears.',
  'With cuttingfloor, add a crowd cheer and an airhorn on the moment the ball goes in.',
  'With cuttingfloor, add meme sounds to my gaming clip: a boom on the fail and a sad trombone at the end.',
  'With cuttingfloor, add footsteps, a door creak and light rain under my short film scene, quiet under the dialogue.',
  'With cuttingfloor, find a cartoon boing for when my dog jumps and keep it under my voice.',
];

/** The library sounds the demo's edit used, and where each went. */
export const DEMO_SOUNDS: Record<string, string> = {
  'fsd50k-367182': 'before each throw lands',
  'fsd50k-416889': 'a nut on the head',
  'fsd50k-383201': 'a nut on the belly',
  'fsd50k-397807': 'the ears popping up',
  'fsd50k-19260': 'the rodents snickering',
  'fsd50k-427085': 'under the whole scene',
};
