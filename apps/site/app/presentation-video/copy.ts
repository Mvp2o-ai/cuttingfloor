import { CLEAN_COPY_FULL_MINUTES, FREE_CREDITS } from '@cuttingfloor/plans';

// /presentation-video in words, for the page and its Markdown twin: one student's way through
// "Share for discussion". They make a presentation video with their AI, send it to their class
// with supporting documents, and everyone watches and asks questions in Kazi. The widget is for
// anyone; this page is one use of it. A job we invite, built from the explainer and course videos
// people already make, never a claim about who uses it. Plain English: short sentences, common
// words, one idea per sentence, no idioms. Many readers speak English as a second language.

export const TITLE = 'Make a presentation video with AI and share it for discussion';
export const DESCRIPTION =
  'Make a short presentation video with Kazi, ChatGPT or Claude. Send it to your class with your supporting documents. They watch it on Kazi and ask questions. Kazi knows your topic from your documents, so it can answer them.';

/** The story, in order: make, share, check, they watch, Kazi answers, download. */
export const STEPS: Array<{ what: string; how: string }> = [
  {
    what: 'Make the video with your AI',
    how: 'Tell Kazi, ChatGPT or Claude what you are presenting. Give it your paper, your notes or a recording of your talk. It writes the script, adds a voice, slides and captions, and makes the video. Making it is free.',
  },
  {
    what: 'Press Share for discussion',
    how: 'You find it under the video. Add the email addresses of your class, your study group or your teacher. Add your supporting documents: your thesis, the readings, your slides. Write what they should think about.',
  },
  {
    what: 'Check it with Show me',
    how: 'Show me opens the share in Kazi as you. You see what your class will see, with your documents. You can ask Kazi a question to test it. Nobody gets an email yet. Then press Send.',
  },
  {
    what: 'They watch it on Kazi',
    how: 'Each person gets an email with one link. They sign in to Kazi with that email. It is free. They watch your video, open your documents and write replies. Everyone you sent it to sees the replies.',
  },
  {
    what: 'Kazi answers their questions',
    how: 'Each person can press “Ask Kazi about this”. It opens their own chat with Kazi, with your video and your documents. Kazi knows your topic from your documents. So it can answer when you are not there.',
  },
  {
    what: 'Download the final video',
    how: `When it is ready, press Download to save the full-quality copy. It uses one credit for each minute (up to ${CLEAN_COPY_FULL_MINUTES} minutes, then half). New accounts start with ${FREE_CREDITS} free credits.`,
  },
];

/** Requests to open in ChatGPT or Claude: the presentation jobs a student brings. */
export const ASKS = [
  'With cuttingfloor, turn my thesis into a 3-minute presentation video. Use a calm voice, one slide for each main point with its key figure, captions and a title card. I will send you the PDF.',
  'With cuttingfloor, make a 2-minute video that presents this week’s reading for my class. Say what it argues and what the evidence is. End with two questions to discuss. I will paste my notes.',
  'With cuttingfloor, cut the recording of my class presentation to 5 minutes. Take out the “ums” and long pauses. Add captions and a title. Show my slides when I talk about them.',
];

/** What a classmate can ask Kazi about your video and documents. */
export const QUESTIONS = [
  'What does the second figure in the slides show?',
  'Explain chapter 2 of the thesis in simple words.',
  'Where in the video is the method explained?',
  'What is a good question to ask the presenter?',
];

export const FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'Do the people I send it to need an account?',
    a: 'Yes, a free Kazi account with the email you sent it to. The link in their email takes them there. They do not need cuttingfloor or their own AI.',
  },
  {
    q: 'Who can see my documents?',
    a: 'Only the people you sent it to. If someone forwards the link, the new person can watch the video. They cannot see your documents or the replies. Nobody can download your video from Kazi. It only plays.',
  },
  {
    q: 'How many people can I send it to?',
    a: 'As many as you want: a whole class, a study group, your teacher. You can send it again later to add more people.',
  },
  {
    q: 'What kinds of documents can I add?',
    a: 'Any file: PDFs, slides, Word documents, spreadsheets, images. You can add up to 10 files each time you share. Each file can be up to 200 MB.',
  },
  {
    q: 'What does it cost?',
    a: `Making the video is free. Sharing it and the replies are free. The shared video has a small Cutting Floor mark. To download the full-quality copy, you use credits: one for each minute. New accounts start with ${FREE_CREDITS} free credits. Questions to Kazi use each person’s own Kazi account.`,
  },
  {
    q: 'Which AI do I use?',
    a: 'Kazi, ChatGPT or Claude, with cuttingfloor connected. Kazi already has it. In ChatGPT or Claude, it takes a minute to connect.',
  },
];
