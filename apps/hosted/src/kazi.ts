import { AgentRunnerFailed, type AgentRuns, type AgentTask } from '@cuttingfloor/server';
import * as z from 'zod/v4';

// Kazi, cuttingfloor's sister product, over its partner API: the one-time link that takes someone
// who just signed up on our site on into Kazi, and the page a watermarked video is watched and
// shared on (/v/cuttingfloor/<release id>, video page contract v1). Nothing else: each product
// keeps its own credits (ours are ledger.ts) and its own activity. Server to server, with a bearer
// key whose hash Kazi holds.

/**
 * Kazi refused the request: its shape (400), a thing it doesn't have (404, e.g. a draft another
 * Show me replaced), or a limit reached (429), with Kazi's reason. Sending it again as it is won't
 * help.
 */
export class KaziRefused extends Error {
  readonly status: 400 | 404 | 429;
  constructor(message: string, status: 400 | 404 | 429 = 400) {
    super(message);
    this.status = status;
  }
}

/** How long one check on a partner run waits for it to end (Kazi takes up to 120 s). */
const RUN_WAIT_S = 60;
/** A run's time at Kazi: within the 12 minutes Kazi's liveness check allows any run today. */
const RUN_MINUTES = 10;
/** Kazi's run failures that are its own (contract v1.1), not the task's. */
const RUNNER_CODES = new Set(['time_limit', 'quiet_timeout', 'infra_error']);
/** Checks on a run that may fail in a row before the wait gives up. */
const RUN_MISSES = 3;

/** A partner run as Kazi answers (contract v1). */
interface PartnerRun {
  run_id: string;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  result?: unknown;
  error?: { code: string; message: string } | null;
}

export class Kazi {
  #url: string;
  #key: string;

  constructor(url: string, key: string) {
    this.#url = url.replace(/\/$/, '');
    this.#key = key;
  }

  /**
   * A one-time link that opens Kazi signed in as this person, with cuttingfloor connected to this
   * same account, on the playbook share `share_code` (the same key, as both sides are ours).
   * `name` names a Kazi account made for them; one they already have keeps its own. `via` is the
   * AI app they came from (chatgpt, claude), so the demo leads with how to add cuttingfloor there.
   * `arguments` go to the share's hand-off call (the share's definition says which names it takes).
   */
  handoff(body: {
    email: string;
    workos_user_id: string;
    share_code: string;
    name?: string;
    via?: string;
    arguments?: Record<string, unknown>;
  }): Promise<{ url: string; expires_at: string }> {
    return this.#call('POST', '/api/partner/cuttingfloor/handoff', body);
  }

  /**
   * Registers a watermarked file's page, idempotently: Kazi fetches `source_url` (the marked
   * copy) only later, and a fresh one replaces the old until it has.
   */
  registerVideo(
    id: string,
    body: {
      source_url: string;
      content_type: string;
      title?: string;
      owner_email: string;
      release_url: string;
    },
  ): Promise<{ version: number; page_url: string; status: string }> {
    return this.#call('PUT', `/api/partner/videos/${encodeURIComponent(id)}`, body);
  }

  /**
   * Shares a registered video for discussion: Kazi emails each new recipient a link to its page
   * and posts the message and attachments there; `uploads` are where the attachments' bytes go.
   */
  shareVideo(id: string, body: VideoShare & { owner_email: string }): Promise<VideoShareAnswer> {
    return this.#call('POST', `/api/partner/videos/${encodeURIComponent(id)}/shares`, body);
  }

