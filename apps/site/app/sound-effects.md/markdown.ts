import { chatgptUrl, claudeUrl } from '../ask-urls.ts';
import { kaziUrl } from '../kazi.tsx';
import { abs, doc, list, pageLink } from '../lib/markdown.ts';
import { ROUTES } from '../routes.ts';
import { AFTER, ASKS, BEFORE, DESCRIPTION, STEPS, TITLE } from '../sound-effects/copy.ts';

// /sound-effects as Markdown, from the words the page renders.
export function markdown(): string {
  return doc({
    path: '/sound-effects',
    title: TITLE,
    summary: DESCRIPTION,
    updated: ROUTES.find((r) => r.path === '/sound-effects')?.updated,
    body: `## Live demo\n\nOne click opens Kazi in your browser, free, with no sign-up: ${kaziUrl('sound-effects', '/sound-effects')}. Kazi:\n\n${list(STEPS)}\n\n[${AFTER.label}](${abs(AFTER.src)}) · [${BEFORE.label}](${abs(BEFORE.src)}) (Big Buck Bunny © Blender Foundation, CC BY 3.0).\n\n## Ask your AI\n\nEach opens a new chat with the request typed in; your AI needs cuttingfloor connected once (${pageLink('connect', '/connect')}).\n\n${list(
      ASKS.map((a) => `${a} [ChatGPT](${chatgptUrl(a)}) · [Claude](${claudeUrl(a)})`),
    )}\n\n## The sounds\n\nThousands of free sounds (CC0 and public domain) plus ${pageLink('community sounds', '/community-sounds')} creators share. Your AI searches them by describing a sound in words.`,
  });
}
