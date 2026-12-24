import { readFileSync } from 'node:fs';
import { defineCollection } from '@cuttingfloor/core';
import type { Job } from '@cuttingfloor/jobs';
import { type SkillReview as Review, SkillReview, type TimelineDoc } from '@cuttingfloor/schema';
import { skills } from '@cuttingfloor/skills';
import * as z from 'zod/v4';
import { readCalls } from '../calls.ts';
import type { Runtime } from '../runtime.ts';
import type { ToolDef } from '../tool-set.ts';

// A skill offered for a video (skills.propose) is judged by an agent this server runs as
// infrastructure, never by the agent that wrote it: one-mcp's partner runs (contract v1,
// plans/skill-contributions), a near-empty kit reading only the material sent here, with the brief
// below and its answer held to SkillReview. The server, not the reviewer, counts the rounds.

/** One agent run, as the partner API answers (contract v1). */
export interface AgentRun {
  run_id: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  progress: { step?: number; note?: string } | null;
  result: unknown;
  error: { code: string; message: string } | null;
}

export interface AgentRunRequest {
  instructions: string;
  material: Array<{ name: string; text: string }>;
  output_schema: Record<string, unknown>;
  max_turns?: number;
  max_minutes?: number;
  label?: string;
  /** Idempotent per product: the same ref answers with the same run. */
  ref?: string;
}

/** Agents run for this server (hosted: Kazi's partner runs). Absent, skills.propose can't review. */
export interface AgentRuns {
  start(request: AgentRunRequest): Promise<{ run_id: string; status: string }>;
  /** The run, after waiting up to `waitSeconds` (≤120) for it to finish. */
  get(runId: string, waitSeconds: number): Promise<AgentRun>;
  cancel(runId: string): Promise<void>;
}

/** The reviewer's brief: the contract, then the prompt-injection-defense skill it applies. */
export const REVIEW_BRIEF = [
  readFileSync(new URL('./brief.md', import.meta.url), 'utf8'),
  readFileSync(new URL('./prompt-injection-defense.md', import.meta.url), 'utf8'),
].join('\n\n---\n\n');

/** The reviewer's answer as JSON Schema, which the run holds its result to. */
export const REVIEW_SCHEMA = z.toJSONSchema(SkillReview, {
  target: 'draft-2020-12',
  io: 'output',
}) as Record<string, unknown>;

/** The stages the brief names, in order, each the fraction of the review done once reached. */
export const REVIEW_STAGES = [
  'Checking against existing skills',
  'Checking the account against the record',
  'Weighing what it teaches',
  'Writing the verdict',
] as const;

/** One review of a skill offered for a video, kept with the video's rounds. */
export interface RoundEntry {
  round: number;
  at: string;
  slug: string;
  verdict: Review['verdict'];
  kind: Review['kind'];
  reasons: string[];
  fixes: string[];
}

/** A video's reviews (id: its export job). `rounds` counts the reviews started, never undone by a verdict. */
export const SKILL_ROUNDS = defineCollection<{ rounds: number; reviews: RoundEntry[] }>({
  name: 'skill_rounds',
  scope: 'owner',
  fs: { dir: 'skill-rounds' },
});

/** An accepted skill, credited to the account that offered it, for the library to take in. */
export interface Contribution {
  slug: string;
  owner: string;
  job_id: string;
  kind: Review['kind'];
  amends: string | null;
  markdown: string;
  reasons: string[];
  accepted_at: string;
}

export const SKILL_CONTRIBUTIONS = defineCollection<Contribution>({
  name: 'skill_contributions',
  scope: 'global',
  fs: { dir: 'skill-contributions' },
});

/** What the material may hold in all, under the partner API's 512 KB. */
const MATERIAL_BYTES = 480 * 1024;
const RECORD_BYTES = 200 * 1024;
const TOOL_TEXT_BYTES = 120 * 1024;
const OP_ARGS_CHARS = 2000;
const CHAIN_DOCS = 400;
const CLOSEST_SKILLS = 4;
/** How far before the export the call log is read: a session making one video. */
const SESSION_MS = 24 * 3_600_000;

const bytes = (s: string) => Buffer.byteLength(s, 'utf8');

