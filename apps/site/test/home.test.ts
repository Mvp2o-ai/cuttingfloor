import { describe, expect, it } from 'vitest';
import { money } from '../app/pricing.ts';
import { FAQS } from '../app/seo.ts';
import type { Facts } from '../content/home/text.ts';
import { HOME } from '../content/home/text.ts';
import { HOME_SESSION } from '../content/home-session.ts';
import { SITE_LANGS } from '../content/langs.ts';
import { DESKTOP_TOOLS } from '../content/toolkit.ts';

// The home page's rows line up with the English ones by position (content/home/text.ts), so
// every language has each list at the English length, and its sentences carry the live numbers.

const FACTS: Facts = {
  tools: 987,
  mcp: 'https://example.test/mcp',
  licence: 'LICENCE-X',
  shortSeconds: 41,
  shortCredits: '0.77',
  packPrice: 'P$6',
  packCredits: 29,
};

const LINES = HOME_SESSION.steps.filter((s) => s.kind !== 'call').length;

describe('home page words', () => {
  for (const lang of SITE_LANGS) {
    const t = HOME[lang];
    it(`${lang}: every list has the English length`, () => {
      expect(t.toolkit.rows).toHaveLength(DESKTOP_TOOLS.length);
      expect(t.problems.pains).toHaveLength(5);
      expect(t.session.lines).toHaveLength(LINES);
      expect(t.session.captions).toHaveLength(HOME_SESSION.preview.captions?.length ?? 0);
      expect(t.questions.faqs(FACTS)).toHaveLength(FAQS.length);
    });
    if (lang === 'en') continue;
    it(`${lang}: the numbers come from code`, () => {
      expect(t.toolkit.lede(FACTS)).toContain('987');
      expect(t.meta.description(FACTS)).toContain('987');
      const pricing = t.pricing.lede(FACTS);
      // A language writes the decimal its own way (0.77 or 0,77).
      expect(pricing).toMatch(/0[.,]77/);
      for (const n of ['41', 'P$6', '29']) expect(pricing).toContain(n);
      const faqs = t.questions
        .faqs(FACTS)
        .map((f) => f.a)
        .join(' ');
      expect(faqs).toContain('https://example.test/mcp');
      expect(faqs).toContain('987');
    });
    it(`${lang}: writes the pack price through money(), never a bare dollar sign`, () => {
      const pricing = t.pricing.lede({ ...FACTS, packPrice: money(lang, 5) });
      expect(pricing).toContain(money(lang, 5));
      expect(pricing.replace(money(lang, 5), '')).not.toMatch(/\$|دولار/);
    });
    it(`${lang}: no question asked twice`, () => {
      const qs = t.questions.faqs(FACTS).map((f) => f.q);
      expect(new Set(qs).size).toBe(qs.length);
    });
  }
});
