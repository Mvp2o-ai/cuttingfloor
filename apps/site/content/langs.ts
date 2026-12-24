// The languages the site's pages come in. English pages keep their own paths; a page in another
// language lives under /<code>/ (a guide is /<code>/<slug>). Each language names itself in its
// own words, which is how the language links read, and says which way its text runs. Every table
// of words keyed by Lang must carry each language here, so tsc refuses a half-added language.

export const LANGS = {
  en: { name: 'English', dir: 'ltr', locale: 'en_US', date: 'en-GB' },
  es: { name: 'Español', dir: 'ltr', locale: 'es_MX', date: 'es-MX' },
  // Western digits, as the page's prices and numbers are, and as the Maghreb writes them.
  ar: { name: 'العربية', dir: 'rtl', locale: 'ar_AR', date: 'ar-u-nu-latn' },
} as const;

export type Lang = keyof typeof LANGS;

/** The languages other than English, each with its own /<code>/ section. */
export const OTHER_LANGS = (Object.keys(LANGS) as Lang[]).filter((l) => l !== 'en') as Exclude<
  Lang,
  'en'
>[];