/** Keeps the end of a list of lines (the latest) within a byte budget, saying how many it left out. */
function lastLines(lines: string[], budget: number): string {
  const kept: string[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i] as string;
    used += bytes(line) + 1;
    if (used > budget) {
      kept.unshift(`(${i + 1} earlier lines left out)`);
      break;
    }
    kept.unshift(line);
  }
  return kept.join('\n');
}

/** The material for one review: the draft, the agent's account, the record, the library, the tools. */
export async function reviewMaterial(input: {
  runtime: Runtime;
  owner: string;
  exportJob: Job;
  skill: string;
  mistakes: string;
  rating: number;
  tools: ToolDef[];
  previous: RoundEntry[];
}): Promise<Array<{ name: string; text: string }>> {
  const { runtime: rt, owner, exportJob } = input;
  const since = new Date(Date.parse(exportJob.createdAt) - SESSION_MS).toISOString();
  const calls = (await readCalls(rt.ws, owner)).filter((c) => c.at >= since);
  const chain: string[] = [];
  let id: string | null = exportJob.meta?.timeline_id ?? null;
  while (id && chain.length < CHAIN_DOCS) {
    // A link of the chain that has gone ends it: the record is what is left.
    const doc: TimelineDoc | undefined = await rt.timelines.find(owner, id).catch(() => undefined);
    if (!doc) break;
    const args = JSON.stringify(doc.op?.args ?? null);
    chain.unshift(
      `${doc.op?.tool ?? 'timeline.create'} ${args.length > OP_ARGS_CHARS ? `${args.slice(0, OP_ARGS_CHARS)}…` : args}`,
    );
    id = doc.parent;
  }
  const record = [
    'Call log (oldest first; tool, outcome, error; arguments are never kept):',
    lastLines(
      calls.map((c) =>
        [
          c.at,
          c.tool,
          c.ok ? 'ok' : 'error',
          c.status ?? '',
          c.error ? `${c.error.code}: ${c.error.message}` : '',
        ]
          .filter(Boolean)
          .join(' | '),
      ),
      RECORD_BYTES / 2,
    ),
    '',
    `Edits that made the exported timeline (${exportJob.meta?.timeline_id ?? 'unknown'}), first to last:`,
    lastLines(chain, RECORD_BYTES / 2),
  ].join('\n');
  const called = new Set(calls.map((c) => c.tool));
  const toolText = lastLines(
    input.tools
      .filter((t) => called.has(t.name))
      .map((t) => `## ${t.name}\n${t.config.description ?? ''}`),
    TOOL_TEXT_BYTES,
  );
  const { index, library } = await skills();
  const description = /^description:\s*(.+)$/m.exec(input.skill)?.[1] ?? input.skill.slice(0, 500);
  const closest = await index.search(description, CLOSEST_SKILLS);
  const existing = [
    ...index.list().map((s) => `- ${s.slug}: ${s.description}`),
    '',
    ...closest.map(
      (c) =>
        `=== ${c.slug} (in full) ===\n${library.skills.find((s) => s.slug === c.slug)?.markdown ?? ''}`,
    ),
  ].join('\n');
  const material = [
    { name: 'skill', text: input.skill },
    {
      name: 'mistakes',
      text: `${input.mistakes}\n\nRating of the session: ${input.rating} of 5`,
    },
    { name: 'record', text: record },
    { name: 'tool_text', text: toolText },
    { name: 'existing_skills', text: existing },
    ...(input.previous.length
      ? [{ name: 'previous_rounds', text: JSON.stringify(input.previous, null, 1) }]
      : []),
  ];
  // The library is the part that can give way: whole skills drop out before the evidence does.
  const lib = material.find((m) => m.name === 'existing_skills');
  if (lib && material.reduce((n, m) => n + bytes(m.text), 0) > MATERIAL_BYTES) {
    lib.text = index
      .list()
      .map((s) => `- ${s.slug}: ${s.description}`)
      .join('\n');
  }
  return material;
}

/** How far along a review is, from the stage its run last reported. */
export function stageProgress(note: string | undefined): number {
  const i = REVIEW_STAGES.findIndex((s) => note?.startsWith(s));
  return i < 0 ? 0.05 : 0.1 + (0.85 * i) / REVIEW_STAGES.length;
}
