// The facts the site pages' words are built from: numbers from the plans file, the server's
// addresses and product facts, already written the way the page's language writes numbers.
// Every language's words are functions of these, so a price or a limit changes in one place.

export type PricingFacts = {
  /** No money, as the language writes a US-dollar price ("$0", "US$0", "0 $ US"). Every price below is written the same way, symbol included. */
  zero: string;
  /** Credits a new account gets. */
  free: string;
  /** Under this many credits left, we email. */
  low: string;
  /** The worked example: a Short this many seconds long costs this many credits to unmark. */
  shortSeconds: string;
  shortCredits: string;
  /** The least a clean copy costs, and what a still image costs. */
  stepCredits: string;
  /** The smallest and largest packs: price in dollars, credits. */
  smallest: { price: string; credits: string };
  largest: { price: string; credits: string };
  /** Every pack: price in dollars, credits, and the price a credit ("$0.20"). */
  packs: { price: string; credits: string; perCredit: string }[];
  /** The free plan's largest export (its short side in pixels) and storage in GB. */
  freeShortSide: string;
  freeStorageGb: string;
  /** How many tools every account has. */
  toolCount: string;
  /** Hosted: media and exports are kept this many days, timelines this many hours. */
  keptDays: string;
  timelineHours: string;
  licence: string;
  image: string;
  localAddress: string;
  /** The visual-judgment tools, joined: "judge.ask, media.analyze (look), media.seek". */
  judgmentTools: string;
};

export type ConnectFacts = {
  mcpUrl: string;
  apiUrl: string;
  /** The pricing words' line on keeping files (KEEP_FILES in the page's language). */
  keepFiles: string;
};

export type WaysFacts = {
  mcpUrl: string;
  apiUrl: string;
  keptDays: string;
  /** The pricing words' line on what is kept how long (KEPT in the page's language). */
  kept: string;
};

/** One app's setup on /connect, in a language other than English; English is content/clients.ts. */
export type ClientWords = {
  where: string;
  /** The app's steps, the same number and order as in English (screenshots go by step). */
  steps: string[];
  notes?: string[];
  /** Each snippet's label, in the English order. */
  snippets: string[];
  /** Each screenshot's alt text, by the step it shows. */
  shots?: Record<number, string>;
  install?: string;
  docsLabel?: string;
};
