import type { Metadata } from 'next';
import { DemosView, demosMetadata } from '../../demos/view.tsx';
import { type LangProps, langParams, siteLang } from '../lang-page.ts';

// /demos in every site language but English.

export const dynamicParams = false;
export const generateStaticParams = langParams;

export async function generateMetadata({ params }: LangProps): Promise<Metadata> {
  return demosMetadata(await siteLang(params));
}

export default async function TranslatedDemos({ params }: LangProps) {
  return <DemosView lang={await siteLang(params)} />;
}
