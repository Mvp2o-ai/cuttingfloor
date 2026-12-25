import type { SiteLang } from '../langs.ts';
import { EN } from './en.ts';
import type { ClientWords } from './facts.ts';
import type { SiteWords } from './types.ts';

// Every site language's words for /pricing, /connect, /how-to-connect and /demos, one file each.

export const SITE_WORDS: Record<SiteLang, SiteWords> = {
  en: EN,
  es: EN,
  ar: EN,
  fr: EN,
  pt: EN,
  th: EN,
};

/** Each app's setup on /connect, by language and slug; English's are content/clients.ts. */
export const CLIENT_WORDS: Record<Exclude<SiteLang, 'en'>, Record<string, ClientWords>> = {
  es: {},
  ar: {},
  fr: {},
  pt: {},
  th: {},
};
