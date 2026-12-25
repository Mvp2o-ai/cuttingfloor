import type { EN } from './en.ts';
import type { ClientWords } from './facts.ts';

/** The words of /pricing, /connect, /how-to-connect and /demos in one language: English's shape. */
export type SiteWords = typeof EN;

/**
 * A language other than English: the same words, plus each app's setup on /connect by its slug
 * (English's are content/clients.ts).
 */
export type TranslatedWords = SiteWords & { clients: Record<string, ClientWords> };
