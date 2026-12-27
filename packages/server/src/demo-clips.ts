// The clips our Kazi demos open with, each fetched from its url: a guest's import of one shares
// the demo account's copy and its analyses (runtime.ts, demoCopy; demoCopyAt asks the url for
// its ETag first, so an unchanged clip is not downloaded again), which
// scripts/warm-demo-flows.ts keeps warm. Another demo's clip is another url here.

export const DEMO_CLIP_URLS: string[] = [
  // The NBA's Cavaliers at Knicks full game highlights (YouTube ijXNLi63Xxw), 16:22 at 720p: a
  // Kazi platform file (sha256 ceaeb666…6799), for the sports demo (share qN1JQMzkP4).
  'https://app.apifunnel.ai/s/QhgLAJmbZZ',
  // big-buck-bunny-ending.mp4, 59 s: a Kazi platform file (sha256 dd9a49ff…7179), for the
  // cuttingfloor demos share.
  'https://app.apifunnel.ai/s/7Gv3qWX6E0',
  // bunny-pelted.mp4, 20 s with no sound: a Kazi platform file (sha256 6e05b57a…90fd), for the
  // sound effects demo.
  'https://app.apifunnel.ai/s/NJv1SW4JLQ',
];
