import {
  PLANS as ALL,
  CLEAN_COPY_STEP,
  cleanCopyCredits,
  FREE_CREDITS,
  LOW_CREDITS,
  PACKS,
  type PlanId,
  SUPPORT_EMAIL,
} from '@cuttingfloor/plans';
import { IMAGE, KEYS, LICENCE, LOCAL_ADDRESS } from '../content/facts.ts';
import { LANGS, type SiteLang } from '../content/langs.ts';
import { EN } from '../content/site-words/en.ts';
import type { PricingFacts } from '../content/site-words/facts.ts';
import { TOOL_COUNT } from '../content/tools.ts';

// The pricing, worded from the one plans file the server enforces (packages/plans). Making is free:
// imports, edits, analysis, exports and generated graphics and voiceovers. Every exported video,
// GIF or image is free with a cuttingfloor watermark, to watch and share for discussion, and has no
// download until the watermark is removed; removing it costs credits priced by finished length
// (cleanCopyCredits, the only place the rate lives), paid once per export. There are no
// subscriptions: an account gets a few free credits when it signs up and buys packs when it
// wants more (pay as you go); bought credits never expire. Every account has every tool.
// The words come from content/site-words, in the page's language (pricingText); the English
// exports below also build /pricing.md, /pricing.json and llms.txt.

/** The ways to use the hosted service, in order. */
const SOLD = ['free', 'credits', 'enterprise'] as const satisfies PlanId[];

export type Plan = {
  id: PlanId;
  name: string;
  price: string;
  per: string;
  /** Dollars, for structured data: the smallest pack, or $0; absent when agreed with us. */
  amount?: number;
  included: string;
  limits: string;
  note: string;
  pick?: boolean;
  /** Where the plan is started or asked for. */
  href: string;
};

const resolution = (side: number | null) =>
  side === null ? 'any size' : side >= 2160 ? '4K' : `${side}p`;
const storage = (gb: number | null) =>
  gb === null ? 'unlimited storage' : gb >= 1000 ? `${gb / 1000} TB storage` : `${gb} GB storage`;
const num = (n: number) => n.toLocaleString('en-US');
/** "$0.20", "$0.14": a pack's price a credit. */
export const perCredit = (price: number, credits: number) => `$${(price / credits).toFixed(2)}`;

/** How the language writes a number; English keeps the US form the pages always used. */
export const numberLocale = (lang: SiteLang) => (lang === 'en' ? 'en-US' : LANGS[lang].date);

/**
 * A price in US dollars as the language writes it, so nobody reads it as their own currency:
 * "$5" in English, "US$5", "US$ 5", "5 $ US", "5 دولارات". Cents show two places ("$0.20").
 */
export function money(lang: SiteLang, amount: number): string {
  const cents = Number.isInteger(amount) ? 0 : 2;
  const a = amount.toLocaleString(numberLocale(lang), {
    minimumFractionDigits: cents,
    maximumFractionDigits: cents,
  });
  switch (lang) {
    case 'en':
      return `$${a}`;
    case 'es':
    case 'th':
      return `US$${a}`;
    case 'pt':
      return `US$ ${a}`;
    case 'fr':
      return `${a} $ US`;
    case 'ar': {
      // The noun after a number: plural for 3–10, accusative singular for 11–99, else singular.
      const whole = Number.isInteger(amount);
      const noun =
        whole && amount >= 3 && amount <= 10
          ? 'دولارات'
          : whole && amount >= 11 && amount <= 99
            ? 'دولاراً'
            : 'دولار';
      return `${a} ${noun}`;
    }
  }
}

const SMALLEST = PACKS[0];
const LARGEST = PACKS.at(-1);
/** "0.75", "0.25", "1": a number of credits as the site writes it. */
export const credits = (n: number) => String(Number(n.toFixed(2)));
/** Removing the watermark from a 40-second Short, the worked example. */
export const SHORT_SECONDS = 40;
export const SHORT_CREDITS = credits(cleanCopyCredits(SHORT_SECONDS));
export const STEP_CREDITS = credits(CLEAN_COPY_STEP);