  /**
   * Runs an agent task on Kazi's partner runs (contract v1): this product's service account, a
   * kit with no tools (it reads only the material), the answer held to the task's schema. Starts
   * the run, waits for it with long polls, cancels it when `signal` aborts. A run that could not
   * start throws AgentUnreachable; one that failed throws with Kazi's reason.
   */
  async runAgent(task: AgentTask, signal: AbortSignal): Promise<unknown> {
    let run: PartnerRun;
    try {
      run = await this.#call<PartnerRun>('POST', '/api/partner/runs', {
        instructions: task.prompt,
        material: task.material,
        output_schema: task.schema,
        max_minutes: RUN_MINUTES,
        ref: task.ref,
      });
    } catch (error) {
      throw new AgentRunnerFailed((error as Error).message);
    }
    const path = `/api/partner/runs/${encodeURIComponent(run.run_id)}`;
    const cancel = () => void this.#call('POST', `${path}/cancel`, {}).catch(() => undefined);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      let misses = 0;
      while (run.status === 'queued' || run.status === 'running') {
        signal.throwIfAborted();
        try {
          run = await this.#call<PartnerRun>(
            'GET',
            `${path}?wait=${RUN_WAIT_S}`,
            undefined,
            (RUN_WAIT_S + 15) * 1000,
          );
          misses = 0;
        } catch (error) {
          // The run goes on at Kazi while a check fails; a few in a row end the wait, and the run.
          if (++misses >= RUN_MISSES) {
            cancel();
            throw new AgentRunnerFailed((error as Error).message);
          }
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    if (run.status !== 'done') {
      const reason = run.error?.message ?? `the run was ${run.status}`;
      // Out of time, no progress for too long, or Kazi's own trouble: no task can cause those in a
      // run with no tools. A run that ended without a fitting answer is the task's.
      throw RUNNER_CODES.has(run.error?.code ?? '')
        ? new AgentRunnerFailed(reason)
        : new Error(reason);
    }
    return run.result;
  }

  /** As AgentRuns, for skills.propose's reviews. */
  agentRuns(): AgentRuns {
    return { run: (task, signal) => this.runAgent(task, signal) };
  }

  async #call<T>(method: string, path: string, body?: unknown, timeoutMs = 10_000): Promise<T> {
    const res = await fetch(`${this.#url}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.#key}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const out = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (res.status === 400) throw new KaziRefused(out.error ?? 'bad request');
    if (res.status === 404) throw new KaziRefused(out.error ?? 'not found', 404);
    if (res.status === 429) throw new KaziRefused(out.error ?? 'a limit was reached', 429);
    if (!res.ok) throw new Error(`Kazi ${method} ${path.split('?')[0]}: ${res.status}`);
    return out;
  }
}

const Message = z.string().max(4000).optional();
const Attachments = z
  .array(
    z.object({
      name: z.string().min(1).max(200),
      content_type: z.string().min(1).max(255),
      size_bytes: z
        .number()
        .int()
        .positive()
        .max(200 * 1024 * 1024),
    }),
  )
  .max(10)
  .optional();
const Key = z.string().min(8).max(128);

/**
 * A share of a video for discussion, as the owner's view sends it (Kazi's video page contract v2,
 * its limits): one call that sends it to people with the message and documents; a draft that
 * emails nobody and only the owner sees (Show me); or a draft sent to people, by its post_id and
 * the recipients alone. Any number of recipients: only the request's size bounds the list.
 */
export const VideoShareInput = z.union([
  z.strictObject({ post_id: z.string().min(1).max(128), recipients: z.array(z.email()).min(1) }),
  z.strictObject({
    draft: z.literal(true),
    message: Message,
    attachments: Attachments,
    idempotency_key: Key,
  }),
  z.strictObject({
    recipients: z.array(z.email()).min(1),
    message: Message,
    attachments: Attachments,
    idempotency_key: Key,
  }),
]);
export type VideoShare = z.infer<typeof VideoShareInput>;

/** Kazi's answer to a share: who was emailed, and where each attachment's bytes go. */
export interface VideoShareAnswer {
  version: number;
  page_url: string;
  post_id: string;
  recipients: Array<{ email: string; status: string }>;
  uploads: Array<{
    name: string;
    asset_id: string;
    part_size: number;
    parts: Array<{ part_number: number; upload_url: string }>;
    complete_url: string;
  }>;
}
