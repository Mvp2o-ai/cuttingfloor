import { PLANS } from '@cuttingfloor/plans';
import { describe, expect, it } from 'vitest';
import { money, pricingFacts } from '../app/pricing.ts';
import { siteText } from '../app/site-text.ts';
import { CLIENTS, MCP_URL } from '../content/clients.ts';
import { KEYS } from '../content/facts.ts';
import { SITE_LANGS, type SiteLang } from '../content/langs.ts';
import { EN } from '../content/site-words/en.ts';
import { CLIENT_WORDS, SITE_WORDS } from '../content/site-words/index.ts';
import { WAY_IDS } from '../content/ways.ts';

// The words of /pricing, /connect, /how-to-connect and /demos: every language says every line
// English says, in the same shape, around the same facts. tsc holds the keys; this holds the
// lengths of lists, each app's steps (screenshots go by step) and the facts each line is built on.

const OTHERS = SITE_LANGS.filter((l): l is Exclude<SiteLang, 'en'> => l !== 'en');

/** The shape of a value: keys, list lengths, and what a function returns for sample arguments. */
function shape(v: unknown): unknown {
  if (typeof v === 'function') return shape(v(...Array.from({ length: v.length }, () => 7)));
  if (Array.isArray(v)) return v.map(shape);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, shape((v as Record<string, unknown>)[k])]),
    );
  return typeof v;
}

describe('site words', () => {
  it('English names the plans and keys as the plans file and the facts do', () => {
    const w = EN.pricing(pricingFacts('en'));
    for (const id of ['free', 'credits', 'enterprise'] as const) {
      expect(w.plans[id]).toEqual({ name: PLANS[id].name, note: PLANS[id].note });
    }
    expect(w.keys).toEqual(
      KEYS.map(({ feature, hosted, selfHosted }) => ({ feature, hosted, selfHosted })),
    );
  });

  it('writes US-dollar prices so no reader takes them for their own currency', () => {
    expect([money('en', 5), money('en', 0.2), money('en', 100 / 700)]).toEqual([
      '$5',
      '$0.20',
      '$0.14',
    ]);
    expect(money('es', 5)).toBe('US$5');
    expect(money('pt', 0.2)).toBe('US$ 0,20');
    expect(money('fr', 5)).toBe('5 $ US');
    expect(money('ar', 5)).toBe('5 دولارات');
    expect(money('ar', 25)).toBe('25 دولاراً');
    expect(money('ar', 100)).toBe('100 دولار');
  });

  for (const lang of OTHERS) {
    describe(lang, () => {
      const facts = { mcpUrl: MCP_URL, apiUrl: 'A', keepFiles: 'K', keptDays: '7', kept: 'K' };
      const words = SITE_WORDS[lang];

      it('has every line English has, in the same shape', () => {
        expect(words).not.toBe(EN);
        const f = pricingFacts('en');
        expect(shape(words.pricing(f))).toEqual(shape(EN.pricing(f)));
        expect(shape(words.connect(facts))).toEqual(shape(EN.connect(facts)));
        expect(shape(words.ways(facts))).toEqual(shape(EN.ways(facts)));
        expect(shape(words.demos)).toEqual(shape(EN.demos));
        expect(Object.keys(words.ways(facts).ways).sort()).toEqual([...WAY_IDS].sort());
      });

      it('builds each priced line on the same facts, prices in its own US-dollar form', () => {
        const f = pricingFacts(lang);
        const w = words.pricing(f);
        const faqs = w.faqs.map((q) => q.a).join(' ');
        expect(w.fromPack).toContain(f.smallest.price);
        expect(w.rows.price.packs).toContain(f.largest.price);
        expect(w.cleanPrice).toContain(f.shortCredits);
        for (const p of f.packs) expect(faqs).toContain(p.price);
        expect(w.credit.outOf).toContain(f.low);
        expect(w.everyPlanLead).toContain(f.toolCount);
        // The price facts carry their own symbol: a "$" written before one doubles it.
        expect(JSON.stringify(w)).not.toMatch(/(?<!US)\$\d|\$US\$/);
      });

      it('words every app’s setup, step for step', () => {
        const apps = CLIENT_WORDS[lang];
        expect(Object.keys(apps).sort()).toEqual(CLIENTS.map((c) => c.slug).sort());
        for (const c of CLIENTS) {
          const a = apps[c.slug];
          expect(a, c.slug).toBeDefined();
          if (!a) continue;
          // English's last step (how the video gets in) comes from the connect words.
          expect(a.steps.length, c.slug).toBe(c.steps.length - 1);
          expect(a.snippets.length, c.slug).toBe(c.snippets.length);
          expect(a.notes?.length, c.slug).toBe(c.notes?.length);
          expect(Object.keys(a.shots ?? {}), c.slug).toEqual(Object.keys(c.shots ?? {}));
          expect(a.install === undefined, c.slug).toBe(c.install === undefined);
          expect(a.docsLabel === undefined, c.slug).toBe(c.docsLabel === undefined);
          // An address in English's steps stays in the translation.
          const urls = (s: string[]) =>
            (s.join(' ').match(/https:\/\/[^\s,)،؛]+/g) ?? []).map((u) => u.replace(/\.$/, ''));
          expect(urls(a.steps), c.slug).toEqual(urls(c.steps.slice(0, -1)));
        }
        expect(siteText(lang).clients().length).toBe(CLIENTS.length);
      });
    });
  }
});
