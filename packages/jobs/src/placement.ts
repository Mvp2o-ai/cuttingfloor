import type { Records } from '@cuttingfloor/core';
import {
  type Candidate,
  JOB_QUEUE,
  NODE_SEEN_MS,
  POOL_CANDIDATES,
  POOL_NODES,
  POOL_RELEASE,
  POOL_START_FAILURE,
  type PoolNode,
  type PoolStartFailure,
  type QueueEntry,
} from './pool.ts';

// Where pool work goes (contract v3, plans/render-pool/CAPACITY.md). A queued job goes to the
// first candidate by priority that takes it and qualifies now; renting a server is the last
// rung. One pure policy, read by the runner (whether this server may claim a job), the scaler
// (how many servers to rent) and /healthz/pool. The claim itself stays the queue's
// compare-and-set: the policy only says who may try.

/** What the policy reads: the records, as one look at them. */
export interface PoolView {
  /** The release API nodes serve (`pool_release`), when one is written. */
  release: string | undefined;
  candidates: ReadonlyMap<string, Candidate>;
  nodes: readonly { id: string; value: PoolNode }[];
  entries: readonly { id: string; value: QueueEntry }[];
  /** The scaler's last failed start, while it waits to retry (`pool_start_failure`). */
  startFailure?: PoolStartFailure;
}

/** Reads the records the policy needs. */
export async function readPoolView(records: Records): Promise<PoolView> {
  const [release, candidates, nodes, entries, startFailure] = await Promise.all([
    records.collection(POOL_RELEASE).get('current'),
    records.collection(POOL_CANDIDATES).find(),
    records.collection(POOL_NODES).find(),
    records.collection(JOB_QUEUE).find(),
    records.collection(POOL_START_FAILURE).get('current'),
  ]);
  return {
    release: release?.release,
    candidates: new Map(candidates.map((c) => [c.id, c.value])),
    nodes,
    entries,
    ...(startFailure ? { startFailure } : {}),
  };
}

/** Whether a candidate takes a job of this lane and size. */
export function takes(candidate: Candidate, entry: Pick<QueueEntry, 'lane' | 'short'>): boolean {
  return (
    candidate.takes.lanes.includes(entry.lane) &&
    candidate.takes.sizes.includes(entry.short ? 'short' : 'long')
  );
}

/**
 * Whether a node takes new work now, by its candidate's rules and its last report: enabled,
 * ready, on the release API nodes serve, heard from in the last 45 s and, where its candidate
 * keeps headroom for the host's own use, that use plus the worker's caps leaves it.
 */
export function qualifies(
  candidate: Candidate | undefined,
  node: PoolNode,
  release: string | undefined,
  now: number,
): boolean {
  if (!candidate?.enabled || node.state !== 'ready') return false;
  if (release !== undefined && node.release !== release) return false;
  if (!(Date.parse(node.seen_at ?? '') > now - NODE_SEEN_MS)) return false;
  return fits(candidate, node);
}

/** The headroom rule alone: other use + caps + headroom within the host, for CPU and memory. */
export function fits(candidate: Candidate, node: PoolNode): boolean {
  const room = candidate.headroom;
  if (!room) return true;
  const host = node.host;
  const caps = candidate.caps;
  // Unmeasured is unchecked: a box that keeps room for its owner takes nothing on faith.
  if (!host || caps?.cpus === undefined || caps.memoryGb === undefined) return false;
  return (
    host.otherCpus + caps.cpus + room.cpus <= host.cpus &&
    host.otherMemoryGb + caps.memoryGb + room.memoryGb <= host.memoryGb
  );
}

/** The jobs claimed on each node now, from the queue (live, unlike a node's own report). */
function claimedByNode(view: PoolView): Map<string, number> {
  const byNode = new Map<string, number>();
  for (const { value } of view.entries)
    if (value.state === 'claimed') byNode.set(value.node, (byNode.get(value.node) ?? 0) + 1);
  return byNode;
}

/** A node that takes new work now, with its candidate and its free slots. */
export interface OpenNode {
  id: string;
  node: PoolNode;
  candidate: Candidate;
  free: number;
  /**
   * An API node while the pool can't start a render node (its last start failed and it waits to
   * retry): it takes long work of its lanes too, as the last rung, so nothing waits on a pool
   * that can't grow.
   */
  fallback: boolean;
}

/** The nodes that qualify and have a free slot, first by priority. */
export function openNodes(view: PoolView, now: number): OpenNode[] {
  const claimed = claimedByNode(view);
  const failing = view.startFailure !== undefined && Date.parse(view.startFailure.until) > now;
  const open: OpenNode[] = [];
  for (const { id, value } of view.nodes) {
    const candidate = value.candidate ? view.candidates.get(value.candidate) : undefined;
    if (!candidate || !qualifies(candidate, value, view.release, now)) continue;
    const free = (value.slots ?? 0) - (claimed.get(id) ?? 0);
    const fallback = failing && candidate.kind === 'api';
    if (free > 0) open.push({ id, node: value, candidate, free, fallback });
  }
  return open.sort((a, b) => a.candidate.priority - b.candidate.priority);
}

