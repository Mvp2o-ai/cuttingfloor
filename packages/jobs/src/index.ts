import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import {
  type Collection,
  defineCollection,
  floorChanged,
  type JobCall,
  OUTPUTS,
  outsideCall,
  type Records,
  randomId,
  replaying,
  takeJobCall,
  type Workspace,
} from '@cuttingfloor/core';
import { CfError, KEEP_MS, type ToolError } from '@cuttingfloor/schema';
import type { HostSampler } from './host.ts';
import { mayClaim, mayClaimAmong, openNodes, readPoolView } from './placement.ts';
import {
  API_CANDIDATE,
  JOB_QUEUE,
  POOL_CANDIDATES,
  POOL_LANES,
  POOL_NODES,
  POOL_RELEASE,
  type QueueEntry,
} from './pool.ts';

export { type HostSampler, hostSampler } from './host.ts';
export {
  fits,
  mayClaim,
  mayClaimAmong,
  type OpenNode,
  openNodes,
  type PoolView,
  qualifies,
  readPoolView,
  takes,
  toStart,
} from './placement.ts';
export {
  API_CANDIDATE,
  type Candidate,
  type HostUse,
  JOB_QUEUE,
  NODE_SEEN_MS,
  POOL_CANDIDATES,
  POOL_LANES,
  POOL_NODES,
  POOL_RELEASE,
  POOL_START_FAILURE,
  type PoolNode,
  type PoolStartFailure,
  poolDemand,
  type QueueEntry,
  WORKER_COLLECTIONS,
  WORKER_ENV,
  WORKER_KEYS,
} from './pool.ts';

/**
 * The durable job store. One record serves two surfaces: MCP Tasks
 * (`io.modelcontextprotocol/tasks`) and the job.get/list/cancel tools; job id = task id.
 * Records are files, `owners/{owner}/jobs/{job_id}.json`, written and fsynced before the job id
 * is returned. No database, no queue.
 */
export type JobStatus = 'working' | 'completed' | 'failed' | 'cancelled';

/** A tool result as MCP returns it. */
export interface JobResult {
  content: Array<Record<string, unknown>>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export interface Job {
  id: string;
  owner: string;
  tool: string;
  status: JobStatus;
  statusMessage?: string;
  progress?: number;
  createdAt: string;
  lastUpdatedAt: string;
  ttlMs: number;
  idempotencyKey?: string;
  /** Set once `completed`. Domain failures complete with `isError: true`. */
  result?: JobResult;
  /** Set once `failed` (protocol-level failures only). */
  error?: { code: number; message: string };
  /** Ids known when the job starts, e.g. `media_id` for imports. */
  meta?: Record<string, string>;
  /** The server running it. With `lastUpdatedAt` as its heartbeat, any server can tell it died. */
  node?: string;
  /** When it left the queue and started its work. */
  startedAt?: string;
  /** The tool call it comes from, so a render node can make it again (render pool). */
  call?: JobCall;
  /** Which run of it this is: a job whose server was lost runs again once, as attempt 2. */
  attempt?: number;
}

export const JOB_TTL_MS = KEEP_MS.job;

/**
 * The meta key a job sets (JobContext.note) once an outside provider has taken a call it bills
 * for, with what the provider calls it (`sync:<generation id>`).
 */
export const PAID_CALL = 'paid_call';

/** What calling again does for a job that ended without its result. */
function callAgain(job: Job): string {
  const paid = job.meta?.[PAID_CALL];
  return paid
    ? `The provider had already taken this call (${paid}) and bills it: the same idempotency_key answers this result again, and a new idempotency_key (or none) pays the provider a second time`
    : 'Call the tool again; with the same idempotency_key it starts a fresh job';
}

/** An error a job ends with, saying so when a retry with its key would answer it again. */
function endingError(job: Job, error: CfError): CfError {
  const paid = job.meta?.[PAID_CALL];
  if (!paid) return error;
  return new CfError(error.code, error.message, {
    hint: [error.hint, callAgain(job)].filter(Boolean).join('. '),
    detail: { ...error.detail, [PAID_CALL]: paid },
  });
}

/** A job's record: `owners/{owner}/jobs/{job_id}.json` on the filesystem. */
export const JOBS = defineCollection<Job>({
  name: 'jobs',
  scope: 'owner',
  fs: { dir: 'jobs' },
  // An owner's jobs by status (the jobs still working, the listing by status).
  db: { indexes: [['status']] },
});

/** That a job was asked to stop, beside its record (`{job_id}.cancel`). */
export const JOB_CANCELS = defineCollection<{ at: string }>({
  name: 'job_cancels',
  scope: 'owner',
  fs: { dir: 'jobs', ext: '.cancel' },
});

/** The job an idempotency key started, by a hash of the tool and the key. */
export const JOB_KEYS = defineCollection<{ job_id: string }>({
  name: 'job_keys',
  scope: 'owner',
  fs: { dir: 'jobs-idem' },
  db: { ttlMs: JOB_TTL_MS },
});

/** The largest call kept on a job's record (a render node makes it again from there). */
const CALL_MAX_CHARS = 1_000_000;

function keyId(tool: string, key: string): string {
  return createHash('sha256').update(`${tool}\0${key}`).digest('hex').slice(0, 40);
}

export class FileJobStore {
  readonly #ws: Workspace;
  readonly #listeners = new Set<(job: Job) => void>();

  constructor(ws: Workspace) {
    this.#ws = ws;
  }

  /** The record store jobs are kept in (the render pool's queue is kept there too). */
  get records(): Records {
    return this.#ws.records;
  }

  #jobs(owner: string): Collection<Job> {
    return this.#ws.records.collection(JOBS, { owner });
  }

