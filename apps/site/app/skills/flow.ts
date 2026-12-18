import type { Skill } from '../../content/skills.ts';

// A skill as a flow, read from its own text: its numbered steps in order, the other skills each
// step leans on (named by slug, or "the QA skill"), and the tools each step calls (`family.verb`
// in backticks). Nothing here knows which skill it is reading.

export type FlowStep = {
  n: number;
  label: string;
  text: string;
  skills: string[];
  tools: string[];
};
export type Flow = { steps: FlowStep[]; skills: string[]; tools: string[] };

const QA = 'how-to-qa-a-video-or-image-edit-before-delivery';

/** A step's few leading words: its first clause, without the "The assistant should" lead-in. */
export function stepLabel(text: string): string {
  let t = text
    .replace(/^The assistant should\s+/i, '')
    .split(/[:;(]|\.\s/)[0]
    ?.replace(/`/g, '')
    ?.trim()
    .replace(/[,\s]+$/, '')
    .replace(/(\s+(with|by|the|and|a|an|its|their))+$/i, '');
  if (!t) t = text;
  const words = t.split(/\s+/);
  const out = words.length > 10 ? `${words.slice(0, 9).join(' ').replace(/,$/, '')}…` : t;
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export function skillFlow(s: Skill, all: readonly Skill[]): Flow {
  const lines = s.body.split('\n');
  const from = lines.findIndex((l) => /^##\s+Steps\s*$/.test(l));
  const steps: FlowStep[] = [];
  for (const line of from < 0 ? [] : lines.slice(from + 1)) {
    if (/^##\s/.test(line)) break;
    const m = /^(\d+)\.\s+(.+)$/.exec(line);
    if (!m) continue;
    const text = m[2] as string;
    const skills = all
      .filter((o) => o.slug !== s.slug && new RegExp(`\\b${o.slug}\\b`).test(text))
      .map((o) => o.slug);
    if (s.slug !== QA && /\bthe QA skill\b/i.test(text) && !skills.includes(QA)) skills.push(QA);
    const tools = [
      ...new Set([...text.matchAll(/`([a-z]+\.[a-z_]+)/g)].map((t) => t[1] as string)),
    ];
    steps.push({ n: Number(m[1]), label: stepLabel(text), text, skills, tools });
  }
  const uniq = (xs: string[]) => [...new Set(xs)];
  return {
    steps,
    skills: uniq(steps.flatMap((x) => x.skills)),
    tools: uniq(steps.flatMap((x) => x.tools)),
  };
}
