// The languages the site's pages come in. English pages keep their own paths; a page in another
// language lives under /<code>/ (a guide is /<code>/<slug>). Each language names itself in its
// own words, which is how the language links read, and says which way its text runs. Every table
// of words keyed by Lang must carry each language here, so tsc refuses a half-added language.

export const LANGS = {
  en: { name: 'English', dir: 'ltr', locale: 'en_US', date: 'en-GB', site: true },
  es: { name: 'Español', dir: 'ltr', locale: 'es_MX', date: 'es-MX', site: true },
  // Western digits, as the page's prices and numbers are, and as the Maghreb writes them.
  ar: { name: 'العربية', dir: 'rtl', locale: 'ar_AR', date: 'ar-u-nu-latn', site: true },
  fr: { name: 'Français', dir: 'ltr', locale: 'fr_FR', date: 'fr-FR', site: true },
  pt: { name: 'Português', dir: 'ltr', locale: 'pt_BR', date: 'pt-BR', site: true },
  th: { name: 'ไทย', dir: 'ltr', locale: 'th_TH', date: 'th-TH', site: true },
  // Urdu has its guides only (the thesis guide), not the site's pages.
  ur: { name: 'اردو', dir: 'rtl', locale: 'ur_PK', date: 'ur-PK-u-nu-latn', site: false },
} as const;

export type Lang = keyof typeof LANGS;

/** The languages other than English, each with its own /<code>/ section. */
export const OTHER_LANGS = (Object.keys(LANGS) as Lang[]).filter((l) => l !== 'en') as Exclude<
  Lang,
  'en'
>[];

/** The languages the site's own pages come in (home, pricing, connect…); the rest have guides only. */
export type SiteLang = { [L in Lang]: (typeof LANGS)[L]['site'] extends true ? L : never }[Lang];
export const SITE_LANGS = (Object.keys(LANGS) as Lang[]).filter((l) => LANGS[l].site) as SiteLang[];

/**
 * The site pages that come in every site language, by their English path. A page in another
 * language lives at /<lang><path> (home is /<lang>). A page joins this list in the change that
 * gives it its words in every language of SITE_LANGS.
 */
export const SITE_PAGES: readonly string[] = [
  '/',
  '/pricing',
  '/connect',
  '/how-to-connect',
  '/demos',
];

/** Where `path` lives in `lang`: its translation when the page has one, else the English page. */
export function sitePath(path: string, lang: Lang): string {
  const [base = path, hash] = path.split('#');
  if (lang === 'en' || !LANGS[lang].site || !SITE_PAGES.includes(base)) return path;
  return `/${lang}${base === '/' ? '' : base}${hash ? `#${hash}` : ''}`;
}

/** Every translated site page: its path, its English page and its language. */
export function translatedPages(): { path: string; en: string; lang: SiteLang }[] {
  return SITE_PAGES.flatMap((en) =>
    SITE_LANGS.filter((l) => l !== 'en').map((lang) => ({ path: sitePath(en, lang), en, lang })),
  );
}

/** The English page a translated site page translates (`/ar/pricing` → `/pricing`), else undefined. */
export function englishPage(path: string): string | undefined {
  return translatedPages().find((p) => p.path === path)?.en;
}

/** The hreflang map of a site page: each site language's path, English as x-default. */
export function pageLanguages(path: string): Record<string, string> {
  if (!SITE_PAGES.includes(path)) return { en: path };
  return {
    ...Object.fromEntries(SITE_LANGS.map((l) => [l, sitePath(path, l)])),
    'x-default': path,
  };
}
