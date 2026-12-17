import { markdownResponse } from '../lib/markdown.ts';
import { markdown } from './markdown.ts';

// The /spotlights page as Markdown, at /spotlights.md and for Accept: text/markdown.
export const dynamic = 'force-static';

export function GET() {
  return markdownResponse('/spotlights', markdown());
}
