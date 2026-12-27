import { defineCollection, type Records } from '@cuttingfloor/core';

/**
 * The render pool's records (contract: plans/render-pool/CONTRACT.md). Servers that take calls
 * (API nodes) leave long work in the queue; render nodes, servers that exist only while there is
 * such work, claim it and run it by making its tool call again. One record store holds it all.
 */

/** The lanes whose work a render node can take: CPU work and the motion sandbox's. */
export const POOL_LANES = ['engine', 'heavy', 'sandbox'] as const;

/** A job waiting for a server of the pool, or run by one; removed when the job ends. */
export interface QueueEntry {
  owner: string;
  tool: string;
  lane: (typeof POOL_LANES)[number];
  /** Reads at most the short-job seconds: an API node may run it when no render node has room. */
  short: boolean;
  state: 'queued' | 'claimed';
  /** The server that claimed it ('' while queued). */
  node: string;
  createdAt: string;
  claimedAt?: string;
  /** 1 the first time; a job whose server was lost is queued again once, as attempt 2. */
  attempt: number;
  /** The owner's jobs at once across every server (their plan's fairness cap), when they have one. */
  ownerLimit?: number;
}

export const JOB_QUEUE = defineCollection<QueueEntry>({
  name: 'job_queue',
  scope: 'global',
  fs: { dir: 'job-queue' },
});

/** A render node: the scaler writes what it made, the node what it does (its heartbeat). */
export interface PoolNode {
  provider?: string;
  provider_id?: string;
  type?: string;
  ip?: string;
  created_at?: string;
  deleted_at?: string;
  state?: 'booting' | 'ready' | 'draining' | 'gone';
  env_token_hash?: string;
  release?: string;
  slots?: number;
  running?: number;
  seen_at?: string;
  ready_at?: string;
  /** The `pool_candidates` record whose rules it works under; without one it takes no work. */
  candidate?: string;
  /** The host it runs on, measured at its last report; `other*` is the host's use apart from it. */
  host?: HostUse;
  /** Seconds until the soonest of its running jobs ends, from that job's estimate; null: no estimate. */
  frees_in?: number | null;
}

export interface HostUse {
  cpus: number;
  memoryGb: number;
  otherCpus: number;
  otherMemoryGb: number;
  at: string;
}

/**
 * A place pool work may run: an API node, a box already paid for (borrowed), or the class of
 * servers the scaler rents. Written at registration, editable without a deploy; nothing in code
 * names a box. Each queued job goes to the first candidate by `priority` that takes it and
 * qualifies now (placement.ts).
 */
export interface Candidate {
  /** rented: the scaler makes and deletes its servers; api and borrowed are never deleted. */
  kind: 'api' | 'borrowed' | 'rented';
  /** Lower goes first. */
  priority: number;
  enabled: boolean;
  takes: { lanes: (typeof POOL_LANES)[number][]; sizes: ('short' | 'long')[] };
  /**
   * What the worker runs under: its jobs at once on each node, and its container's limits
   * (absent: the whole host). Rented: none, each server's slots follow its type.
   */
  caps?: { cpus?: number; memoryGb?: number; slots: number };
  /**
   * What the host's own use must leave free with the worker at its caps: it takes new work only
   * while other use + caps + headroom fit the host. Absent: the box is the pool's alone.
   */
  headroom?: { cpus: number; memoryGb: number };
  /** Where it is (e.g. eu-central), as the probe found it. */
  zone?: string;
  /** A borrowed box's owner, and their yes. */
  owner?: string;
  consent?: { by: string; at: string; note?: string };
  /**
   * A borrowed box's node holds the worker keys (its MongoDB user and bucket key, which reach
   * every account's media, jobs and files) for as long as it is registered: who decided this box
   * may, and when. Only a person sets it.
   */
  trusted_with_prod_keys?: { by: string; at: string };
  /** What the probe measured when it was registered. */
  probe?: { at: string; facts: Record<string, unknown> };
}

export const POOL_CANDIDATES = defineCollection<Candidate>({
  name: 'pool_candidates',
  scope: 'global',
  fs: { dir: 'pool-candidates' },
});

/**
 * The candidate API nodes work under. An API node writes it at its first start, if it is not
 * there, and never again, so an edit to it stays: short work of every lane, first, at most two
 * at once on each API node (the 7-day model: two cut rented hours by an eighth over one). Two
 * suits an 8-vCPU API node; on a smaller one it is an edit of this record's caps.slots, not code.
 */
export const API_CANDIDATE: { name: string; seed: Candidate } = {
  name: 'api',
  seed: {
    kind: 'api',
    priority: 0,
    enabled: true,
    takes: { lanes: [...POOL_LANES], sizes: ['short'] },
    caps: { slots: 2 },
  },
};

export const POOL_NODES = defineCollection<PoolNode>({
  name: 'pool_nodes',
  scope: 'global',
  fs: { dir: 'pool-nodes' },
});

/** The release API nodes serve now (id `current`): render nodes of another release take no work. */
export const POOL_RELEASE = defineCollection<{ release: string; at: string }>({
  name: 'pool_release',
  scope: 'global',
  fs: { dir: 'pool-release' },
});

/**
 * The scaler's last failed try at starting a render node (id `current`): the provider refused,
 * failed or had none. Until `until`, when the scaler tries again, API nodes take long work too,
 * so nothing waits on a pool that can't grow. The day's node-hours are no failure: long work
 * waits for them.
 */
