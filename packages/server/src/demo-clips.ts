// The clips our Kazi demos open with, each fetched from its url: anyone's import of one shares
// the demo account's copy and its analyses (runtime.ts, demoCopy; demoCopyAt asks the url for
// its ETag first, so an unchanged clip is not downloaded again), which
// scripts/warm-demo-flows.ts keeps warm. Another demo's clip is another url here.

// The NBA's Cavaliers at Knicks full game highlights (YouTube ijXNLi63Xxw), 16:22 at 720p: a
// Kazi platform file (sha256 ceaeb666…6799), for the sports demo (share qN1JQMzkP4).
const CAVALIERS_AT_KNICKS = 'https://app.apifunnel.ai/s/QhgLAJmbZZ';
// big-buck-bunny-ending.mp4, 59 s, 5.4 MB: a Kazi platform file (sha256 dd9a49ff…7179), for the
// cuttingfloor demos share.
const BIG_BUCK_BUNNY_ENDING = 'https://app.apifunnel.ai/s/7Gv3qWX6E0';
// bunny-pelted.mp4, 20 s with no sound, 1.2 MB: a Kazi platform file (sha256 6e05b57a…90fd), for
// the sound effects demo.
const BUNNY_PELTED = 'https://app.apifunnel.ai/s/NJv1SW4JLQ';

export const DEMO_CLIP_URLS: string[] = [CAVALIERS_AT_KNICKS, BIG_BUCK_BUNNY_ENDING, BUNNY_PELTED];

/**
 * What a new Kazi account that came for cuttingfloor finds in its files (Kazi's onboarding set,
 * pushed by scripts/kazi-onboarding.ts). Demo clips only, so an import of a copy shares the warm
 * one. Blender Foundation's, CC BY 3.0; the NBA's game is shown in its demo, never handed out.
 */
export const ONBOARDING_FILES: Array<{ name: string; url: string }> = [
  { name: 'big-buck-bunny-ending.mp4', url: BIG_BUCK_BUNNY_ENDING },
  { name: 'bunny-pelted.mp4', url: BUNNY_PELTED },
];
