import { defineCollection, type Workspace } from '@cuttingfloor/core';
import type { Job } from '@cuttingfloor/jobs';

// What each owner's calls did, so a failure can be looked into after a deploy has replaced the
// container and its logs. One line per tool call and per job end, in the owner's day file on this
// server (`owners/{owner}/calls/{yyyy-mm-dd}.{node}.jsonl`), so servers never write the same file.
// A line keeps the tool, the time, how long it took and the outcome (an error's code and
// message), never the arguments or the result. Kept 30 days.

export const CALLS_TTL_MS = 30 * 24 * 3_600_000;

const MESSAGE_CHARS = 500;

/** The call log, a part per day and server (`{yyyy-mm-dd}.{node}.jsonl`). */
export const CALLS = defineCollection<CallEntry>({
  name: 'calls',
  scope: 'owner',
  fs: { dir: 'calls', ext: '.jsonl' },
  db: { ttlMs: CALLS_TTL_MS },
});

export interface CallEntry {
  at: string;
  tool: string;
  /** A tool call: how long the server took to answer. */
  ms?: number;
  /** A long call's job (its reply), or the job this line ends. */
  job_id?: string;
  /** A job's end: completed, failed or cancelled. */
  status?: string;
  ok: boolean;
  error?: { code: string; message: string };
  /**
   * A tool call: the app that made it (its MCP clientInfo name, else its User-Agent's product;
   * `rest` on /v1), and how it signed in (`oauth`, `script` or `kazi`). Absent on lines from
   * before 2026-12-17, and locally.
   */
  client?: string;
  via?: string;
  /**
   * A tool call that carried an older contract key (the tool's arguments changed since the app
   * read its list): the key it sent. The call ran when its arguments fit, with a warning.
   */
  outdated?: string;
}

export async function recordCall(
  ws: Workspace,
  node: string,
  owner: string,
  entry: CallEntry,
): Promise<void> {
  await ws.records.log(CALLS, { owner, part: `${entry.at.slice(0, 10)}.${node}` }).append(entry);
}

/** The owner's call log, every server's day files, oldest first; lines that don't parse are skipped. */
export async function readCalls(ws: Workspace, owner: string): Promise<CallEntry[]> {
  const entries = await ws.records.log(CALLS, { owner }).read();
  return entries.sort((a, b) => a.at.localeCompare(b.at));
}

/** Where a result says the call came from an out-of-date tool list (the key it sent), for the call log. */
export const OUTDATED_META = 'cuttingfloor.ai/outdated';

/** A tool result's outcome: a CfError's code and message, or the SDK's text for its own refusals. */
export function callOutcome(
  result: unknown,
): Pick<CallEntry, 'ok' | 'error' | 'job_id' | 'outdated'> {
  const r = (result ?? {}) as {
    _meta?: Record<string, unknown>;
    isError?: boolean;
    structuredContent?: { code?: unknown; message?: unknown; job_id?: unknown };
    content?: { type: string; text?: string }[];
    taskId?: unknown;
  };
  const sc = r.structuredContent;
  const job = typeof sc?.job_id === 'string' ? sc.job_id : r.taskId;
  const sent = r._meta?.[OUTDATED_META];
  const outdated = typeof sent === 'string' ? { outdated: sent } : {};
  if (!r.isError)
    return { ok: true, ...(typeof job === 'string' ? { job_id: job } : {}), ...outdated };
  const text = r.content?.find((c) => c.type === 'text')?.text ?? '';
  return {
    ok: false,
    error: {
      code: typeof sc?.code === 'string' ? sc.code : 'invalid_call',
      message: (typeof sc?.message === 'string' ? sc.message : text).slice(0, MESSAGE_CHARS),
    },
    ...outdated,
  };
}

/** A job's end as a call-log line. */
export function jobEnd(job: Job): CallEntry {
  const result = job.result as
    | { isError?: boolean; structuredContent?: { code?: unknown; message?: unknown } }
    | undefined;
  const failed = job.status !== 'completed' || result?.isError;
  const sc = result?.structuredContent;
  const error = job.error
    ? { code: 'job_failed', message: job.error.message }
    : result?.isError
      ? { code: String(sc?.code ?? 'error'), message: String(sc?.message ?? '') }
      : job.status === 'cancelled'
        ? { code: 'cancelled', message: job.statusMessage ?? '' }
        : undefined;
  return {
    at: job.lastUpdatedAt,
    tool: job.tool,
    job_id: job.id,
    status: job.status,
    ok: !failed,
    ...(error ? { error: { ...error, message: error.message.slice(0, MESSAGE_CHARS) } } : {}),
  };
}
