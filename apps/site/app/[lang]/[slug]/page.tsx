import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GUIDES, guide, type Lang } from '../../../content/guides.ts';
import { GuideView, guideMetadata } from '../../guides/guide.tsx';

// Guides in every language but English, at /<lang>/<slug> (English ones are /guides/<slug>).

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.filter((g) => g.lang !== 'en').map((g) => ({ lang: g.lang, slug: g.slug }));
}

type Props = { params: Promise<{ lang: string; slug: string }> };

async function find(params: Props['params']) {
  const { lang, slug } = await params;
  return lang === 'en' ? undefined : guide(lang as Lang, slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = await find(params);
  return g ? guideMetadata(g) : {};
}

export default async function TranslatedGuidePage({ params }: Props) {
  const g = await find(params);
  if (!g) notFound();
  return <GuideView g={g} />;
}
