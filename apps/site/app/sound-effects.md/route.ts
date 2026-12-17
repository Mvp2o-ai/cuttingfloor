import { markdownResponse } from '../lib/markdown.ts';
import { markdown } from './markdown.ts';

// The /sound-effects page as Markdown, at /sound-effects.md and for Accept: text/markdown.
export const dynamic = 'force-static';

export function GET() {
  return markdownResponse('/sound-effects', markdown());
}
