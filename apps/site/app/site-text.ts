import { API_URL, CLIENTS, type Client, MCP_URL } from '../content/clients.ts';
import { LANGS, type SiteLang } from '../content/langs.ts';
import { CLIENT_WORDS, SITE_WORDS } from '../content/site-words/index.ts';
import { waysText } from '../content/ways.ts';
import { pricingFacts, pricingText } from './pricing.ts';

// The words of /pricing, /connect, /how-to-connect and /demos in one site language, built from
// content/site-words and the facts they are worded around. English is the pages as they always were.

/** The few words around the pages that every one of them shows. */
const CHROME: Record<SiteLang, { home: string; copy: string; copied: string }> = {
  en: { home: 'Home', copy: 'Copy', copied: 'Copied' },
  es: { home: 'Inicio', copy: 'Copiar', copied: 'Copiado' },
  ar: { home: 'الرئيسية', copy: 'نسخ', copied: 'تم النسخ' },
  fr: { home: 'Accueil', copy: 'Copier', copied: 'Copié' },
  pt: { home: 'Início', copy: 'Copiar', copied: 'Copiado' },
  th: { home: 'หน้าแรก', copy: 'คัดลอก', copied: 'คัดลอกแล้ว' },
};

/** How the language writes numbers; English keeps the US form the pages always used. */
export const numberLocale = (lang: SiteLang) => (lang === 'en' ? 'en-US' : LANGS[lang].date);

/** A site page's own address in `lang`, whether or not it has joined SITE_PAGES yet. */
export const langPath = (path: string, lang: SiteLang) =>
  lang === 'en' ? path : `/${lang}${path === '/' ? '' : path}`;

/** Every app's setup on /connect in `lang`: English's steps and labels swapped for its words. */
export function clientsIn(lang: SiteLang, videoInChat: string, videoInLink: string): Client[] {
  if (lang === 'en') return CLIENTS;
  const words = CLIENT_WORDS[lang];
  return CLIENTS.map((c) => {
    const w = words[c.slug];
    if (!w) throw new Error(`No ${lang} words for the app ${c.slug}`);
    return {
      ...c,
      where: w.where,
      steps: [...w.steps, c.slug.startsWith('chatgpt') ? videoInChat : videoInLink],
      ...(c.notes ? { notes: w.notes ?? [] } : {}),
      snippets: c.snippets.map((s, i) => ({ ...s, label: w.snippets[i] ?? s.label })),
      ...(c.shots
        ? {
            shots: Object.fromEntries(
              Object.entries(c.shots).map(([i, s]) => [
                i,
                { ...s, alt: w.shots?.[Number(i)] ?? s.alt },
              ]),
            ),
          }
        : {}),
      ...(c.install ? { install: { ...c.install, label: w.install ?? c.install.label } } : {}),
      ...(c.docsLabel ? { docsLabel: w.docsLabel ?? c.docsLabel } : {}),
    };
  });
}

const built = new Map<SiteLang, ReturnType<typeof build>>();

/** Everything the four pages say in `lang`, built once per language. */
export function siteText(lang: SiteLang) {
  let t = built.get(lang);
  if (!t) {
    t = build(lang);
    built.set(lang, t);
  }
  return t;
}

function build(lang: SiteLang) {
  const w = SITE_WORDS[lang];
  const pricing = pricingText(w.pricing(pricingFacts(numberLocale(lang))));
  const connect = w.connect({ mcpUrl: MCP_URL, apiUrl: API_URL, keepFiles: pricing.KEEP_FILES });
  const ways = waysText(
    w.ways({
      mcpUrl: MCP_URL,
      apiUrl: API_URL,
      keptDays: pricingFacts(numberLocale(lang)).keptDays,
      kept: pricing.KEPT,
    }),
  );
  return {
    ...CHROME[lang],
    pricing,
    connect,
    /** Every app's setup in this language, for /connect. */
    clients: () => clientsIn(lang, connect.videoInChat, connect.videoInLink),
    ways,
    demos: w.demos,
  };
}

export type SiteText = ReturnType<typeof build>;
