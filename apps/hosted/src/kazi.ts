import type { AgentRun, AgentRunRequest, AgentRuns } from '@cuttingfloor/server';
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
   * An agent run for this product (partner runs, contract v1): its own service account, a kit
   * with only the `servers` named (none: it reads only the material), the answer held to
   * `output_schema`. The same `ref` answers with the same run.
   */
  startRun(body: AgentRunRequest): Promise<{ run_id: string; status: string }> {
    return this.#call('POST', '/api/partner/runs', body);
  }

  /** A run, once done or after waiting up to `waitSeconds` (≤120) for it. */
  getRun(runId: string, waitSeconds: number): Promise<AgentRun> {
    return this.#call(
      'GET',
      `/api/partner/runs/${encodeURIComponent(runId)}?wait=${waitSeconds}`,
      undefined,
      (waitSeconds + 15) * 1000,
    );
  }

  async cancelRun(runId: string): Promise<void> {
    await this.#call('POST', `/api/partner/runs/${encodeURIComponent(runId)}/cancel`, {});
  }

  /** As AgentRuns, for skills.propose's reviews. */
  agentRuns(): AgentRuns {
    return {
      start: (request) => this.startRun(request),
      get: (runId, wait) => this.getRun(runId, wait),
      cancel: (runId) => this.cancelRun(runId),
    };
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