export interface PoolStartFailure {
  at: string;
  /** The provider's error code. */
  code: string;
  until: string;
}

export const POOL_START_FAILURE = defineCollection<PoolStartFailure>({
  name: 'pool_start_failure',
  scope: 'global',
  fs: { dir: 'pool-start-failure' },
});

/**
 * The collections a render node's MongoDB user may use, and how (the worker role, made from this
 * by scripts/worker-role.ts): the jobs it runs and the media, timelines, scores, files and meter
 * their work reads and writes. Nothing of accounts, credits, keys, mail or the call's admission.
 */
export const WORKER_COLLECTIONS: Readonly<
  Record<string, readonly ('find' | 'insert' | 'update' | 'remove')[]>
> = {
  jobs: ['find', 'insert', 'update', 'remove'],
  job_queue: ['find', 'insert', 'update', 'remove'],
  job_cancels: ['find', 'insert', 'update', 'remove'],
  job_keys: ['find', 'insert', 'update', 'remove'],
  pool_nodes: ['find', 'insert', 'update'],
  pool_release: ['find'],
  pool_candidates: ['find'],
  pool_start_failure: ['find'],
  media: ['find', 'insert', 'update', 'remove'],
  media_index: ['find', 'insert', 'update', 'remove'],
  gone: ['find', 'insert', 'update', 'remove'],
  timelines: ['find', 'insert', 'update', 'remove'],
  scores: ['find', 'insert', 'update', 'remove'],
  score_tracks: ['find', 'insert', 'update', 'remove'],
  score_heads: ['find', 'insert', 'update', 'remove'],
  outputs: ['find', 'insert', 'update', 'remove'],
  floor: ['find', 'insert', 'update', 'remove'],
  blobs: ['find', 'insert', 'update', 'remove'],
  meter: ['find', 'insert', 'update'],
  calls: ['find', 'insert'],
  progress_meters: ['find', 'insert', 'update', 'remove'],
};

/** A render node not heard from for this long has no room, whatever it last said. */
export const NODE_SEEN_MS = 45_000;

/**
 * The environment a render node gets (and nothing else from the API node's), by the name it is
 * served under and the API node's variable it comes from: its records and files, under the
 * worker's own MongoDB user and bucket key (WORKER_COLLECTIONS, the bucket's policy), never the
 * API node's. No link-signing key (API nodes sign its links), no account, payment, mail or
 * provider secrets: a node runs users' HTML.
 */
export const WORKER_ENV = {
  CUTTINGFLOOR_RECORDS: 'CUTTINGFLOOR_RECORDS',
  CUTTINGFLOOR_MONGODB_HOST: 'CUTTINGFLOOR_MONGODB_HOST',
  CUTTINGFLOOR_MONGODB_USER: 'CUTTINGFLOOR_WORKER_MONGODB_USER',
  CUTTINGFLOOR_MONGODB_PASSWORD: 'CUTTINGFLOOR_WORKER_MONGODB_PASSWORD',
  CUTTINGFLOOR_MONGODB_DB: 'CUTTINGFLOOR_MONGODB_DB',
  CUTTINGFLOOR_BLOBS: 'CUTTINGFLOOR_BLOBS',
  CUTTINGFLOOR_S3_ENDPOINT: 'CUTTINGFLOOR_S3_ENDPOINT',
  CUTTINGFLOOR_S3_REGION: 'CUTTINGFLOOR_S3_REGION',
  CUTTINGFLOOR_S3_BUCKET: 'CUTTINGFLOOR_S3_BUCKET',
  CUTTINGFLOOR_S3_ACCESS_KEY_ID: 'CUTTINGFLOOR_WORKER_S3_ACCESS_KEY_ID',
  CUTTINGFLOOR_S3_SECRET_ACCESS_KEY: 'CUTTINGFLOOR_WORKER_S3_SECRET_ACCESS_KEY',
  CUTTINGFLOOR_S3_CHECKSUM: 'CUTTINGFLOOR_S3_CHECKSUM',
  CUTTINGFLOOR_PUBLIC_URL: 'CUTTINGFLOOR_PUBLIC_URL',
  CUTTINGFLOOR_ACCOUNT_URL: 'CUTTINGFLOOR_ACCOUNT_URL',
  CUTTINGFLOOR_DEMO_OWNER: 'CUTTINGFLOOR_DEMO_OWNER',
} as const;

/** The worker's own credentials: without every one, no node is given an environment. */
export const WORKER_KEYS = [
  'CUTTINGFLOOR_WORKER_MONGODB_USER',
  'CUTTINGFLOOR_WORKER_MONGODB_PASSWORD',
  'CUTTINGFLOOR_WORKER_S3_ACCESS_KEY_ID',
  'CUTTINGFLOOR_WORKER_S3_SECRET_ACCESS_KEY',
] as const;

/** The work the pool has: what waits, what waits that only a render node may take, what runs. */
export async function poolDemand(records: Records): Promise<{
  queued: number;
  queuedLong: number;
  claimed: number;
  byNode: Record<string, number>;
}> {
  const entries = (await records.collection(JOB_QUEUE).find()).map((e) => e.value);
  const byNode: Record<string, number> = {};
  for (const e of entries) if (e.state === 'claimed') byNode[e.node] = (byNode[e.node] ?? 0) + 1;
  return {
    queued: entries.filter((e) => e.state === 'queued').length,
    queuedLong: entries.filter((e) => e.state === 'queued' && !e.short).length,
    claimed: entries.filter((e) => e.state === 'claimed').length,
    byNode,
  };
}
