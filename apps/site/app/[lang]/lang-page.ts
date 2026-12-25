import { notFound } from 'next/navigation';
import { SITE_LANGS, type SiteLang } from '../../content/langs.ts';

// A site page in every site language but English, at /<lang><path>: the params each one builds,
// and the language a request names (any other path under /<lang>/ is not found).

export function langParams() {
  return SITE_LANGS.filter((l) => l !== 'en').map((lang) => ({ lang }));
}

export type LangProps = { params: Promise<{ lang: string }> };

export async function siteLang(params: LangProps['params']): Promise<Exclude<SiteLang, 'en'>> {
  const { lang } = await params;
  const l = SITE_LANGS.find((s): s is Exclude<SiteLang, 'en'> => s === lang && s !== 'en');
  if (!l) notFound();
  return l;
}