/** The packs on sale, with each one's price a credit. */
export const PACK_ROWS = PACKS.map((p) => ({
  ...p,
  per_credit: perCredit(p.price, p.credits),
}));

/** Hosted: how long things are kept (the server's media TTL, and a timeline's after last use). */
export const KEPT_DAYS = 7;
export const TIMELINE_HOURS = 24;

const judgment = KEYS.find((k) => k.tools.includes('judge.ask'));
/** The judgment tools, as the key table names them, for the judgments row. */
export const JUDGMENT_TOOLS = judgment?.tools ?? [];

const free = ALL.free.limits;

/** The numbers the words are built from, as `lang` writes numbers and US-dollar prices. */
export function pricingFacts(lang: SiteLang): PricingFacts {
  const n = (v: number) => v.toLocaleString(numberLocale(lang), { maximumFractionDigits: 2 });
  const $ = (v: number) => money(lang, v);
  return {
    zero: $(0),
    free: n(FREE_CREDITS),
    low: n(LOW_CREDITS),
    shortSeconds: n(SHORT_SECONDS),
    shortCredits: n(cleanCopyCredits(SHORT_SECONDS)),
    stepCredits: n(CLEAN_COPY_STEP),
    smallest: { price: $(SMALLEST?.price ?? 0), credits: n(SMALLEST?.credits ?? 0) },
    largest: { price: $(LARGEST?.price ?? 0), credits: n(LARGEST?.credits ?? 0) },
    packs: PACK_ROWS.map((p) => ({
      price: $(p.price),
      credits: n(p.credits),
      perCredit: $(p.price / p.credits),
    })),
    freeShortSide: String(free.shortSide),
    freeStorageGb: n(free.storageGb ?? 0),
    toolCount: n(TOOL_COUNT),
    keptDays: n(KEPT_DAYS),
    timelineHours: n(TIMELINE_HOURS),
    licence: LICENCE,
    image: IMAGE,
    localAddress: LOCAL_ADDRESS,
    judgmentTools: JUDGMENT_TOOLS.join(', '),
  };
}

/** One language's pricing words (content/site-words), in EN.pricing's shape. */
export type PricingWords = ReturnType<typeof EN.pricing>;

// ---------- the /pricing page, /pricing.md and /pricing.json ----------
// One set of facts for the three, from the plans file and content/facts.ts, so they never disagree.

/** A column of the comparison: running it yourself, or one of the hosted plans. */
export type Option = {
  id: 'self-hosted' | PlanId;
  name: string;
  price: string;
  per: string;
  /** Dollars, for structured data: the smallest pack, or $0. Absent when agreed with us. */
  amount?: number;
  hosted: boolean;
  note: string;
  href: string;
  cta: string;
  pick?: boolean;
};

/** included: the plan has it; not: it doesn't; key: it works with a key of your own; value: a number. */
export type Mark = 'included' | 'not' | 'key' | 'value';
export type Cell = { mark: Mark; text: string };
export type Row = { label: string; cells: Record<Option['id'], Cell> };

const yes = (text: string): Cell => ({ mark: 'included', text });
const no = (text: string): Cell => ({ mark: 'not', text });
const key = (text: string): Cell => ({ mark: 'key', text });
const val = (text: string): Cell => ({ mark: 'value', text });
type Limits = (typeof ALL)[PlanId]['limits'];
type Sold = (typeof SOLD)[number];

/** One row of hosted cells, from a plan's limits. */
function hosted(cell: (l: Limits, id: Sold) => Cell) {
  return Object.fromEntries(SOLD.map((id) => [id, cell(ALL[id].limits, id)])) as Record<
    PlanId,
    Cell
  >;
}

