import { kaziUrl } from '../app/kazi.tsx';
import { KEPT, KEPT_DAYS } from '../app/pricing.ts';
import { API_URL, MCP_URL } from './clients.ts';
import { EN } from './site-words/en.ts';

// The ways to connect, by who is connecting: people who edit in an AI app they already use, and
// engineers who call the REST API with a key, from their app's backend or from code an LLM runs.
// /how-to-connect and its Markdown twin both read this list. The words are in content/site-words
// (English in en.ts), by each way's id; waysText puts one language's words on the ways.

export type WayIcon = 'kazi' | 'chat' | 'cowork' | 'terminal' | 'plug' | 'braces';

export interface Way {
  id: string;
  name: string;
  icon: WayIcon;
  text: string;
  /** A short tag on the card, such as what the way is best for. */
  tag?: string;
  links: Array<{ label: string; href: string; track: string }>;
  snippet?: { label: string; code: string };
}

/** One language's ways words, in EN.ways's shape. */
export type WaysWords = ReturnType<typeof EN.ways>;
/** The /how-to-connect page's own words. */
export type WaysPage = WaysWords['page'];

/** A way before its words: what it is, where its links go, what its snippet is. */
type Shape = {
  id: string;
  icon: WayIcon;
  links: Array<{ href: string; track: string }>;
  code?: string;
};

export const WAYS_UPDATED = '2026-11-28';

const CREATORS: Shape[] = [
  {
    id: 'kazi',
    icon: 'kazi',
    links: [
      { href: kaziUrl('home'), track: 'Ways: Kazi live' },
      { href: '/agents/kazi', track: 'Ways: Kazi page' },
    ],
  },
  { id: 'chatgpt', icon: 'chat', links: [{ href: '/connect#chatgpt', track: 'Ways: ChatGPT' }] },
  {
    id: 'claude-cowork',
    icon: 'cowork',
    links: [{ href: '/connect#claude-cowork', track: 'Ways: Cowork' }],
  },
  { id: 'codex', icon: 'terminal', links: [{ href: '/connect#codex', track: 'Ways: Codex' }] },
  {
    id: 'your-app',
    icon: 'plug',
    links: [{ href: '/connect#apps', track: 'Ways: any app' }],
    code: MCP_URL,
  },
];

const BUILDERS: Shape[] = [
  {
    id: 'rest',
    icon: 'braces',
    links: [
      { href: '/account#api-keys', track: 'Ways: REST key' },
      { href: `${API_URL}/openapi.json`, track: 'Ways: OpenAPI' },
    ],
    code: `curl ${API_URL}/v1/timeline.create \\
  -H 'Authorization: Bearer cf_…' \\
  -H 'Content-Type: application/json' \\
  -d '{"name": "First edit", "sequence": {"width": 1080, "height": 1920, "fps": {"num": 30, "den": 1}}}'`,
  },
  {
    id: 'code-execution',
    icon: 'terminal',
    links: [
      { href: '/account#api-keys', track: 'Ways: code key' },
      { href: `${API_URL}/openapi.json`, track: 'Ways: code OpenAPI' },
    ],
    code: `import os, requests

API = "${API_URL}/v1"
KEY = os.environ["CUTTINGFLOOR_KEY"]

def cf(tool, **args):
    r = requests.post(f"{API}/{tool}", json=args,
        headers={"Authorization": f"Bearer {KEY}"})
    body = r.json()
    if not r.ok:
        raise RuntimeError(body.get("hint") or body["message"])
    return body

t = cf("timeline.create", name="First edit",
    sequence={"width": 1080, "height": 1920,
              "fps": {"num": 30, "den": 1}})
print(t["timeline_id"])`,
  },
];

/** The engineers' guides, linked under the ways to build. */
const GUIDE_HREFS = [
  '/guides/add-video-editing-to-your-app',
  '/guides/build-your-own-video-editor',
  '/guides/vibe-code-a-video-editor',
] as const;

/** Every way's id, so a test can check each language words them all. */
export const WAY_IDS = [...CREATORS, ...BUILDERS].map((s) => s.id);

/** The ways, the guides and the engineers' questions, in one language's words. */
export function waysText(w: WaysWords) {
  const worded = (s: Shape): Way => {
    const t = w.ways[s.id];
    if (!t) throw new Error(`No words for the way ${s.id}`);
    return {
      id: s.id,
      name: t.name,
      icon: s.icon,
      ...(t.tag ? { tag: t.tag } : {}),
      text: t.text,
      links: s.links.map((l, i) => ({ label: t.links[i] ?? '', ...l })),
      ...(s.code !== undefined ? { snippet: { label: t.snippet ?? '', code: s.code } } : {}),
    };
  };
  return {
    WAYS_TITLE: w.title,
    WAYS_DESCRIPTION: w.description,
    CREATOR_WAYS: CREATORS.map(worded),
    BUILDER_WAYS: BUILDERS.map(worded),
    BUILDER_GUIDES: GUIDE_HREFS.map((href, i) => ({ label: w.guides[i] ?? '', href })),
    BUILDER_FAQS: w.faqs,
    /** The /how-to-connect page's own words. */
    page: w.page,
  };
}

const EN_TEXT = waysText(
  EN.ways({ mcpUrl: MCP_URL, apiUrl: API_URL, keptDays: String(KEPT_DAYS), kept: KEPT }),
);

export const WAYS_TITLE = EN_TEXT.WAYS_TITLE;
export const WAYS_DESCRIPTION = EN_TEXT.WAYS_DESCRIPTION;
export const CREATOR_WAYS: Way[] = EN_TEXT.CREATOR_WAYS;
export const BUILDER_WAYS: Way[] = EN_TEXT.BUILDER_WAYS;
/** Engineers' guides, linked under the ways to build. */
export const BUILDER_GUIDES = EN_TEXT.BUILDER_GUIDES;
/** Questions engineers ask, on /how-to-connect, in its FAQPage data and in its Markdown twin. */
export const BUILDER_FAQS = EN_TEXT.BUILDER_FAQS;
