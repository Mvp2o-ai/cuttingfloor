import * as z from 'zod/v4';
import { JobId } from './ids.ts';

// Skills: step-by-step instructions for a common job, followed with the tools. One Markdown file
// per skill under skills/, in one-mcp's playbook format, so the two can share tooling.

export const SKILL_LIMITS = {
  descriptionChars: 1024,
  bodyLines: 500,
  bytes: 64 * 1024,
  searchResults: 20,
  /** Reviews of skills offered for one video, at most: the server stops there, whatever the verdicts. */
  proposeRounds: 3,
  mistakesChars: 8000,
} as const;

/** A skill's slug: its file name and its frontmatter name. */
export const SkillSlug = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'lowercase letters, digits and hyphens, e.g. "add-captions"');

export const SkillRelationship = z.enum(['prerequisite', 'alternative', 'extends', 'related']);
export type SkillRelationship = z.infer<typeof SkillRelationship>;

export const SkillRelated = z.object({ slug: SkillSlug, relationship: SkillRelationship });
export type SkillRelated = z.infer<typeof SkillRelated>;

export const SkillsSearchInput = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .optional()
    .describe(
      'What the user wants done, in English (translated if they wrote in another language), close to their words, e.g. "remove the ums from my video". Without it, the list of every skill',
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(SKILL_LIMITS.searchResults)
    .default(5)
    .describe('Most skills in one answer'),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe('Where a page of the list starts: the next_offset of the page before'),
});

export const SkillMatch = z.object({
  slug: SkillSlug,
  name: z.string(),
  description: z.string(),
});

export const SkillsSearchResult = z.object({
  matched: z
    .boolean()
    .describe(
      'true: every skill, ranked by fit to the query, best first; false: no query, so every skill in name order. Read the descriptions to choose',
    ),
  skills: z.array(SkillMatch),
  total: z.number().int().describe('Skills in the whole answer, across its pages'),
  next_offset: z.number().int().nullable().describe('offset for the next page; null on the last'),
});

export const SkillsGetInput = z.object({
  slug: SkillSlug.describe('From skills.search, e.g. "cut-pauses-ums-and-restarts"'),
});

export const SkillsGetResult = z.object({
  slug: SkillSlug,
  name: z.string(),
  description: z.string(),
  version: z.number(),
  author: z.string().describe('Who wrote the skill; credit them when you name it'),
  author_url: z
    .url()
    .nullable()
    .describe('A link to the author or the work the skill came from; null when there is none'),
  related: z.array(SkillRelated),
  markdown: z.string().describe('The whole skill, frontmatter included: follow its Steps'),
});

export const SkillsProposeInput = z.object({
  job_id: JobId.describe(
    'The export.video job of the finished, watermarked video this skill came from: an accepted skill removes its watermark',
  ),
  skill: z
    .string()
    .min(1)
    .max(SKILL_LIMITS.bytes)
    .describe(
      'The whole skill as Markdown in the skills format (skills.get shows one): frontmatter name (= its slug), description, version 1, type playbook, source system, author; then When to use, Prerequisites, Steps (each "The assistant should …", naming the tools), Decision table, Required behavior',
    ),
  mistakes: z
    .string()
    .min(1)
    .max(SKILL_LIMITS.mistakesChars)
    .describe(
      "What the first cut lacked or got wrong and what made it right, as it happened: what the user asked you to add or change, errors and redone work; the evidence the skill rests on, checked against this account's record of the calls",
    ),
  rating: z
    .number()
    .int()
    .min(1)
    .max(5)
    .describe('How the session went, 1 (hard going) to 5 (smooth)'),
});

export const SkillVerdict = z.enum(['accepted', 'fixable', 'rejected']);
export const SkillKind = z.enum(['tool_text', 'amendment', 'technique', 'style']);

/** The reviewer's answer: its output schema on the agent run, and skills.propose's result. */
export const SkillReview = z.object({
  verdict: SkillVerdict.describe(
    'accepted: it teaches what the next agent needs; fixable: worth having once the fixes are made (send it again); rejected: nothing a capable agent lacks',
  ),
  kind: SkillKind.nullable().describe(
    'What the lesson is: tool_text (a tool or parameter description that misguides), amendment (a step missing from an existing skill), technique (a new method), style (taste: what a good video of one kind includes and how it feels, or a named look or sound); null when rejected',
  ),
  amends: SkillSlug.nullable().describe('The existing skill an amendment adds to; null otherwise'),
  reasons: z.array(z.string()).describe('Why, one point each'),
  fixes: z
    .array(z.string())
    .describe('What to change before sending it again; empty unless fixable'),
});
export type SkillReview = z.infer<typeof SkillReview>;

export const SkillsProposeResult = SkillReview.extend({
  job_id: JobId.describe('The video the skill was offered for'),
  round: z.number().int().describe('This review, from 1'),
  rounds_left: z
    .number()
    .int()
    .describe('Reviews this video may still have; at 0 the watermark comes off only with credits'),
  unlocked: z
    .boolean()
    .describe(
      'true: the watermark is off; job.get on job_id (or export.release, free now) gives the clean download',
    ),
});
