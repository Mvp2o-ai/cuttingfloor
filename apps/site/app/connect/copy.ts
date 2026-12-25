import { API_URL, MCP_URL } from '../../content/clients.ts';
import { EN } from '../../content/site-words/en.ts';
import { KEEP_FILES } from '../pricing.ts';

// The words on /connect that aren't one app's steps, shared by the page, its FAQPage data and
// its Markdown twin so the three never disagree. They are written in content/site-words (English
// in en.ts); these are the English ones the Markdown twin reads.

export const CONNECT_EN = EN.connect({ mcpUrl: MCP_URL, apiUrl: API_URL, keepFiles: KEEP_FILES });

export const CONNECT_TITLE = CONNECT_EN.title;
export const CONNECT_DESCRIPTION = CONNECT_EN.description;
export const CONNECT_LEAD = CONNECT_EN.lead;
export const HOW = CONNECT_EN.how.steps;
export const CONNECT_FAQS = CONNECT_EN.faqs;
