import type { Metadata } from 'next';
import { HomeView, homeMetadata } from '../home.tsx';
import { type LangProps, langParams, siteLang } from './lang-page.ts';

// The home page in every site language but English, at /<lang> (English is /).

export const dynamicParams = false;
export const generateStaticParams = langParams;

export async function generateMetadata({ params }: LangProps): Promise<Metadata> {
  return homeMetadata(await siteLang(params));
}

export default async function TranslatedHome({ params }: LangProps) {
  return <HomeView lang={await siteLang(params)} />;
}
