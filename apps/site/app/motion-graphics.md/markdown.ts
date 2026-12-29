import { chatgptUrl, claudeUrl } from '../ask-urls.ts';
import { kaziUrl } from '../kazi.tsx';
import { abs, doc, list, pageLink } from '../lib/markdown.ts';
import {
  AFTER,
  ASKS,
  BEFORE,
  DEMO,
  DESCRIPTION,
  FAQS,
  STEPS,
  TITLE,
} from '../motion-graphics/copy.ts';
import { ROUTES } from '../routes.ts';

// /motion-graphics as Markdown, from the words the page renders.
export function markdown(): string {
  return doc({
    path: '/motion-graphics',
    title: TITLE,
    summary: DESCRIPTION,
    updated: ROUTES.find((r) => r.path === '/motion-graphics')?.updated,
    body: `## Live demo\n\nOne click opens Kazi in your browser, free, with no sign-up: ${kaziUrl('motion-graphics', '/motion-graphics')}. Your AI:\n\n${list(STEPS)}\n\n[${AFTER.label}](${abs(AFTER.src)}) · [${BEFORE.label}](${abs(BEFORE.src)}) · ${pageLink('every step and tool call', DEMO)}.\n\n## Ask your AI\n\nEach opens a new chat with the request typed in; your AI needs cuttingfloor connected once (${pageLink('connect', '/connect')}).\n\n${list(
      ASKS.map((a) => `${a} [ChatGPT](${chatgptUrl(a)}) · [Claude](${claudeUrl(a)})`),
    )}\n\n## Questions\n\n${FAQS.map((f) => `**${f.q}** ${f.a}`).join('\n\n')}`,
  });
}
