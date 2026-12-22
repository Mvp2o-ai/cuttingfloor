import { markdownResponse } from '../lib/markdown.ts';
import { markdown } from './markdown.ts';

// The /presentation-video page as Markdown, at /presentation-video.md and for Accept: text/markdown.
export const dynamic = 'force-static';

export function GET() {
  return markdownResponse('/presentation-video', markdown());
}
