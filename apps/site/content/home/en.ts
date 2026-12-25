// The home page in English: the source the other languages are written from. The lists and the
// lines llms.txt and the Markdown twin also read stay in their own files (toolkit, pains, the
// session, seo's FAQS), and this reads them, so English says one thing everywhere.

import { CLEAN_PRICE, FROM_PACK } from '../../app/pricing.ts';
import { DESCRIPTION, FAQS, TITLE } from '../../app/seo.ts';
import { HOME_SESSION } from '../home-session.ts';
import { EDITING_PAINS } from '../pains.ts';
import { DESKTOP_TOOLS, TOOLKIT_HEADLINE, TOOLKIT_LEDE, TOOLKIT_LINE } from '../toolkit.ts';
import type { HomeText } from './text.ts';

export const en: HomeText = {
  meta: {
    title: TITLE,
    description: () => DESCRIPTION,
    share: 'cuttingfloor: the video editing MCP server. Watch a free live demo',
  },
  hero: {
    tagline: 'the video editing MCP for creators',
    solved: ['Video editing,', 'solved.'],
    openKazi: 'Open Kazi',
    lede: 'One MCP connection.',
    ledeMore:
      'Your AI assistant cuts, captions and mixes — then hands back a file a human editor can finish.',
    worksIn: 'An MCP server for',
    start: 'Start free',
    watch: 'Watch it edit',
    openSource: 'Open source',
    selfHost: 'run it yourself, free',
  },
  floor: {
    aria: 'An agent editing over MCP',
    label: '01 / The floor',
    caption: 'AI video editing: your agent, one MCP server, every edit a call',
  },
  demos: {
    aria: 'Before and after',
    label: '02 / Before and after',
    head: 'Real clips, edited by asking.',
    lede: 'A creator’s own Kazi, ChatGPT or Claude, with cuttingfloor connected. Tap one to see what they asked for and every step.',
    all: 'All demos',
  },
  toolkit: {
    aria: 'The toolkit',
    label: '03 / The toolkit',
    head: TOOLKIT_HEADLINE,
    lede: () => TOOLKIT_LEDE,
    line: TOOLKIT_LINE,
    caption: 'In a desktop editor, and the tools your agent calls',
    reach: 'What you’d reach for',
    tools: 'Tools',
    rows: DESKTOP_TOOLS.map((r) => r.does),
    reel: 'Made here: a 24-minute explainer, every slide drawn with create.motion, every cut placed by an agent. This is thirteen seconds of it.',
    everyTool: 'Every tool',
    compare: 'How the other video MCPs compare',
  },
  session: {
    aria: 'A session',
    label: '04 / A session',
    head: 'AI video editing, one tool call at a time.',
    headMore: 'Here is one.',
    note: 'Every edit is a tool call. Every call returns a timeline and a picture of it, so the agent sees what it made before it ships.',
    lines: HOME_SESSION.steps.flatMap((s) => (s.kind === 'call' ? [] : [s.text])),
    captions: HOME_SESSION.preview.captions ?? [],
  },
  problems: {
    aria: 'Problems it solves',
    label: '05 / Solved',
    head: 'The jobs that eat your week.',
    lede: 'The editing creators hate most, and the places AI editors still fall down, each with what your agent does about it here.',
    caption: 'Five of the slowest editing jobs',
    problem: 'The problem',
    answer: 'What your agent does with cuttingfloor',
    tools: 'Tools',
    pains: EDITING_PAINS.slice(0, 5).map(({ pain, answer }) => ({ pain, answer })),
    everything: 'Everything it can do',
    wrong: 'Where other AI editors go wrong',
  },
  ask: {
    aria: 'Things to ask for',
    label: '06 / Ask for',
    head: 'Say it like you’d say it to an editor.',
    lede: 'No prompt craft, no timeline. Rescue a take, cut it down, or make what you don’t have.',
  },
  pricing: {
    label: '07 / Pricing',
    head: 'Make for free. Pay only to remove the watermark.',
    lede: () =>
      `Editing, exports, graphics and voiceovers cost nothing, and retries are free. Every export plays free with a cuttingfloor watermark, and you can share it for discussion; removing the watermark, for the file to download, costs ${CLEAN_PRICE}. Credits come in packs from ${FROM_PACK}: they never expire, and there is no subscription. Run it yourself and it is all free with no watermark.`,
    prices: 'See the prices',
    runIt: 'Run it yourself',
  },
  questions: { label: '08 / Questions', head: 'Asked.', faqs: () => FAQS },
};
