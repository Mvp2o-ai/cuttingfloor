import * as z from 'zod/v4';

// progress.start and progress.set: a meter the agent moves while it builds something over many
// calls. The agent states the percent and the words; the server keeps them and the view shows
// them. The view (and any app) follows the meter through its feed, a link that answers the meter
// as it stands.

/** Limits that protect the server. */
export const PROGRESS_LIMITS = {
  /** How long a meter (and its feed) is kept after it starts. */
  keepMs: 24 * 3_600_000,
  titleChars: 120,
  messageChars: 200,
};

export const ProgressId = z
  .string()
  .regex(/^pg_[A-Za-z0-9_-]{32}$/)
  .describe('A meter, from progress.start');

const Percent = z.number().min(0).max(100).describe('How far along, 0 to 100: 100 ends the meter');
const Message = z
  .string()
  .min(1)
  .max(PROGRESS_LIMITS.messageChars)
  .describe('What is happening now, in plain words the user reads');

export const ProgressStartInput = z.object({
  title: z
    .string()
    .min(1)
    .max(PROGRESS_LIMITS.titleChars)
    .optional()
    .describe('What is being made, shown above the meter'),
  message: Message,
  percent: Percent.default(0),
});
export type ProgressStartInput = z.infer<typeof ProgressStartInput>;

export const ProgressSetInput = z.object({
  progress_id: ProgressId,
  message: Message,
  percent: Percent,
});
export type ProgressSetInput = z.infer<typeof ProgressSetInput>;

export const ProgressResult = z.object({
  progress_id: ProgressId,
  title: z.string().optional(),
  message: z.string(),
  percent: z.number(),
  done: z.boolean().describe('percent reached 100: the meter has ended'),
  updated_at: z.string(),
});
export type ProgressResult = z.infer<typeof ProgressResult>;

export const ProgressStartResult = ProgressResult.extend({
  feed: z
    .object({
      url: z.string().describe('GET: the meter as it stands (ProgressFeed)'),
      expires_at: z.string().describe('ISO time the link stops answering'),
    })
    .describe('For apps and the view; nothing for you to open'),
});
export type ProgressStartResult = z.infer<typeof ProgressStartResult>;

/**
 * What a feed link answers: the meter as it stands. ETag changes with every update; a request
 * with If-None-Match of the same answers 304.
 */
export const ProgressFeed = ProgressResult.extend({
  version: z.literal(1),
  started_at: z.string(),
  expires_at: z.string(),
});
export type ProgressFeed = z.infer<typeof ProgressFeed>;