/**
 * Whether node `me` may try to claim a queued job now: its candidate takes the job, it
 * qualifies with a free slot, and no node of a candidate that goes before it (a lower
 * priority number) takes the job and has room too. Of nodes at one priority, any may try: the
 * queue's compare-and-set gives the job to exactly one.
 */
export function mayClaim(
  entry: Pick<QueueEntry, 'lane' | 'short'>,
  me: string,
  view: PoolView,
  now: number,
): boolean {
  return mayClaimAmong(openNodes(view, now), entry, me);
}

/** `mayClaim` against open nodes already worked out (one look for a whole queue). */
export function mayClaimAmong(
  open: readonly OpenNode[],
  entry: Pick<QueueEntry, 'lane' | 'short'>,
  me: string,
): boolean {
  const ranked = open
    .filter((n) => n.free > 0)
    .map((n) => ({ n, rank: rank(n, entry) }))
    .filter((r): r is { n: OpenNode; rank: number } => r.rank !== undefined);
  const mine = ranked.find((r) => r.n.id === me);
  return mine !== undefined && !ranked.some((r) => r.rank < mine.rank);
}

/**
 * Where a node stands for a job: its candidate's priority when the candidate takes it; last of
 * all when it is an API node falling back (long work of its lanes); undefined when it may not.
 */
function rank(n: OpenNode, entry: Pick<QueueEntry, 'lane' | 'short'>): number | undefined {
  if (takes(n.candidate, entry)) return n.candidate.priority;
  if (n.fallback && !entry.short && n.candidate.takes.lanes.includes(entry.lane))
    return Number.POSITIVE_INFINITY;
  return undefined;
}

/**
 * How many rented servers to start now. A waiting job counts when no open node takes it, the
 * rented candidate takes it, and its owner is under their limit. Against those: a slot that
 * frees within the boot time on a node that takes it (only for a job that has waited less than
 * the boot time, so none waits much past twice the boot), then the slots of rented servers
 * still booting. A short job that has waited less than the boot time is the API node's to
 * take while one that takes short work is up, full or not: a burst of them rents nothing. The scaler caps the answer (servers at once, hours a day); it never sees them
 * here.
 */
export function toStart(
  view: PoolView,
  now: number,
  options: { bootMs: number; slotsPerNew: number },
): number {
  const rented = [...view.candidates.values()]
    .filter((c) => c.kind === 'rented' && c.enabled)
    .sort((a, b) => a.priority - b.priority)[0];
  if (!rented || options.slotsPerNew <= 0) return 0;
  const open = openNodes(view, now);
  const running = new Map<string, number>();
  for (const { value } of view.entries)
    if (value.state === 'claimed') running.set(value.owner, (running.get(value.owner) ?? 0) + 1);
  // Nodes that take work now, full or not.
  const live = view.nodes
    .map(({ id, value }) => ({
      id,
      node: value,
      candidate: value.candidate ? view.candidates.get(value.candidate) : undefined,
    }))
    .filter(
      (n): n is { id: string; node: PoolNode; candidate: Candidate } =>
        n.candidate !== undefined && qualifies(n.candidate, n.node, view.release, now),
    );
  // Full ones whose soonest job ends within the boot time: one slot each, soon.
  const freeing = live.filter(
    (n) =>
      !open.some((o) => o.id === n.id) &&
      typeof n.node.frees_in === 'number' &&
      n.node.frees_in * 1000 < options.bootMs,
  );
  const waiting = view.entries
    .filter(({ value }) => value.state === 'queued')
    .sort((a, b) => a.value.createdAt.localeCompare(b.value.createdAt));
  let unserved = 0;
  for (const { value } of waiting) {
    const theirs = running.get(value.owner) ?? 0;
    if (value.ownerLimit !== undefined && theirs >= value.ownerLimit) continue;
    const slot = open.find((n) => n.free > 0 && takes(n.candidate, value));
    if (slot) {
      slot.free -= 1;
      running.set(value.owner, theirs + 1);
      continue;
    }
    if (!takes(rented, value)) continue;
    if (now - Date.parse(value.createdAt) < options.bootMs) {
      if (value.short && live.some((n) => takes(n.candidate, value))) continue;
      const at = freeing.findIndex((n) => takes(n.candidate, value));
      if (at >= 0) {
        freeing.splice(at, 1);
        continue;
      }
    }
    unserved += 1;
  }
  const booting = view.nodes
    .filter(
      ({ value }) =>
        value.provider !== undefined &&
        value.state === 'booting' &&
        (view.release === undefined || value.release === view.release),
    )
    .reduce((sum, { value }) => sum + (value.slots ?? options.slotsPerNew), 0);
  return Math.ceil(Math.max(0, unserved - booting) / options.slotsPerNew);
}
