import type { Metadata } from 'next';
import { pageLanguages } from '../content/langs.ts';
import { HomeView } from './home.tsx';

// The home page's Markdown version is /index.md; layout.tsx has the rest of its metadata. The
// other languages are app/[lang]/page.tsx.
export const metadata: Metadata = {
  alternates: {
    canonical: '/',
    languages: pageLanguages('/'),
    types: { 'text/markdown': '/index.md' },
  },
};

export default function Home() {
  return <HomeView lang="en" />;
}
