// /motion-graphics in words, for the page and its Markdown twin: turning a script or a static
// slide into a motion graphics explainer by asking an AI, the explainer demo's before and after,
// and what to ask ChatGPT or Claude.

export const TITLE = 'Make a motion graphics video from your script, just by asking';
export const DESCRIPTION =
  'Give your AI a script, a slide or a talk. It writes a tighter script, reads it in a natural voice, animates every point on its word with camera moves and builds, adds sound effects on the hits and exports an explainer. Watch Kazi do it live, free, or ask ChatGPT or Claude.';

/** The demo's two videos: a two-minute talk on one static slide, and its first tip animated. */
export const BEFORE = {
  src: '/demo/memory/raw.mp4',
  poster: '/demo/memory/raw.jpg',
  label: 'Before: one slide for 2:11',
};
export const AFTER = {
  src: '/demo/explainer/master.mp4',
  poster: '/demo/explainer/master.jpg',
  captions: '/demo/explainer/master.vtt',
  label: 'After: 0:40 of motion graphics',
};

/** The demo page with every step and tool call. */
export const DEMO = '/demos/make-a-motion-graphics-explainer-video';

/** What you give, what you get, in the first screen. */
export const FACTS = [
  'Free to make',
  'Your script, slide or talk in',
  'An MP4 out, widescreen or vertical',
];

export const STEPS = [
  'Tightens your script, one idea per beat',
  'Reads it in a natural voice, every word timed',
  'Plans each beat on its words',
  'Animates each one: things arrive as they are said, the camera moves',
  'Adds whooshes, pops and ticks on the hits',
  'Checks every frame, then plays you the video',
];

/** Requests to send your AI, each a job creators bring; cuttingfloor named so the AI uses it. */
export const ASKS = [
  'With cuttingfloor, turn this script into a 45-second motion graphics explainer: a calm voice, each point animated as it is said, sound effects on the hits.',
  'With cuttingfloor, my video is one static slide for two minutes. Rebuild it as motion graphics: numbers counting up, points arriving as I name them, under a minute.',
  'With cuttingfloor, make an animated vertical explainer for Shorts from these three tips, with big captions and a pop on each new point.',
  'With cuttingfloor, animate my product’s three features in my brand colours, 30 seconds, with a voiceover and a logo at the end.',
  'With cuttingfloor, turn the chart on slide 4 into an animation where the bars grow while I talk about them in my recording.',
];

export const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'Do I need After Effects or design skills?',
    a: 'No. You say what the video is about; your AI writes each scene, renders it on cuttingfloor and shows you frames before it hands anything over. Ask for changes in words.',
  },
  {
    q: 'Can I use my own voice?',
    a: 'Yes. Send a recording and every scene is timed to your words. Or let your AI make a voiceover.',
  },
  {
    q: 'Can it match my brand?',
    a: 'Give it your colours, fonts and logo. Every scene is built from them.',
  },
  {
    q: 'What does it cost?',
    a: 'Making is free: every scene, version and preview. The finished video plays and is shared free with a watermark; removing it costs credits by length (see pricing).',
  },
];
