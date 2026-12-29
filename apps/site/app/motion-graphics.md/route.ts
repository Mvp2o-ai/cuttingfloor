import { markdownResponse } from '../lib/markdown.ts';
import { markdown } from './markdown.ts';

// The /motion-graphics page as Markdown, at /motion-graphics.md and for Accept: text/markdown.
export const dynamic = 'force-static';

export function GET() {
  return markdownResponse('/motion-graphics', markdown());
}