  #id(id: string): string {
    if (!/^j_[0-9a-z]{26}$/.test(id)) throw new CfError('bad_request', `Not a job id: ${id}`);
    return id;
  }

  /**
   * A cancel asked of a job another server runs. Its own record, written once and never
   * rewritten, so the running server's next write can't erase it the way it can a status in the
   * job's record.
   */
  async requestCancel(owner: string, id: string): Promise<void> {
    await this.#ws.records
      .collection(JOB_CANCELS, { owner })
      .insertOnce(this.#id(id), { at: new Date().toISOString() });
  }

  async cancelRequested(owner: string, id: string): Promise<boolean> {
    return (
      (await this.#ws.records.collection(JOB_CANCELS, { owner }).get(this.#id(id))) !== undefined
    );
  }

  #keys(owner: string): Collection<{ job_id: string }> {
    return this.#ws.records.collection(JOB_KEYS, { owner });
  }

  async create(input: {
    owner: string;
    tool: string;
    ttlMs?: number;
    idempotencyKey?: string;
    meta?: Record<string, string>;
    statusMessage?: string;
  }): Promise<Job> {
    // A call made again for its job (on a render node) writes no new record: it is that job.
    const from = takeJobCall(input.tool);
    if (from && 'replay' in from) {
      const job = await this.get(from.replay, input.owner);
      if (job) return job;
    }
    const now = new Date().toISOString();
    // Kept only while small: a call that carried a file inline (a data: URI) runs where it was made.
    const call =
      from && 'call' in from && JSON.stringify(from.call).length <= CALL_MAX_CHARS
        ? from.call
        : undefined;
    const job: Job = {
      id: randomId('j_'),
      owner: input.owner,
      tool: input.tool,
      status: 'working',
      createdAt: now,
      lastUpdatedAt: now,
      ttlMs: input.ttlMs ?? JOB_TTL_MS,
      ...(input.statusMessage ? { statusMessage: input.statusMessage } : {}),
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      ...(input.meta ? { meta: input.meta } : {}),
      ...(call ? { call } : {}),
    };
    await this.#jobs(job.owner).put(job.id, job);
    if (input.idempotencyKey) {
      await this.#keys(job.owner).put(keyId(job.tool, input.idempotencyKey), { job_id: job.id });
    }
    await floorChanged(this.#ws, job.owner);
    return job;
  }

  /**
   * The job a repeat call with the same idempotency key should return: the earlier one while it
   * runs or once it succeeded. One that failed or was cancelled, or ended in an error before any
   * paid call to an outside provider (meta.paid_call), made nothing to protect, so the caller
   * starts a fresh job (a render that failed for a moment is retried). An error after a paid call
   * answers again, so a retry with the same key never pays the provider twice.
   */
  async findIdempotent(owner: string, tool: string, key: string): Promise<Job | undefined> {
    // Made again for its job: the key already names this very job, which is to run now.
    if (replaying()) return undefined;
    const index = await this.#keys(owner).get(keyId(tool, key));
    if (!index) return undefined;
    const job = await this.get(index.job_id, owner);
    if (!job || job.status === 'failed' || job.status === 'cancelled') return undefined;
    if (job.result?.isError && job.meta?.[PAID_CALL] === undefined) return undefined;
    return job;
  }

  async get(id: string, owner: string): Promise<Job | undefined> {
    const job = await this.#jobs(owner).get(this.#id(id));
    return job?.owner === owner ? job : undefined;
  }

  async update(job: Job, patch: Partial<Omit<Job, 'id' | 'owner'>>): Promise<Job> {
    const next: Job = { ...job, ...patch, lastUpdatedAt: new Date().toISOString() };
    await this.#jobs(job.owner).put(this.#id(job.id), next);
    // A status change moves the account's floor; progress and heartbeats don't.
    if (next.status !== job.status) await floorChanged(this.#ws, job.owner);
    for (const listener of this.#listeners) {
      try {
        listener(next);
      } catch {
        // A listener's failure never fails the write.
      }
    }
    return next;
  }

  /**
   * Tells `listener` about every job this process writes, as written (job.get's wait hears a
   * change at once; jobs other servers write it reads from their files).
   */
  onChange(listener: (job: Job) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async list(
    owner: string,
    filter: { status?: JobStatus; limit?: number; where?: (job: Job) => boolean } = {},
  ): Promise<Job[]> {
    const jobs: Job[] = [];
    for (const { value: job } of await this.#jobs(owner).find()) {
      if (
        job.owner === owner &&
        (!filter.status || job.status === filter.status) &&
        (!filter.where || filter.where(job))
      )
        jobs.push(job);
    }
    jobs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return jobs.slice(0, filter.limit ?? 50);
  }

  /** Every owner's jobs still marked working (startup recovery). */
  async working(): Promise<Job[]> {
    const out: Job[] = [];
    for (const key of await this.#ws.records.owners()) {
      for (const { value: job } of await this.#jobs(key).find({ status: 'working' })) {
        out.push(job);
      }
    }
    return out;
  }

  /** Deletes finished jobs past their TTL, and their outputs. */
  async sweep(): Promise<number> {
    let n = 0;
    const { records, blobs } = this.#ws;
    for (const key of await records.owners()) {
      for (const { id, value: job } of await this.#jobs(key).find()) {
        if (job.status === 'working') continue;
        if (Date.parse(job.lastUpdatedAt) + job.ttlMs < Date.now()) {
          await this.#jobs(key).delete(id);
          await records.collection(JOB_CANCELS, { owner: key }).delete(job.id);
          await blobs.deletePrefix(blobs.keys.output(key, job.id, ''));
          await records.collection(OUTPUTS, { owner: key }).delete(job.id);
          n += 1;
        }
      }
      await this.#keys(key).expire(JOB_TTL_MS);
    }
    return n;
  }
}

export interface JobContext {
  signal: AbortSignal;
  /** Records progress; written to the job file at most once a second. */
  progress(fraction: number, message: string): void;
  /** Says what the job is doing or waiting for, leaving its progress as it is. */
  status(message: string): void;
  /**
   * Says the job is still moving though its progress has not changed (a service it waits on
   * answered), so it is not taken for stalled.
   */
  alive(): void;
  /**
   * While on, the job waits for something outside it (a render slot): its stall clock stops, as
   * it does while the job waits in a queue.
   */
  waiting(on: boolean): void;
  /**
   * Runs `wait` (another job's work this one needs) with this job out of its slot: the slot
   * goes to the next job in line and the stall clock stops; when `wait` ends the job takes the
   * next free slot again, ahead of jobs that have not started, and goes on.
   */
  aside<T>(wait: Promise<T>): Promise<T>;
  /** Keeps facts about its work on the job's record (meta), written before it resolves. */
  note(meta: Record<string, string>): Promise<void>;
}

export type JobWork = (ctx: JobContext) => Promise<JobResult>;

/** A context for job work run inline in a call (a short one answered at once): reports go nowhere. */
export function inlineJobContext(signal: AbortSignal): JobContext {
  const none = () => undefined;
  return {
    signal,
    progress: none,
    status: none,
    alive: none,
    waiting: none,
    aside: (wait) => wait,
    note: async () => undefined,
  };
}

const currentJob = new AsyncLocalStorage<JobContext>();

/**
 * Tells the job this code runs inside, if any, that it is still moving (a heartbeat from deep in
 * its work, e.g. each reply from a service it streams from).
 */
export function jobAlive(): void {
  currentJob.getStore()?.alive();
}

/**
 * Which queue a job waits in, by the resource its work holds. engine: CPU work this server does
 * itself (renders, encodes, imports, analysis, vid.stab), at most `concurrency` at once, plus
 * slots only short jobs take. heavy: a model that holds half the CPUs for minutes (create.cutout,
 * create.stems), in its own slots so engine work never waits behind one. sandbox: work the motion
 * sandbox does (create.motion, create.still), which queues there instead. remote: work that
 * mostly waits on another service (a lip-sync provider, judgment calls), which holds no CPU here.
 * Work that calls a provider with a key is remote: render nodes of the pool hold no keys, and they
 * take only the other lanes.
 */
export type JobLane = 'engine' | 'sandbox' | 'heavy' | 'remote';

/** Sandbox jobs this server follows at once; the sandbox itself runs them one at a time. */
const SANDBOX_LANE = 16;
/** Remote jobs at once: each holds a connection and a little memory, no CPU. */
const REMOTE_LANE = 8;
/** Default stall limit: a job whose progress has not moved for this long is ended. */
export const STALL_MS = 5 * 60_000;
/**
 * The stall limit grows with the work: this many seconds without a change are allowed per second
 * of media the job reads, for steps that report nothing until they finish on long media.
 */
export const STALL_PER_WORK_SECOND = 0.25;
/** How long a cancel waits for the work to stop before it ends the record and frees the slot. */
const CANCEL_GRACE_MS = 5000;
/** What a job queued for the render pool says while no render node has taken it. */
export const WAITING_FOR_NODE =
  'queued: waiting for a render server (one is started when none has room; it takes a few minutes)';
/** Runs of a pool job: one whose server was lost runs once more, then ends interrupted. */
const MAX_ATTEMPTS = 2;
/** Jobs reading at most this many seconds of media count as short. */
export const SHORT_JOB_SECONDS = 60;
/** Progress samples kept for the rate behind an estimate. */
const RATE_WINDOW_MS = 120_000;
/** An estimate needs progress that moved over at least this long, and recently. */
const RATE_MIN_SPAN_MS = 10_000;
const RATE_FRESH_MS = 30_000;

interface Waiter {
  id: string;
  tool: string;
  short: boolean;
  take: (reserved: boolean) => void;
  save: (patch: Partial<Job>) => Promise<unknown>;
}

interface Lane {
  limit: number;
  /** Slots beyond `limit` only short jobs take, so they never wait behind long running ones. */
  reserved: number;
  /** What a queued job waits for, in words. */
  slot: string;
  /** Jobs holding a slot: id → tool and whether it holds a reserved one. */
  running: Map<string, { tool: string; reserved: boolean }>;
  queue: Waiter[];
}

export interface RunnerOptions {
  /** This server's name in job records. Default `local`. */
  node?: string;
  /** How often a running job's record is rewritten to show it is alive. */
  heartbeatMs?: number;
  /** A working job not written for this long has lost its server. */
  staleMs?: number;
  /** Heavy-lane jobs at once. Default 1. */
  heavy?: number;
  /**
   * The least time a running job may go without its progress or status changing (or a heartbeat
   * from its work) before it is ended as stalled; long work gets more (STALL_PER_WORK_SECOND).
   * Default 5 minutes.
   */
  stallMs?: number;
  /** Engine slots only short jobs take. Default 1. */
  shortSlots?: number;
  /** Jobs reading at most this many seconds of media are short. Default 60. */
  shortSeconds?: number;
  /** How long a cancel or a stall waits for the work to stop before freeing its slot anyway. */
  cancelGraceMs?: number;
  /** Wraps every job's work, e.g. to report what it waits for from deep inside. */
  around?: (ctx: JobContext, work: () => Promise<JobResult>) => Promise<JobResult>;
  /** Told each job this server ran once it ends, as last written (metering). */
  onEnd?: (job: Job) => void;
  /** This server's part in a render pool, where there is one. Without: every job runs here. */
  pool?: PoolOptions;
}

/**
 * A server's part in the render pool. `api` takes calls: work a render node can take is queued
 * for the pool, and this server runs a queued job only when it is short and no render node has
 * room for it. `node` is a render node: it claims queued work, up to `slots` jobs at once.
 */
export interface PoolOptions {
  role: 'api' | 'node';
  /** The release this server runs: render nodes take work only while API nodes serve it. */
  release: string;
  /** node: the jobs it runs at once, unless its candidate's caps say. */
  slots?: number;
  /**
   * api: the candidate it works under (written at its first start if missing). A render node's
   * candidate is on its record, written by whoever made it (the scaler, or registration).
   */
  candidate?: string;
  /** Measures the host it runs on, for a candidate that keeps headroom for the host's own use. */
  host?: HostSampler;
  /** Makes a claimed job's tool call again on this server, which starts the job's work here. */
  replay: (job: Job) => Promise<JobResult | undefined>;
  /** How often queued work is looked for. Default 1 s. */
  claimMs?: number;
  /** node: how often it tells the pool what it does. Default 15 s. */
  reportMs?: number;
  /** While true this server claims nothing (it is draining: its calls would be refused). */
  paused?: () => boolean;
  /**
   * Told of a claimed job whose call, made again, did not start it (it failed its checks now, or
   * found its result made by another job meanwhile): what the first call made for it is undone.
   */
  unstarted?: (job: Job) => Promise<void>;
}

export interface StartOptions {
  lane?: JobLane;
  /**
   * Jobs of this job's owner that may run at once on this server, across lanes; more wait their
   * turn, before they wait for a lane's slot. Absent: no limit of the owner's own.
   */
  ownerLimit?: number;
  /**
   * Seconds of media (or timeline) the job reads, when known before it starts: short work may
   * take a slot kept for short jobs, and the stall limit grows with it.
   */
  work?: number;
  /** This job's own stall limit, instead of the one derived from the server's and its work. */
  stallMs?: number;
  /** What a new call keeps from this one if it is stopped as stalled, said in its error's hint. */
  kept?: string;
  /**
   * Runs on this server even where there is a render pool: its call took something only this
   * server had (a staged upload it moved into place), so making the call again elsewhere fails.
   */
  here?: boolean;
}

/** An owner's jobs holding a slot of theirs, and the ones waiting for one. */
interface OwnerSlots {
  running: number;
  /** Jobs waiting for one of the owner's slots, first in line first, each able to say where it stands. */
  queue: Array<{ take: () => void; tell: (ahead: number) => void }>;
}

/** Every job waiting from `from` on says its new place: one ahead of it left the line. */
function tellPlaces(slots: OwnerSlots, from: number): void {
  for (let i = from; i < slots.queue.length; i++) slots.queue[i]?.tell(i);
}

/** What this server knows of a job it runs, beyond its record. */
interface Active {
  job: Job;
  controller: AbortController;
  /** Why it was stopped from outside its work. */
  stop?: 'cancelled' | 'stalled';
  kept?: string;
  /** The run of the job this is; a write finding the record on another run stops it. */
  attempt?: number;
  /** Claimed from the render pool's queue: it holds one of this render node's slots. */
  pooled: boolean;
  /** Its record was ended and its slot freed while its work had not stopped yet. */
  detached: boolean;
  done: Promise<void>;
  latest: () => Job;
  writes: () => Promise<unknown>;
  /** Frees its lane slot and owner slot, once. */
  free: Array<() => void>;
  heartbeat?: ReturnType<typeof setInterval>;
  lane: Lane;
  short: boolean;
  stallMs: number;
  /** While its work runs: when its progress last moved, and whether it waits outside itself. */
  running: boolean;
  lastMove: number;
  waiting: boolean;
  fraction: number;
  message: string;
  /** Progress samples in the current step, for the rate behind an estimate. */
  samples: Array<{ t: number; f: number }>;
  step: string;
}

/** A job's estimate, when one can honestly be made. */
export interface JobEstimate {
  /** Running: seconds left at the rate its progress has moved over the last minute or two. */
  secondsLeft?: number;
  /** Queued next in line: seconds until the first slot it can take frees, from their estimates. */
  startsIn?: number;
}

/** A span of time in words: "45 s", "12 min". */
function minutes(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
}

/**
 * Runs jobs in this process, at most `concurrency` at a time; the rest wait as "queued".
 * A domain error ends the job `completed` with `isError: true`; cancelling ends it `cancelled`;
 * a job whose progress stops moving is ended with a `stalled` error and its slot freed.
 * Several servers can share one data root: each running job carries its server's name and a
 * heartbeat, a cancel written by another server stops it at its next write, and any server
 * ends a job whose heartbeat has stopped.
 */
export class JobRunner {
  readonly store: FileJobStore;
  readonly node: string;
  readonly #concurrency: number;
  readonly #heartbeatMs: number;
  readonly #staleMs: number;
  readonly #stallMs: number;
  readonly #shortSeconds: number;
  readonly #graceMs: number;
  readonly #around: RunnerOptions['around'];
  readonly #onEnd: RunnerOptions['onEnd'];
  readonly #owners = new Map<string, OwnerSlots>();
  readonly #active = new Map<string, Active>();
  readonly #lanes: Record<JobLane, Lane>;
  readonly #pool: PoolOptions | undefined;
  /** Jobs this server claimed from the pool's queue whose call it is making again: id → run. */
  readonly #claiming = new Map<string, number>();
  #claimTimer: ReturnType<typeof setInterval> | undefined;
  #reportTimer: ReturnType<typeof setInterval> | undefined;
  #ticking = false;
  #readyAt: string | undefined;
  /** The jobs at once this server last reported. */
  #slots = 1;

  constructor(store: FileJobStore, concurrency = 2, options: RunnerOptions = {}) {
    this.store = store;
    this.#concurrency = Math.max(1, concurrency);
    this.node = options.node ?? 'local';
    this.#heartbeatMs = options.heartbeatMs ?? 30_000;
    this.#staleMs = options.staleMs ?? 120_000;
    this.#stallMs = Math.max(1, options.stallMs ?? STALL_MS);
    this.#shortSeconds = options.shortSeconds ?? SHORT_JOB_SECONDS;
    this.#graceMs = options.cancelGraceMs ?? CANCEL_GRACE_MS;
    this.#around = options.around;
    this.#onEnd = options.onEnd;
    this.#pool = options.pool;
    const lane = (limit: number, slot: string, reserved = 0): Lane => ({
      limit,
      reserved,
      slot,
      running: new Map(),
      queue: [],
    });
    this.#lanes = {
      engine: lane(
        this.#concurrency,
        'a free job slot',
        Math.max(0, Math.floor(options.shortSlots ?? 1)),
      ),
      sandbox: lane(SANDBOX_LANE, 'a free job slot'),
      heavy: lane(Math.max(1, options.heavy ?? 1), 'a free slot for heavy model work'),
      remote: lane(REMOTE_LANE, 'a free slot for work waiting on another service'),
    };
  }

  /**
   * Starts `work` for a job already written with `store.create`. Where there is a render pool, a
   * job a render node can take (its call is on its record) is queued for the pool instead, and
   * runs wherever it is claimed, by its call made again there.
   */
  start(job: Job, work: JobWork, options: StartOptions = {}): void {
    const lane = options.lane ?? 'engine';
    const pool = this.#pool;
    const claimed = this.#claiming.get(job.id);
    if (claimed !== undefined) {
      this.#claiming.delete(job.id);
      this.#begin(job, work, options, { attempt: claimed, pooled: pool?.role === 'node' });
      return;
    }
    if (pool && job.call && !options.here && (POOL_LANES as readonly string[]).includes(lane)) {
      void this.#queue(job, work, options).catch((error: Error) =>
        process.stderr.write(`pool: ${job.id}: ${error.message}\n`),
      );
      return;
    }
    this.#begin(job, work, options);
  }

  #short(options: StartOptions): boolean {
    return options.work !== undefined && options.work <= this.#shortSeconds;
  }

  get #queueRecords(): Collection<QueueEntry> {
    return this.store.records.collection(JOB_QUEUE);
  }

  /**
   * Queues a job for the pool. On an API node it runs here at once when the placement policy
   * puts this node first for it (short work first; long work too while the pool can't start a
   * render node and none has room); anything else waits for the node that may claim it.
   */
  async #queue(job: Job, work: JobWork, options: StartOptions): Promise<void> {
    const pool = this.#pool as PoolOptions;
    const short = this.#short(options);
    const attempt = job.attempt ?? 1;
    await this.#queueRecords.insertOnce(job.id, {
      owner: job.owner,
      tool: job.tool,
      lane: (options.lane ?? 'engine') as QueueEntry['lane'],
      short,
      state: 'queued',
      node: '',
      createdAt: job.createdAt,
      attempt,
      ...(options.ownerLimit !== undefined ? { ownerLimit: options.ownerLimit } : {}),
    });
    if (
      pool.role === 'api' &&
      mayClaim(
        { lane: (options.lane ?? 'engine') as QueueEntry['lane'], short },
        this.node,
        await readPoolView(this.store.records),
        Date.now(),
      ) &&
      (await this.#claim(job.id))
    ) {
      this.#begin(job, work, options, { attempt, pooled: false });
      return;
    }
    const disk = await this.store.get(job.id, job.owner);
    if (disk?.status === 'working' && (await this.#queueRecords.get(job.id))?.state === 'queued')
      await this.store.update(disk, { statusMessage: WAITING_FOR_NODE });
  }

  /** Takes a queued job for this server; of servers trying at once, exactly one gets true. */
  #claim(id: string): Promise<boolean> {
    return this.#queueRecords.compareAndSet(
      id,
      { state: 'queued', node: '' },
      { state: 'claimed', node: this.node, claimedAt: new Date().toISOString() },
    );
  }

  /** Pool jobs this render node runs now, or has claimed and is starting. */
  get poolRunning(): number {
    return this.#pooledRunning();
  }

  /** Pool jobs this render node runs now (they hold its slots). */
  #pooledRunning(): number {
    let n = this.#claiming.size;
    for (const a of this.#active.values()) if (a.pooled && !a.detached) n += 1;
    return n;
  }

  /**
   * Starts this server's part in the pool: looking for queued work it may take and, on a render
   * node, telling the pool what it does. An API node also says which release it serves.
   */
  async startPool(): Promise<void> {
    const pool = this.#pool;
    if (!pool) return;
    if (pool.role === 'api') {
      const records = this.store.records;
      await records
        .collection(POOL_RELEASE)
        .put('current', { release: pool.release, at: new Date().toISOString() });
      const candidate = pool.candidate ?? API_CANDIDATE.name;
      await records.collection(POOL_CANDIDATES).insertOnce(candidate, API_CANDIDATE.seed);
      // An API node's record is its own: no scaler makes or deletes it.
      await records.collection(POOL_NODES).insertOnce(this.node, { state: 'ready', candidate });
    }
    await this.#report();
    this.#reportTimer = setInterval(
      () => void this.#report().catch(() => undefined),
      pool.reportMs ?? 15_000,
    );
    this.#reportTimer.unref();
    this.#claimTimer = setInterval(
      () => void this.#tick().catch((e: Error) => process.stderr.write(`pool: ${e.message}\n`)),
      pool.claimMs ?? 1000,
    );
    this.#claimTimer.unref();
  }

  stopPool(): void {
    clearInterval(this.#claimTimer);
    clearInterval(this.#reportTimer);
  }

  /**
   * This server's heartbeat on its node record, which whoever made the node wrote (none: it is
   * not the pool's): its release, slots, what it runs, when its soonest job ends and, measured,
   * its host. A node no scaler made (registered) is ready from its first heartbeat.
   */
  async #report(): Promise<void> {
    const pool = this.#pool as PoolOptions;
    const nodes = this.store.records.collection(POOL_NODES);
    const me = await nodes.get(this.node);
    if (!me) return;
    const candidate = me.candidate
      ? await this.store.records.collection(POOL_CANDIDATES).get(me.candidate)
      : undefined;
    const host = await pool.host?.().catch(() => undefined);
    const freesIn = this.#freesIn();
    const now = new Date().toISOString();
    this.#readyAt ??= now;
    this.#slots = candidate?.caps?.slots ?? pool.slots ?? 1;
    const state =
      pool.role === 'api' ? (pool.paused?.() ? 'draining' : 'ready') : (me.state ?? 'booting');
    await nodes.update(this.node, {
      set: {
        release: pool.release,
        slots: this.#slots,
        running: pool.role === 'node' ? this.#pooledRunning() : this.#queuedRunning(),
        seen_at: now,
        ready_at: this.#readyAt,
        ...(pool.role === 'api' ? { state } : {}),
        frees_in: freesIn ?? null,
        ...(host ? { host } : {}),
      },
    });
    if (pool.role === 'node' && me.provider === undefined && me.state === 'booting')
      await nodes.compareAndSet(this.node, { state: 'booting' }, { state: 'ready' });
  }

  /** Seconds until the soonest of this server's queue jobs ends, where each has an estimate. */
  #freesIn(): number | undefined {
    let soonest: number | undefined;
    for (const active of this.#active.values()) {
      if (active.attempt === undefined || active.detached || !active.running) continue;
      const left = this.#secondsLeft(active);
      if (left !== undefined) soonest = Math.min(soonest ?? left, left);
    }
    return soonest;
  }

  /** Jobs from the queue this server runs now. */
  #queuedRunning(): number {
    let n = this.#claiming.size;
    for (const a of this.#active.values()) if (a.attempt !== undefined && !a.detached) n += 1;
    return n;
  }

  /**
   * Claims queued work this server may take now, by the placement policy (placement.ts): what
   * its candidate takes, while it qualifies and has free slots, and only work no candidate that
   * goes before it takes and has room for. The owner with the fewest jobs running anywhere goes
   * first, then the oldest job; an owner at their limit across servers waits.
   */
  async #tick(): Promise<void> {
    const pool = this.#pool;
    if (!pool || this.#ticking || pool.paused?.()) return;
    this.#ticking = true;
    try {
      const view = await readPoolView(this.store.records);
      const open = openNodes(view, Date.now());
      const mine = open.find((n) => n.id === this.node);
      if (!mine) return;
      // Claims this server made since its last report are in the queue too; jobs it started and
      // has not yet written there are not, so a render node also counts its own.
      if (pool.role === 'node')
        mine.free = Math.min(mine.free, this.#slots - this.#pooledRunning());
      if (mine.free <= 0) return;
      const running = new Map<string, number>();
      for (const { value } of view.entries)
        if (value.state === 'claimed')
          running.set(value.owner, (running.get(value.owner) ?? 0) + 1);
      const waiting = view.entries
        .filter(({ value }) => value.state === 'queued')
        .sort(
          (a, b) =>
            (running.get(a.value.owner) ?? 0) - (running.get(b.value.owner) ?? 0) ||
            a.value.createdAt.localeCompare(b.value.createdAt),
        );
      for (const { id, value } of waiting) {
        if (mine.free <= 0) break;
        if (!mayClaimAmong(open, value, this.node)) continue;
        const theirs = running.get(value.owner) ?? 0;
        if (value.ownerLimit !== undefined && theirs >= value.ownerLimit) continue;
        if (!(await this.#claim(id))) continue;
        running.set(value.owner, theirs + 1);
        mine.free -= 1;
        // It holds a slot from now: the next look must not claim past this node's slots.
        this.#claiming.set(id, value.attempt);
        void this.#runClaimed(id, value).catch((error: Error) => {
          this.#claiming.delete(id);
          process.stderr.write(`pool: ${id}: ${error.message}\n`);
        });
      }
    } finally {
      this.#ticking = false;
    }
  }

  /** Runs a job claimed from the queue: its call is made again here, which starts its work. */
  async #runClaimed(id: string, entry: QueueEntry): Promise<void> {
    const pool = this.#pool as PoolOptions;
    const job = await this.store.get(id, entry.owner);
    if (!job || job.status !== 'working' || !job.call) {
      // Cancelled while it waited (or gone): nothing to run.
      if (job?.status === 'working')
        await this.#end(job, {
          status: 'completed',
          statusMessage: 'failed',
          result: errorResult(new CfError('engine_error', 'The job lost the call it came from')),
        });
      await this.#queueRecords.delete(id);
      this.#claiming.delete(id);
      return;
    }
    const mine = await this.store.update(job, {
      node: this.node,
      attempt: entry.attempt,
      statusMessage: `starting on ${this.node}`,
    });
    let result: JobResult | undefined;
    try {
      result = await pool.replay(mine);
    } catch (error) {
      result = errorResult(
        error instanceof CfError
          ? error
          : new CfError('engine_error', error instanceof Error ? error.message : String(error)),
      );
    }
    // The call answered without starting the job (it failed its checks now, or found its result
    // made already): the job ends with that answer.
    if (this.#claiming.delete(id) && !this.#active.has(id)) {
      await pool
        .unstarted?.(mine)
        .catch((error: Error) => process.stderr.write(`pool: ${id}: ${error.message}\n`));
      const now = await this.store.get(id, entry.owner);
      if (now?.status !== 'working') {
        await this.#queueRecords.delete(id);
        return;
      }
      await this.#end(
        now,
        result && !result.isError
          ? { status: 'completed', progress: 1, statusMessage: 'done', result }
          : {
              status: 'completed',
              statusMessage: 'failed',
              result:
                result ??
                errorResult(new CfError('engine_error', 'The job could not be started again')),
            },
      );
    }
  }

  #begin(
    job: Job,
    raw: JobWork,
    options: StartOptions,
    run: { attempt?: number; pooled: boolean } = { pooled: false },
  ): void {
    // A job's work is its own, not its call's: jobs it starts (a fill) are not that call's job.
    const work: JobWork = (ctx) => outsideCall(() => raw(ctx));
    const lane = this.#lanes[options.lane ?? 'engine'];
    const workMs = (options.work ?? 0) * 1000;
    const active: Active = {
      ...(run.attempt !== undefined ? { attempt: run.attempt } : {}),
      pooled: run.pooled,
      job,
      controller: new AbortController(),
      detached: false,
      done: Promise.resolve(),
      latest: () => job,
      writes: () => Promise.resolve(),
      free: [],
      lane,
      short: options.work !== undefined && options.work <= this.#shortSeconds,
      stallMs: options.stallMs ?? Math.max(this.#stallMs, workMs * STALL_PER_WORK_SECOND),
      ...(options.kept ? { kept: options.kept } : {}),
      running: false,
      lastMove: Date.now(),
      waiting: false,
      fraction: job.progress ?? 0,
      message: job.statusMessage ?? '',
      samples: [],
      step: '',
    };
    this.#active.set(job.id, active);
    active.done = this.#run(active, work, options.ownerLimit).finally(() => {
      if (this.#active.get(job.id) === active) this.#active.delete(job.id);
    });
  }

  /** Resolves when the job settles (tests, graceful shutdown). */
  async settled(id: string): Promise<void> {
    await this.#active.get(id)?.done;
  }

  /**
   * Stops a job and returns its record. A running job's work is aborted (its subprocesses are
   * killed); if it has not stopped within a few seconds its record is ended anyway and its slot
   * freed, so a cancel always answers in seconds.
   */
  async cancel(id: string, owner: string): Promise<Job | undefined> {
    const job = await this.store.get(id, owner);
    if (!job) return undefined;
    if (job.status !== 'working') return job;
    const active = this.#active.get(id);
    if (active && active.job.owner === owner) {
      await this.#stop(active, 'cancelled');
      return this.store.get(id, owner);
    }
    // Running on another server (or nowhere): it sees this at its next write and stops.
    await this.store.requestCancel(owner, id);
    // Still waiting for a render node: it leaves the queue, so no node is started for it.
    if (this.#pool && (await this.#queueRecords.get(id))?.state === 'queued')
      await this.#queueRecords.delete(id);
    return this.store.update(job, { status: 'cancelled', statusMessage: 'cancelled' });
  }

  /** Aborts a job's work; ends its record and frees its slot itself if the work won't stop. */
  async #stop(active: Active, reason: 'cancelled' | 'stalled'): Promise<void> {
    active.stop ??= reason;
    active.controller.abort();
    const within = <T>(work: Promise<T>, ms: number) =>
      Promise.race([
        work.then(() => true),
        new Promise<false>((resolve) => setTimeout(() => resolve(false), ms).unref()),
      ]);
    if (await within(active.done, this.#graceMs)) return;
    if (active.detached) return;
    // The work ignored the abort (a process that won't die, a call that never returns): end the
    // record now and give its slot to the next job. Whatever the work does later is discarded.
    active.detached = true;
    if (active.heartbeat) clearInterval(active.heartbeat);
    await within(
      active.writes().catch(() => undefined),
      2000,
    );
    await this.#end(active.latest(), this.#stopPatch(active));
    for (const free of active.free) free();
    if (this.#active.get(active.job.id) === active) this.#active.delete(active.job.id);
  }

  /** How a job stopped from outside its work ends. */
  #stopPatch(active: Active): Partial<Job> {
    if (active.stop !== 'stalled') return { status: 'cancelled', statusMessage: 'cancelled' };
    const quiet = Date.now() - active.lastMove;
    const pct = Math.round(active.fraction * 1000) / 10;
    const at = `${pct}%${active.message ? `, ${active.message}` : ''}`;
    return {
      status: 'completed',
      statusMessage: `stalled: no progress for ${minutes(quiet)} (stuck at ${at}); stopped and its slot freed`,
      result: errorResult(
        new CfError(
          'stalled',
          `${active.job.tool} stopped making progress: nothing moved for ${minutes(quiet)} (stuck at ${at})`,
          {
            hint: `It was stopped and its slot freed. ${callAgain(active.latest())}${active.kept ? `. ${active.kept}` : ''}`,
            detail: {
              progress: active.fraction,
              ...(active.message ? { status_message: active.message } : {}),
              quiet_seconds: Math.round(quiet / 1000),
              limit_seconds: Math.round(active.stallMs / 1000),
              retry: true,
            },
          },
        ),
      ),
    };
  }

  /** The working jobs this server claimed from the pool's queue. */
  async #claimedHere(): Promise<Job[]> {
    const entries = await this.#queueRecords.find({ state: 'claimed', node: this.node });
    const jobs = await Promise.all(entries.map((e) => this.store.get(e.id, e.value.owner)));
    return jobs.filter((j): j is Job => j?.status === 'working');
  }

  /**
   * Ends `interrupted` the working jobs no server is running: this server's own from before a
   * restart (`startup`), and any whose heartbeat stopped. Safe to run on every server at once.
   */
  async recover(options: { startup?: boolean } = { startup: true }): Promise<number> {
    const now = Date.now();
    const cutoff = now - this.#staleMs;
    // A render node looks only at what it claimed: its records user can't list every owner's.
    const working =
      this.#pool?.role === 'node' ? await this.#claimedHere() : await this.store.working();
    // A job that waits on a person (meta.waits_until: score.record's take) runs on no server
    // until they act: it is left alone until then, and ends expired after.
    const waiting = (j: Job) => j.meta?.waits_until !== undefined;
    for (const job of working.filter(
      (j) => waiting(j) && Date.parse(j.meta?.waits_until ?? '') <= now,
    )) {
      await this.store.update(job, {
        status: 'completed',
        statusMessage: 'expired',
        result: errorResult(
          new CfError('expired', `Nothing came before it ended at ${job.meta?.waits_until}`, {
            hint: 'Call the tool again for a new one',
            detail: { expired_at: job.meta?.waits_until },
          }),
        ),
      });
    }
    const stale = working.filter(
      (j) =>
        !waiting(j) &&
        !this.#active.has(j.id) &&
        ((options.startup && (j.node ?? this.node) === this.node) ||
          Date.parse(j.lastUpdatedAt) < cutoff),
    );
    const queue = this.#pool ? this.#queueRecords : undefined;
    let ended = 0;
    for (const job of stale) {
      const entry = await queue?.get(job.id);
      // Waiting in the pool's queue for a render node: no server has it yet, so none lost it.
      if (entry?.state === 'queued') continue;
      // Lost with its server: it runs once more, from the start, wherever it is claimed next.
      if (
        queue &&
        entry?.state === 'claimed' &&
        job.call &&
        entry.attempt < MAX_ATTEMPTS &&
        (await queue.compareAndSet(
          job.id,
          { state: 'claimed', node: entry.node, attempt: entry.attempt },
          { state: 'queued', node: '', attempt: entry.attempt + 1 },
        ))
      ) {
        await this.store.update(job, {
          attempt: entry.attempt + 1,
          statusMessage: `${WAITING_FOR_NODE}; queued again from the start, as the server running it (${entry.node}) stopped`,
        });
        continue;
      }
      ended += 1;
      await queue?.delete(job.id);
      await this.store.update(job, {
        status: 'completed',
        statusMessage: 'interrupted',
        result: errorResult(
          new CfError('interrupted', 'The server restarted while this job was running', {
            hint: callAgain(job),
            detail: job.meta?.[PAID_CALL] ? { [PAID_CALL]: job.meta[PAID_CALL] } : { resume: true },
          }),
        ),
      });
    }
    // Entries of jobs that ended without taking theirs along (a server stopped between the two
    // writes) would count as work forever.
    if (queue) {
      const live = new Set(working.map((j) => j.id));
      for (const { id, value } of await queue.find())
        if (!live.has(id) && Date.parse(value.claimedAt ?? value.createdAt) < cutoff)
          await queue.delete(id);
    }
    return ended;
  }

  /**
   * Where a job stands in its lane's queue, for job.get: undefined once it runs (or for a job
   * this server isn't running).
   */
  queuePosition(id: string): { ahead: number; limit: number; running: string[] } | undefined {
    for (const lane of Object.values(this.#lanes)) {
      const at = lane.queue.findIndex((q) => q.id === id);
      if (at >= 0)
        return {
          ahead: at,
          limit: lane.limit,
          running: [...lane.running.values()].map((r) => r.tool),
        };
    }
    return undefined;
  }

  /**
   * An estimate for a job this server runs, only where one can honestly be made: a running job
   * whose progress has moved steadily of late (at that rate), and a queued job next in line
   * whose every slot holder has such an estimate.
   */
  estimate(id: string): JobEstimate | undefined {
    const active = this.#active.get(id);
    if (!active || active.detached) return undefined;
    if (active.running) {
      const left = this.#secondsLeft(active);
      return left === undefined ? undefined : { secondsLeft: left };
    }
    const lane = active.lane;
    const at = lane.queue.findIndex((q) => q.id === id);
    if (at < 0) return undefined;
    // Next in line for a slot it can take: the head of the queue, or the first short job for a
    // slot kept for short jobs.
    const shortAhead = lane.queue.slice(0, at).some((q) => q.short);
    const general = at === 0;
    const reserved = active.short && lane.reserved > 0 && !shortAhead;
    if (!general && !reserved) return undefined;
    const holders = [...lane.running].filter(
      ([, r]) => (general && !r.reserved) || (reserved && r.reserved),
    );
    if (!holders.length) return undefined;
    let soonest = Number.POSITIVE_INFINITY;
    for (const [holder] of holders) {
      const h = this.#active.get(holder);
      const left = h ? this.#secondsLeft(h) : undefined;
      if (left === undefined) return undefined;
      soonest = Math.min(soonest, left);
    }
    return { startsIn: soonest };
  }

  #secondsLeft(active: Active): number | undefined {
    const now = Date.now();
    const s = active.samples;
    const first = s[0];
    const last = s.at(-1);
    if (!first || !last || active.waiting || s.length < 3) return undefined;
    if (last.t - first.t < RATE_MIN_SPAN_MS || now - last.t > RATE_FRESH_MS) return undefined;
    const rate = (last.f - first.f) / (last.t - first.t);
    if (!(rate > 0)) return undefined;
    return Math.max(0, Math.round(((1 - last.f) / rate - (now - last.t)) / 1000));
  }

  /** Tells every job waiting in a lane where it now stands. */
  #announce(lane: Lane): void {
    const counts = new Map<string, number>();
    for (const { tool } of lane.running.values()) counts.set(tool, (counts.get(tool) ?? 0) + 1);
    const now = [...counts].map(([tool, n]) => (n > 1 ? `${n} ${tool}` : tool)).join(', ');
    lane.queue.forEach((q, i) => {
      const kept =
        q.short && lane.reserved ? `, plus ${lane.reserved} kept for short jobs like this one` : '';
      void q
        .save({
          statusMessage: `queued: ${i === 0 ? 'next in line' : `${i} ahead`}, waiting for ${lane.slot} (${lane.limit} run at once on this server${kept}${now ? `; running now: ${now}` : ''})`,
        })
        .catch(() => undefined);
    });
  }

  /**
   * Hands free slots to waiting jobs: a general slot to the head of the queue, a slot kept for
   * short jobs to the first short job. FIFO otherwise, so long jobs are never passed over for
   * a general slot.
   */
  #grant(lane: Lane): boolean {
    let moved = false;
    const count = (reserved: boolean) =>
      [...lane.running.values()].filter((r) => r.reserved === reserved).length;
    while (lane.queue.length && count(false) < lane.limit) {
      const next = lane.queue.shift() as Waiter;
      lane.running.set(next.id, { tool: next.tool, reserved: false });
      next.take(false);
      moved = true;
    }
    while (count(true) < lane.reserved) {
      const at = lane.queue.findIndex((q) => q.short);
      if (at < 0) break;
      const [next] = lane.queue.splice(at, 1) as [Waiter];
      lane.running.set(next.id, { tool: next.tool, reserved: true });
      next.take(true);
      moved = true;
    }
    return moved;
  }

  async #run(active: Active, work: JobWork, ownerLimit: number | undefined): Promise<void> {
    const { job, controller } = active;
    let current: Job = job;
    let pending: Promise<unknown> = Promise.resolve();
    active.latest = () => current;
    active.writes = () => pending;
    // Every write while working goes through here, one at a time: a record another server has
    // ended (cancelled, or interrupted for a stopped heartbeat) stops the job instead.
    const save = (patch: Partial<Job>) => {
      // One failed write must not end the chain: every later heartbeat (and so a remote cancel)
      // would be skipped.
      pending = pending
        .catch(() => undefined)
        .then(async () => {
          if (controller.signal.aborted) return;
          const disk = await this.store.get(current.id, current.owner);
          // The marker too: this server's own write may have landed over a remote cancel's. A
          // record on another run of the job (queued again after this server was taken for
          // lost) belongs to that run: this one stops.
          if (
            (disk && disk.status !== 'working') ||
            (disk && active.attempt !== undefined && (disk.attempt ?? 1) !== active.attempt) ||
            (await this.store.cancelRequested(current.owner, current.id))
          ) {
            controller.abort();
            return;
          }
          if (controller.signal.aborted) return;
          current = await this.store.update(current, {
            ...patch,
            node: this.node,
            ...(active.attempt !== undefined ? { attempt: active.attempt } : {}),
          });
        });
      return pending;
    };
    void save({}).catch(() => undefined);
    active.heartbeat = setInterval(() => void save({}).catch(() => undefined), this.#heartbeatMs);
    active.heartbeat.unref();
    const slots = ownerLimit === undefined ? undefined : this.#ownerSlots(job.owner);
    try {
      if (slots && ownerLimit !== undefined) {
        if (!(await this.#takeOwnerSlot(slots, ownerLimit, controller, save))) {
          await pending.catch(() => undefined);
          await this.#end(current, { status: 'cancelled', statusMessage: 'cancelled' });
          return;
        }
        let freed = false;
        active.free.push(() => {
          if (freed) return;
          freed = true;
          this.#releaseOwnerSlot(job.owner, slots);
        });
      }
      await this.#work(active, work, save);
    } finally {
      if (active.heartbeat) clearInterval(active.heartbeat);
      for (const free of active.free) free();
    }
  }

  #ownerSlots(owner: string): OwnerSlots {
    let slots = this.#owners.get(owner);
    if (!slots) {
      slots = { running: 0, queue: [] };
      this.#owners.set(owner, slots);
    }
    return slots;
  }

  /** Waits for one of the owner's own slots; false if the job was cancelled while it waited. */
  async #takeOwnerSlot(
    slots: OwnerSlots,
    limit: number,
    controller: AbortController,
    save: (patch: Partial<Job>) => Promise<unknown>,
  ): Promise<boolean> {
    if (slots.running < Math.max(1, limit) && slots.queue.length === 0) {
      slots.running += 1;
      return true;
    }
    return new Promise<boolean>((resolve) => {
      const entry = {
        take: () => {
          slots.running += 1;
          resolve(true);
        },
        tell: (ahead: number) =>
          void save({
            statusMessage: `queued: waiting for one of your own jobs to finish (${limit} at once per account${ahead ? `; ${ahead} of yours ahead` : ''})`,
          }).catch(() => undefined),
      };
      slots.queue.push(entry);
      entry.tell(slots.queue.length - 1);
      controller.signal.addEventListener(
        'abort',
        () => {
          const at = slots.queue.indexOf(entry);
          if (at >= 0) {
            slots.queue.splice(at, 1);
            resolve(false);
            tellPlaces(slots, at);
          }
        },
        { once: true },
      );
    });
  }

  #releaseOwnerSlot(owner: string, slots: OwnerSlots): void {
    slots.running -= 1;
    const next = slots.queue.shift();
    if (next) {
      next.take();
      tellPlaces(slots, 0);
    } else if (slots.running <= 0) this.#owners.delete(owner);
  }

  async #work(
    active: Active,
    work: JobWork,
    save: (patch: Partial<Job>) => Promise<unknown>,
  ): Promise<void> {
    const { job, controller, lane } = active;
    // Wait for a slot; a job cancelled while queued leaves without ever taking one.
    const granted = await new Promise<boolean>((resolve) => {
      const entry: Waiter = {
        id: job.id,
        tool: job.tool,
        short: active.short,
        take: () => resolve(true),
        save,
      };
      lane.queue.push(entry);
      this.#grant(lane);
      if (!lane.running.has(job.id)) this.#announce(lane);
      controller.signal.addEventListener(
        'abort',
        () => {
          const at = lane.queue.indexOf(entry);
          if (at >= 0) {
            lane.queue.splice(at, 1);
            this.#announce(lane);
            resolve(false);
          }
        },
        { once: true },
      );
    });
    if (!granted) {
      await active.writes().catch(() => undefined);
      await this.#end(active.latest(), { status: 'cancelled', statusMessage: 'cancelled' });
      return;
    }
    let laneFreed = false;
    active.free.push(() => {
      if (laneFreed) return;
      laneFreed = true;
      lane.running.delete(job.id);
      if (this.#grant(lane)) this.#announce(lane);
    });
    /** Out of its slot while it waits on other work, then back in line at the front. */
    const aside = async <T>(wait: Promise<T>): Promise<T> => {
      lane.running.delete(job.id);
      if (this.#grant(lane)) this.#announce(lane);
      active.waiting = true;
      try {
        return await wait;
      } finally {
        await new Promise<void>((resolve) => {
          const entry: Waiter = {
            id: job.id,
            tool: job.tool,
            short: active.short,
            take: () => resolve(),
            save,
          };
          if (controller.signal.aborted) return resolve();
          lane.queue.unshift(entry);
          this.#grant(lane);
          controller.signal.addEventListener(
            'abort',
            () => {
              const at = lane.queue.indexOf(entry);
              if (at >= 0) lane.queue.splice(at, 1);
              resolve();
            },
            { once: true },
          );
        });
        active.waiting = false;
        active.lastMove = Date.now();
      }
    };
    void save({ startedAt: new Date().toISOString() }).catch(() => undefined);
    active.running = true;
    active.lastMove = Date.now();
    let lastWrite = 0;
    // An update inside the second is held, not dropped: the latest one is written when the
    // second is up, so a quick "running" after "fetching inputs" still shows.
    let held: { fraction: number; message: string } | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const write = (f: number, message: string) => {
      lastWrite = Date.now();
      void save({ progress: f, statusMessage: message });
    };
    const progress = (f: number, message: string) => {
      const fraction = Math.max(0, Math.min(1, f));
      const now = Date.now();
      if (fraction !== active.fraction || message !== active.message) active.lastMove = now;
      // The rate behind an estimate is measured within one step (numbers aside).
      const step = message.replace(/[\d.]+/g, '#');
      if (step !== active.step || fraction < active.fraction) {
        active.step = step;
        active.samples = [];
      }
      if (fraction !== active.samples.at(-1)?.f) active.samples.push({ t: now, f: fraction });
      while (active.samples.length > 2 && now - (active.samples[0]?.t ?? now) > RATE_WINDOW_MS)
        active.samples.shift();
      active.fraction = fraction;
      active.message = message;
      const wait = lastWrite + 1000 - now;
      if (wait <= 0 || fraction >= 1) {
        held = undefined;
        write(fraction, message);
        return;
      }
      held = { fraction, message };
      timer ??= setTimeout(() => {
        timer = undefined;
        if (held) write(held.fraction, held.message);
        held = undefined;
      }, wait);
    };
    const settle = () => {
      clearTimeout(timer);
      held = undefined;
    };
    // The stall watch: a job whose progress, status and heartbeats have all stopped for its
    // limit is ended and its slot freed. Time spent waiting for a render slot doesn't count.
    const watch = setInterval(
      () => {
        if (active.waiting || active.stop) return;
        if (Date.now() - active.lastMove >= active.stallMs) void this.#stop(active, 'stalled');
      },
      Math.max(20, Math.min(5000, active.stallMs / 4)),
    );
    watch.unref();
    try {
      if (controller.signal.aborted) throw new CfError('cancelled', 'Cancelled');
      const ctx: JobContext = {
        signal: controller.signal,
        progress,
        status: (message) => progress(held?.fraction ?? active.fraction, message),
        alive: () => {
          active.lastMove = Date.now();
        },
        waiting: (on) => {
          active.waiting = on;
          active.lastMove = Date.now();
        },
        aside,
        note: async (meta) => {
          await save({ meta: { ...active.latest().meta, ...meta } });
        },
      };
      const result = await currentJob.run(ctx, () =>
        this.#around ? this.#around(ctx, () => work(ctx)) : work(ctx),
      );
      settle();
      await active.writes();
      // Ended and freed already, for work that took too long to stop: its result is discarded.
      if (active.detached) return;
      await this.#end(active.latest(), {
        status: 'completed',
        progress: 1,
        statusMessage: result.isError ? 'failed' : 'done',
        result,
      });
    } catch (error) {
      settle();
      await active.writes().catch(() => undefined);
      if (active.detached) return;
      if (controller.signal.aborted) {
        await this.#end(active.latest(), this.#stopPatch(active));
      } else {
        const cf =
          error instanceof CfError
            ? error
            : new CfError('engine_error', error instanceof Error ? error.message : String(error));
        await this.#end(active.latest(), {
          status: 'completed',
          statusMessage: 'failed',
          result: errorResult(endingError(active.latest(), cf)),
        });
      }
    } finally {
      clearInterval(watch);
      active.running = false;
    }
  }

  /** The final write. A job another server already ended (cancelled, interrupted) stays so. */
  async #end(job: Job, patch: Partial<Job>): Promise<void> {
    const disk = await this.store.get(job.id, job.owner);
    if (disk && disk.status !== 'working') return;
    // Queued again and run elsewhere since: that run ends it.
    if (disk && (disk.attempt ?? 1) !== (job.attempt ?? 1)) return;
    const ended = await this.store.update(job, { ...patch, node: this.node });
    if (this.#pool) await this.#queueRecords.delete(job.id).catch(() => undefined);
    try {
      this.#onEnd?.(ended);
    } catch {
      // A listener's failure never changes how the job ended.
    }
  }
}

/** A domain error as an MCP tool result. */
export function errorResult(error: CfError): JobResult {
  const body: ToolError = error.toJSON();
  return {
    content: [
      {
        type: 'text',
        text: `${body.code}: ${body.message}${body.hint ? `\nHint: ${body.hint}` : ''}`,
      },
    ],
    structuredContent: body as unknown as Record<string, unknown>,
    isError: true,
  };
}
