import type { SiteLang } from '../langs.ts';
import { AR } from './ar.ts';
import { EN } from './en.ts';
import { ES } from './es.ts';
import type { ClientWords } from './facts.ts';
import { FR } from './fr.ts';
import { PT } from './pt.ts';
import { TH } from './th.ts';
import type { SiteWords } from './types.ts';

// Every site language's words for /pricing, /connect, /how-to-connect and /demos, one file each.

export const SITE_WORDS: Record<SiteLang, SiteWords> = {
  en: EN,
  es: ES,
  ar: AR,
  fr: FR,
  pt: PT,
  th: TH,
};

/** Each app's setup on /connect, by language and slug; English's are content/clients.ts. */
export const CLIENT_WORDS: Record<Exclude<SiteLang, 'en'>, Record<string, ClientWords>> = {
  es: ES.clients,
  ar: AR.clients,
  fr: FR.clients,
  pt: PT.clients,
  th: TH.clients,
};
