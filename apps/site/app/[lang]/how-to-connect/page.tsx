import type { Metadata } from 'next';
import { HowToConnectView, howToConnectMetadata } from '../../how-to-connect/view.tsx';
import { type LangProps, langParams, siteLang } from '../lang-page.ts';

// /how-to-connect in every site language but English.

export const dynamicParams = false;
export const generateStaticParams = langParams;

export async function generateMetadata({ params }: LangProps): Promise<Metadata> {
  return howToConnectMetadata(await siteLang(params));
}

export default async function TranslatedHowToConnect({ params }: LangProps) {
  return <HowToConnectView lang={await siteLang(params)} />;
}
