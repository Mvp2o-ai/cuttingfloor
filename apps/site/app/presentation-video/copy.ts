import { CLEAN_COPY_FULL_MINUTES, FREE_CREDITS } from '@cuttingfloor/plans';

// /presentation-video in words, for the page and its Markdown twin: one student's way through
// "Share for discussion". They make a presentation video with their AI, send it to their class
// with the documents behind it, and everyone lands in Kazi to watch, read and talk it through.
// The widget is for anyone; this page is one use of it. A job we invite, built from the
// explainer and course videos people already make, never a claim about who uses it.

export const TITLE = 'Make a presentation video with AI and share it for discussion';
export const DESCRIPTION =
  'Turn your thesis, a reading or your project into a short presentation video with Kazi, ChatGPT or Claude, then send it to your class with your documents attached. Everyone watches it in Kazi, opens your files and talks it through, with Kazi there to answer questions.';

/** The story, in order: make, share, they land in Kazi, Kazi helps, hand in the final. */
export const STEPS: Array<{ what: string; how: string }> = [
  {
    what: 'Make it with your AI',
    how: 'Tell Kazi, ChatGPT or Claude what you’re presenting and give it your paper, notes or a recording of you talking. It writes, voices and cuts the video on cuttingfloor, with slides, captions and a title. Making it is free.',
  },
  {
    what: 'Share it for discussion',
    how: 'Under the video, press Share for discussion. Add the emails of your class, your study group or your advisor, drop in the documents behind it (your thesis, the readings, your slides) and write what you want them to think about.',
  },
  {
    what: 'They land in Kazi',
    how: 'Each person gets an email with one link. It opens your video in Kazi: they sign in free with that email, watch it, open your documents and reply. Every reply reaches the whole group.',
  },
  {
    what: 'Kazi helps them follow',
    how: '“Ask Kazi about this” opens a Kazi chat of their own with your video and your documents. Anyone stuck on a term, a figure or a chapter asks there, any time, and comes back to the discussion with a better question.',
  },
  {
    what: 'Hand in the final',
    how: `When it’s ready, Download saves the full-quality copy to submit or post. It uses a credit a minute (up to ${CLEAN_COPY_FULL_MINUTES} minutes, then half); new accounts start with ${FREE_CREDITS} free.`,
  },
];

/** Requests to open in ChatGPT or Claude: the presentation jobs a student brings. */
export const ASKS = [
  'With cuttingfloor, turn my thesis into a 3-minute presentation video: a calm narrator, one slide for each main point with its key figure, captions, and a title card. I’ll send you the PDF.',
  'With cuttingfloor, make a 2-minute video presenting this week’s reading for my seminar: what it argues, the evidence, and two questions to discuss at the end. I’ll paste my notes.',
  'With cuttingfloor, cut the recording of my class presentation down to 5 minutes: take out the ums and long pauses, add captions and a title, and show my slides when I talk about them.',
];

/** What a classmate can ask Kazi about your video and documents. */
export const QUESTIONS = [
  'What does the second figure in the slides show?',
  'Summarize chapter 2 of the thesis in plain words.',
  'Where in the video is the method explained?',
  'What’s a good question to ask the presenter?',
];

export const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'Do the people I send it to need an account?',
    a: 'A free Kazi account, made with the email you sent it to. The link in their email takes them straight there, and they don’t need cuttingfloor or any AI of their own.',
  },
  {
    q: 'Who can see my documents?',
    a: 'Only the people you sent it to. If someone forwards the link, the person who opens it sees the video, but not your documents or the discussion. Nobody can download your video from there: it only plays.',
  },
  {
    q: 'How many people can I send it to?',
    a: 'As many as you like: a whole class, a study group, your advisor. Send it again later to add more.',
  },
  {
    q: 'What kinds of documents can I attach?',
    a: 'Any file: PDFs, slides, Word documents, spreadsheets, images. Up to 10 with each share, 200 MB each.',
  },
  {
    q: 'What does it cost?',
    a: `Making the video, sharing it and the discussion are free. The video you share carries a small Cutting Floor mark; downloading the full-quality copy uses credits by its length (a credit a minute), and new accounts start with ${FREE_CREDITS} free. Questions to Kazi use each person’s own free Kazi allowance.`,
  },
  {
    q: 'Which AI do I make it with?',
    a: 'Kazi, ChatGPT or Claude, with cuttingfloor connected. In Kazi it’s already there; in ChatGPT or Claude it takes a minute to connect.',
  },
];