/** Everything the pricing says, in one language's words. */
export function pricingText(w: PricingWords) {
  const r = w.rows;
  /** A limit row: Enterprise limits are agreed on a call, so the table shows no number for them. */
  const limit = (cell: (l: Limits, id: Sold) => Cell) =>
    hosted((l, id) => (id === 'enterprise' ? val(r.agreed) : cell(l, id)));
  const keys = KEYS.map((k, i) => ({ ...k, ...w.keys[i] }));
  const judgmentKey = keys.find((k) => k.tools.includes('judge.ask'));

  const selfHosted: Option = {
    id: 'self-hosted',
    name: w.selfHosted.name,
    price: w.selfHosted.price,
    per: '',
    amount: 0,
    hosted: false,
    note: w.selfHosted.note,
    href: '/self-host',
    cta: w.selfHosted.cta,
  };

  const plan = (id: Sold): Option => {
    const words = { id, name: w.plans[id].name, note: w.plans[id].note, hosted: true };
    if (id === 'free')
      return {
        ...words,
        price: w.freePrice,
        per: w.freePer,
        amount: 0,
        href: '/start',
        cta: w.startFree,
      };
    if (ALL[id].sold === 'contact')
      return {
        ...words,
        price: w.contactPrice,
        per: '',
        href: `mailto:${SUPPORT_EMAIL}?subject=cuttingfloor%20Enterprise`,
        cta: w.emailUs,
      };
    return {
      ...words,
      price: w.packPrice,
      per: w.packPer,
      ...(SMALLEST ? { amount: SMALLEST.price } : {}),
      href: '/start',
      cta: w.startFree,
      pick: true,
    };
  };

  const marks: Record<Mark, string> = { ...w.marks, value: '' };

  const rows: Row[] = [
    {
      label: r.price.label,
      cells: {
        'self-hosted': val(r.price.selfHosted),
        ...hosted((_, id) => {
          if (id === 'free') return val(r.price.free);
          if (id === 'enterprise') return val(r.agreed);
          return val(r.price.packs);
        }),
      },
    },
    {
      label: r.making.label,
      cells: { 'self-hosted': yes(r.making.selfHosted), ...hosted(() => yes(r.making.hosted)) },
    },
    {
      label: r.downloads.label,
      cells: {
        'self-hosted': yes(r.downloads.selfHosted),
        ...hosted(() => val(r.downloads.hosted)),
      },
    },
    {
      label: r.removing.label,
      cells: {
        'self-hosted': yes(r.removing.selfHosted),
        ...hosted((_, id) => (id === 'enterprise' ? val(r.agreed) : val(r.removing.hosted))),
      },
    },
    {
      label: r.credits.label,
      cells: {
        'self-hosted': val(r.credits.selfHosted),
        ...hosted((_, id) => {
          if (id === 'free') return val(r.credits.free);
          if (id === 'enterprise') return val(r.agreed);
          return val(r.credits.bought);
        }),
      },
    },
    {
      label: r.largest.label,
      cells: {
        'self-hosted': yes(r.largest.selfHosted),
        ...limit((l) =>
          l.shortSide === null
            ? yes(r.largest.any)
            : l.shortSide >= 2160
              ? yes(r.largest.fourK)
              : no(r.largest.capped(l.shortSide)),
        ),
      },
    },
    {
      label: r.storage.label,
      cells: {
        'self-hosted': val(r.storage.selfHosted),
        ...limit((l) =>
          val(
            l.storageGb === null
              ? r.storage.none
              : l.storageGb >= 1000
                ? r.storage.tb(l.storageGb / 1000)
                : r.storage.gb(l.storageGb),
          ),
        ),
      },
    },
    {
      label: r.judgments.label,
      cells: {
        'self-hosted': key(judgmentKey?.selfHosted ?? ''),
        ...hosted(() => yes(r.judgments.hosted)),
      },
    },
    {
      label: r.who.label,
      cells: {
        'self-hosted': val(r.who.selfHosted),
        ...hosted((_, id) => (id === 'enterprise' ? val(r.who.enterprise) : val(r.who.hosted))),
      },
    },
  ];

  return {
    CLEAN_PRICE: w.cleanPrice,
    FROM_PACK: w.fromPack,
    START_FREE: w.startFree,
    SELF_HOSTED: selfHosted,
    OPTIONS: [selfHosted, ...SOLD.map(plan)],
    ROWS: rows,
    markWord: (m: Mark) => marks[m],
    /** What needs a key of your own (content/facts.ts KEYS), worded. */
    KEYS: keys,
    EVERY_PLAN: w.everyPlan,
    EVERY_PLAN_LEAD: w.everyPlanLead,
    MAKING_FREE: w.makingFree,
    MARKED: w.marked,
    NEVER_MARKED: w.neverMarked,
    CREDIT: [
      w.makingFree,
      w.marked,
      w.credit.removing,
      w.neverMarked,
      w.credit.signUp,
      w.credit.outOf,
      w.credit.selfHosted,
    ],
    KEEP_FILES: w.keepFiles,
    KEPT: w.kept,
    PRICING_FAQS: w.faqs,
    /** The /pricing page's own words. */
    page: w.page,
  };
}

