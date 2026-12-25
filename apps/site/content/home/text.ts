// The home page's words, one file per site language behind this one type, so tsc refuses a
// language with a string missing. Product names, tool names (clip.trim), the MCP address, prices
// and counts come from code and stay as they are; a language writes them into its own sentences
// through the functions here. Lists the page lays out row by row (the toolkit, the pains, the
// session's lines, the FAQ) line up with the English ones by position; home.test.ts holds them
// to the same length.

import type { SiteLang } from '../langs.ts';
import { ar } from './ar.ts';
import { en } from './en.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';
import { pt } from './pt.ts';
import { th } from './th.ts';

/** The numbers the page's sentences carry, from code. */
export type Facts = {
  tools: number;
  mcp: string;
  licence: string;
  /** The worked example: removing the watermark from a Short this long costs this many credits. */
  shortSeconds: number;
  shortCredits: string;
  /** The smallest pack: its price as the language writes US dollars (money() in pricing.ts). */
  packPrice: string;
  packCredits: number;
};

export type HomeText = {
  /** The page's <title>, its search description and the share card's title. */
  meta: { title: string; description: (f: Facts) => string; share: string };
  hero: {
    /** After the name in the first line: "cuttingfloor ··· the video editing MCP for creators". */
    tagline: string;
    /** The big line, in two lines: "Video editing," / "solved." */
    solved: [string, string];
    openKazi: string;
    lede: string;
    ledeMore: string;
    worksIn: string;
    start: string;
    watch: string;
    openSource: string;
    selfHost: string;
  };
  floor: { aria: string; label: string; caption: string };
  demos: { aria: string; label: string; head: string; lede: string; all: string };
  toolkit: {
    aria: string;
    label: string;
    head: string;
    lede: (f: Facts) => string;
    line: string;
    caption: string;
    reach: string;
    tools: string;
    /** One per row of DESKTOP_TOOLS, in its order. */
    rows: string[];
    reel: string;
    everyTool: string;
    compare: string;
  };
  session: {
    aria: string;
    label: string;
    head: string;
    headMore: string;
    note: string;
    /** The user's and the agent's lines, in the session's order (calls skipped). */
    lines: string[];
    /** The captions burned into the preview, a word at a time. */
    captions: string[][];
  };
  problems: {
    aria: string;
    label: string;
    head: string;
    lede: string;
    caption: string;
    problem: string;
    answer: string;
    tools: string;
    /** The first five of EDITING_PAINS, in its order. */
    pains: { pain: string; answer: string }[];
    everything: string;
    wrong: string;
  };
  ask: { aria: string; label: string; head: string; lede: string };
  pricing: {
    label: string;
    head: string;
    lede: (f: Facts) => string;
    prices: string;
    runIt: string;
  };
  questions: {
    label: string;
    head: string;
    /** The FAQ shown and given to search engines (FAQPage), in FAQS's order. */
    faqs: (f: Facts) => { q: string; a: string }[];
  };
};

export const HOME: Record<SiteLang, HomeText> = { en, es, ar, fr, pt, th };
