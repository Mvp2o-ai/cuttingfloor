import { chatgptUrl, claudeUrl } from '../ask-urls.ts';
import { doc, list } from '../lib/markdown.ts';
import { ASKS, DESCRIPTION, FAQS, QUESTIONS, STEPS, TITLE } from '../presentation-video/copy.ts';
import { ROUTES } from '../routes.ts';

// /presentation-video as Markdown, from the words the page renders.
export function markdown(): string {
  const asks = ASKS.map((a) => `${a} ([ChatGPT](${chatgptUrl(a)}) · [Claude](${claudeUrl(a)}))`);
  const faqs = FAQS.map((f) => `### ${f.q}\n\n${f.a}`).join('\n\n');
  return doc({
    path: '/presentation-video',
    title: TITLE,
    summary: DESCRIPTION,
    updated: ROUTES.find((r) => r.path === '/presentation-video')?.updated,
    body: `## How it goes\n\n${list(STEPS.map((s) => `${s.what}: ${s.how}`))}\n\n## What people ask Kazi\n\n${list(QUESTIONS)}\n\n## Ask your AI to…\n\n${list(asks)}\n\n## Questions\n\n${faqs}`,
  });
}