export type PricingText = ReturnType<typeof pricingText>;

const EN_TEXT = pricingText(EN.pricing(pricingFacts('en')));

/** The clean-copy price in one line. */
export const CLEAN_PRICE = EN_TEXT.CLEAN_PRICE;
/** "$5 for 25 credits". */
export const FROM_PACK = EN_TEXT.FROM_PACK;

export const PLANS: Plan[] = SOLD.map((id) => {
  const p = ALL[id];
  const l = p.limits;
  const common = {
    id,
    name: p.name,
    note: p.note,
    limits: `${resolution(l.shortSide)[0]?.toUpperCase()}${resolution(l.shortSide).slice(1)} exports, ${storage(l.storageGb)}`,
  };
  if (id === 'free')
    return {
      ...common,
      price: '$0',
      per: 'no card',
      amount: 0,
      included: `Making, watching and sharing free, with the watermark; ${FREE_CREDITS} credits for removing watermarks`,
      href: '/start',
    };
  if (p.sold === 'contact')
    return {
      ...common,
      price: 'Talk to us',
      per: '',
      included: 'Credits and limits agreed on a call',
      limits: 'Start free now; move up when we have talked',
      href: `mailto:${SUPPORT_EMAIL}?subject=cuttingfloor%20Enterprise`,
    };
  return {
    ...common,
    price: `From $${SMALLEST?.price}`,
    per: `for ${SMALLEST?.credits} credits`,
    ...(SMALLEST ? { amount: SMALLEST.price } : {}),
    included: `Packs of ${PACKS.map((k) => num(k.credits)).join(', ')} credits, never expire`,
    pick: true,
    href: '/start',
  };
});

export const SELF_HOSTED: Option = EN_TEXT.SELF_HOSTED;
export const OPTIONS: Option[] = EN_TEXT.OPTIONS;
export const markWord = EN_TEXT.markWord;
export const ROWS: Row[] = EN_TEXT.ROWS;

/** Every plan's tools, in plain words: no tool is kept for a bigger plan. */
export const EVERY_PLAN = EN_TEXT.EVERY_PLAN;
export const EVERY_PLAN_LEAD = EN_TEXT.EVERY_PLAN_LEAD;

/** Making, in one line: what costs nothing. */
export const MAKING_FREE = EN_TEXT.MAKING_FREE;
/** Exports, in one line: what has the watermark, and what it still lets you do. */
export const MARKED = EN_TEXT.MARKED;
/** What is never marked. */
export const NEVER_MARKED = EN_TEXT.NEVER_MARKED;

/** What a credit is: the pricing page's ledger, said as separate facts. */
export const CREDIT = EN_TEXT.CREDIT;

/** Where people export or keep files: the deletion rule, said plainly. */
export const KEEP_FILES = EN_TEXT.KEEP_FILES;
export const KEPT = EN_TEXT.KEPT;

export const PRICING_FAQS = EN_TEXT.PRICING_FAQS;
