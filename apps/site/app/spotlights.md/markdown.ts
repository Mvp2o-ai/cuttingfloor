import { chatgptUrl, claudeUrl } from '../ask-urls.ts';
import { doc, list, pageLink } from '../lib/markdown.ts';
import { ROUTES } from '../routes.ts';
import { DESCRIPTION, SPOTLIGHTS, STEPS, TITLE } from '../spotlights/copy.ts';

// /spotlights as Markdown, from the words the page renders.
export function markdown(): string {
  const videos = SPOTLIGHTS.map(
    (v) =>
      `### ${v.title}\n\n${v.kind} · ${v.channel} · ${v.length} · https://youtu.be/${v.youtube}\n\n${v.blurb}\n\nThe prompt: ${v.prompt} ([ChatGPT](${chatgptUrl(v.prompt)}) · [Claude](${claudeUrl(v.prompt)}))`,
  ).join('\n\n');
  return doc({
    path: '/spotlights',
    title: TITLE,
    summary: DESCRIPTION,
    updated: ROUTES.find((r) => r.path === '/spotlights')?.updated,
    body: `## The spotlights\n\n${videos}\n\n## What the agent does with one prompt\n\nIt follows the ${pageLink('make-a-spotlight skill', '/skills/make-a-spotlight')}:\n\n${list(
      STEPS.map((s) => `${s.what}: ${s.how}`),
    )}`,
  });
}
