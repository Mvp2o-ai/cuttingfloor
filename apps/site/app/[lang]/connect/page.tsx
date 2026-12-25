import type { Metadata } from 'next';
import { ConnectView, connectMetadata } from '../../connect/view.tsx';
import { type LangProps, langParams, siteLang } from '../lang-page.ts';

// /connect in every site language but English.

export const dynamicParams = false;
export const generateStaticParams = langParams;

export async function generateMetadata({ params }: LangProps): Promise<Metadata> {
  return connectMetadata(await siteLang(params));
}

export default async function TranslatedConnect({ params }: LangProps) {
  return <ConnectView lang={await siteLang(params)} />;
}
