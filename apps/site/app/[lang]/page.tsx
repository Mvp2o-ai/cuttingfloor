import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SITE_LANGS, type SiteLang } from '../../content/langs.ts';
import { HomeView, homeMetadata } from '../home.tsx';

// The home page in every site language but English, at /<lang> (English is /).

export const dynamicParams = false;

export function generateStaticParams() {
  return SITE_LANGS.filter((l) => l !== 'en').map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }> };

async function find(params: Props['params']): Promise<SiteLang | undefined> {
  const { lang } = await params;
  return lang !== 'en' && (SITE_LANGS as string[]).includes(lang) ? (lang as SiteLang) : undefined;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lang = await find(params);
  return lang ? homeMetadata(lang) : {};
}

export default async function TranslatedHome({ params }: Props) {
  const lang = await find(params);
  if (!lang) notFound();
  return <HomeView lang={lang} />;
}
