import type { Metadata } from 'next';
import { PricingView, pricingMetadata } from '../../pricing/view.tsx';
import { type LangProps, langParams, siteLang } from '../lang-page.ts';

// /pricing in every site language but English.

export const dynamicParams = false;
export const generateStaticParams = langParams;

export async function generateMetadata({ params }: LangProps): Promise<Metadata> {
  return pricingMetadata(await siteLang(params));
}

export default async function TranslatedPricing({ params }: LangProps) {
  return <PricingView lang={await siteLang(params)} />;
}
