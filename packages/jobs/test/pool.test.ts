import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asReplay, inCall, madeMediaId, Workspace } from '@cuttingfloor/core';
import {
  FileJobStore,
  type HostUse,
  JOB_QUEUE,
  JOBS,
  type Job,
  type JobResult,
  JobRunner,
  type JobWork,
  POOL_CANDIDATES,
  POOL_NODES,
  POOL_RELEASE,
  POOL_START_FAILURE,
  type StartOptions,
  WAITING_FOR_NODE,
} from '@cuttingfloor/jobs';
import { afterAll, describe, expect, it } from 'vitest';

// The render pool at the runner: API nodes queue the work a render node can take, render nodes
// claim it and run it by making its call again. Several runners share one data root, as servers
// share one record store. The "tool" is a stand-in whose handler writes the job record and
// starts the work, as every long tool does; making its call again is the real replay.

const temps: string[] = [];
afterAll(() => Promise.all(temps.splice(0).map((d) => rm(d, { recursive: true, force: true }))));

interface Tool {
  /** Work per call id (the call's argument), counted each time it runs anywhere. */
  runs: Map<string, string[]>;
  work: (key: string, node: string) => JobWork;
  options: StartOptions;
}

/** Waits up to `ms` for `ok` to hold. */
async function until(ok: () => Promise<boolean> | boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await ok())) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function pool(tool: Partial<Tool> = {}) {
  const root = await mkdtemp(join(tmpdir(), 'cf-pool-'));
  temps.push(root);
  const runs = new Map<string, string[]>();
  const t: Tool = {
    runs,
    work:
      tool.work ??
      ((key, node) => async () => {
        runs.set(key, [...(runs.get(key) ?? []), node]);
        return { content: [], structuredContent: { key, node } };
      }),
    options: tool.options ?? { lane: 'engine', work: 600 },
  };
  // One store for every server, as they share one database: its compare-and-set is atomic
  // across them (the filesystem store's lock is per store).
  const ws = new Workspace(root);
  const servers: JobRunner[] = [];
  /** The tool's handler, on `runner`: writes the job (or finds it, made again) and starts it. */
  const handler = async (runner: JobRunner, owner: string, key: string, options = t.options) => {
    const job = await runner.store.create({ owner, tool: 'render.thing' });
    runner.start(job, t.work(key, runner.node), options);
    return job;
  };
  const server = (
    node: string,
    role: 'api' | 'node',
    release = 'r1',
    slots = 1,
    paused?: () => boolean,
    host?: () => Promise<HostUse | undefined>,
  ) => {
    const store = new FileJobStore(ws);
    const runner: JobRunner = new JobRunner(store, 4, {
      node,
      pool: {
        role,
        release,
        slots,
        claimMs: 20,
        reportMs: 50,
        ...(paused ? { paused } : {}),
        ...(host ? { host } : {}),
        replay: (job: Job) =>
          asReplay({ id: job.id, tool: job.tool, call: job.call as NonNullable<Job['call']> }, () =>
            handler(
              runner,
              job.owner,
              (job.call?.args as { key: string } | undefined)?.key ?? '',
            ).then(() => undefined as JobResult | undefined),
          ),
      },
    });
    servers.push(runner);
    return runner;
  };
  /** A call to the tool on an API node, as a client makes it. */
  const call = (api: JobRunner, owner: string, key: string, options?: StartOptions) =>
    inCall({ tool: 'render.thing', args: { key } }, () => handler(api, owner, key, options));
  const records = ws.records;
  const queue = records.collection(JOB_QUEUE);
  const nodes = records.collection(POOL_NODES);
  const candidates = records.collection(POOL_CANDIDATES);
  // The class of servers the scaler rents: everything, last.
  await candidates.put('rented', {
    kind: 'rented',
    priority: 100,
    enabled: true,
    takes: { lanes: ['engine', 'heavy', 'sandbox'], sizes: ['short', 'long'] },
  });
  /** The record the scaler writes for a node it made, ready. */
  const made = (name: string) =>
    nodes.put(name, {
      provider: 'test',
      candidate: 'rented',
      state: 'ready',
      created_at: new Date().toISOString(),
    });
  const stop = () => {
    for (const s of servers) s.stopPool();
  };
  return { t, server, call, queue, nodes, candidates, made, records, stop, root };
}

describe('render pool', () => {
  it('leaves long work queued on the API node and a render node runs it, once', async () => {
    const p = await pool();
    const api = p.server('api-1', 'api');
    await api.startPool();
    const job = await p.call(api, 'o', 'a');
    expect(job.call).toMatchObject({ tool: 'render.thing', args: { key: 'a' } });
    await until(async () => (await api.store.get(job.id, 'o'))?.statusMessage === WAITING_FOR_NODE);
    // Nothing ran: no server of the pool has taken it, and the API node won't.
    await new Promise((r) => setTimeout(r, 200));
    expect(p.t.runs.size).toBe(0);
    expect((await p.queue.get(job.id))?.state).toBe('queued');

    await p.made('node-1');
    const node = p.server('node-1', 'node');
    await node.startPool();
    await until(async () => (await api.store.get(job.id, 'o'))?.status === 'completed');
    const done = (await api.store.get(job.id, 'o')) as Job;
    expect(done).toMatchObject({ node: 'node-1', attempt: 1, status: 'completed' });
    expect(done.result?.structuredContent).toEqual({ key: 'a', node: 'node-1' });
    expect(p.t.runs.get('a')).toEqual(['node-1']);
    // Its queue entry went with it, and the node said what it does.
    await until(async () => (await p.queue.get(job.id)) === undefined);
    expect(await p.nodes.get('node-1')).toMatchObject({ release: 'r1', slots: 1, state: 'ready' });
    p.stop();
  });

  it('runs long work on the API node while the pool cannot start a render node, until its retry', async () => {
    const p = await pool();
    const failure = p.records.collection(POOL_START_FAILURE);
    const at = new Date().toISOString();
    await failure.put('current', {
      at,
      code: 'other',
      until: new Date(Date.now() + 60_000).toISOString(),
    });
    const api = p.server('api-1', 'api');
    await api.startPool();
    // Called while the start failed: it runs here at once.
    const now = await p.call(api, 'o', 'a');
    await until(async () => (await api.store.get(now.id, 'o'))?.status === 'completed');
    expect(p.t.runs.get('a')).toEqual(['api-1']);

    // Past the retry it waits for a render node again...
    await failure.put('current', { at, code: 'other', until: at });
    const later = await p.call(api, 'o', 'b');
    await until(
      async () => (await api.store.get(later.id, 'o'))?.statusMessage === WAITING_FOR_NODE,
    );
    await new Promise((r) => setTimeout(r, 200));
    expect(p.t.runs.has('b')).toBe(false);
    // ...and is taken from the queue if that start fails too.
    await failure.put('current', {
      at,
      code: 'other',
      until: new Date(Date.now() + 60_000).toISOString(),
    });
    await until(async () => (await api.store.get(later.id, 'o'))?.status === 'completed');
    expect(p.t.runs.get('b')).toEqual(['api-1']);
    p.stop();
  });

  it('runs each of many jobs exactly once across two render nodes, within their slots', async () => {
    let running = 0;
    let most = 0;
    const p = await pool({
      work: (key, node) => async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((r) => setTimeout(r, 60));
        running -= 1;
        p.t.runs.set(key, [...(p.t.runs.get(key) ?? []), node]);
        return { content: [], structuredContent: { key } };
      },
    });
    const api = p.server('api-1', 'api');
    await api.startPool();
    const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
    const jobs: Job[] = [];
    for (const k of keys) jobs.push(await p.call(api, `o-${k}`, k));
    await p.made('node-1');
    await p.made('node-2');
    await p.server('node-1', 'node', 'r1', 2).startPool();
    await p.server('node-2', 'node', 'r1', 2).startPool();
    await until(async () => {
      for (const j of jobs)
        if ((await api.store.get(j.id, j.owner))?.status !== 'completed') return false;
      return true;
    }, 10_000);
    for (const k of keys) expect(p.t.runs.get(k)).toHaveLength(1);
    expect(new Set(keys.flatMap((k) => p.t.runs.get(k) ?? []))).toEqual(
      new Set(['node-1', 'node-2']),
    );
    expect(most).toBeLessThanOrEqual(4);
    p.stop();
  });

  it('runs short work on the API node first, and on a render node once its candidate has no room', async () => {
    const p = await pool();
    const api = p.server('api-1', 'api');
    await api.startPool();
    // The API node wrote its candidate and its own record at start.
    expect(await p.candidates.get('api')).toMatchObject({
      kind: 'api',
      takes: { sizes: ['short'] },
    });
    await p.made('node-1');
    const node = p.server('node-1', 'node');
    await node.startPool();
    await until(async () => Boolean((await p.nodes.get('node-1'))?.seen_at));
    const short = { lane: 'engine', work: 10 } as const;
    const here = await p.call(api, 'o', 'short-here', short);
    await until(async () => (await api.store.get(here.id, 'o'))?.status === 'completed');
    // A render node had room, and the API node still went first.
    expect(p.t.runs.get('short-here')).toEqual(['api-1']);

    // The API candidate edited to take nothing at once: short work goes to the render node.
    const seed = (await p.candidates.get('api')) as NonNullable<
      Awaited<ReturnType<typeof p.candidates.get>>
    >;
    await p.candidates.put('api', { ...seed, caps: { slots: 0 } });
    await until(async () => (await p.nodes.get('api-1'))?.slots === 0);
    const there = await p.call(api, 'o', 'short-there', short);
    await until(async () => (await api.store.get(there.id, 'o'))?.status === 'completed');
    expect(p.t.runs.get('short-there')).toEqual(['node-1']);
    p.stop();
  });

  it('claims the owner with fewest jobs running first, and holds an owner at their limit', async () => {
    const p = await pool({ work: () => () => new Promise<never>(() => undefined) });
    const api = p.server('api-1', 'api');
    await api.startPool();
    const opts = { lane: 'engine', work: 600, ownerLimit: 1 } as const;
    const a1 = await p.call(api, 'A', 'a1', opts);
    await new Promise((r) => setTimeout(r, 5));
    const a2 = await p.call(api, 'A', 'a2', opts);
    await new Promise((r) => setTimeout(r, 5));
    const b1 = await p.call(api, 'B', 'b1', opts);
    await p.made('node-1');
    await p.server('node-1', 'node', 'r1', 3).startPool();
    await until(async () => (await p.queue.get(b1.id))?.state === 'claimed');
    await until(async () => (await p.queue.get(a1.id))?.state === 'claimed');
    // A's second waits: A has one running across the pool, its limit.
    await new Promise((r) => setTimeout(r, 300));
    expect((await p.queue.get(a2.id))?.state).toBe('queued');
    p.stop();
  });

  it('queues a job again once when its render node is lost, and another node finishes it', async () => {
    let hang = true;
    const p = await pool({
      work: (key, node) => async () => {
        if (hang && node === 'node-1') return new Promise<never>(() => undefined);
        p.t.runs.set(key, [...(p.t.runs.get(key) ?? []), node]);
        return { content: [], structuredContent: { key, node } };
      },
    });
    const api = p.server('api-1', 'api');
    await api.startPool();
    await p.made('node-1');
    const lost = p.server('node-1', 'node');
    await lost.startPool();
    const job = await p.call(api, 'o', 'a');
    // Its first writes are done once it has started (the next would be a heartbeat, 30 s on).
    await until(async () => Boolean((await api.store.get(job.id, 'o'))?.startedAt));
    // node-1 dies: no more claims or heartbeats, and its record goes quiet.
    lost.stopPool();
    hang = false;
    const jobs = p.records.collection(JOBS, { owner: 'o' });
    const quiet = (await jobs.get(job.id)) as Job;
    await jobs.put(job.id, {
      ...quiet,
      lastUpdatedAt: new Date(Date.now() - 600_000).toISOString(),
    });
    await p.nodes.put('node-1', { state: 'gone' });
    expect(await api.recover({ startup: false })).toBe(0);
    expect(await p.queue.get(job.id)).toMatchObject({ state: 'queued', attempt: 2 });

    await p.made('node-2');
    await p.server('node-2', 'node').startPool();
    await until(async () => (await api.store.get(job.id, 'o'))?.status === 'completed');
    expect(await api.store.get(job.id, 'o')).toMatchObject({ node: 'node-2', attempt: 2 });
    expect(p.t.runs.get('a')).toEqual(['node-2']);
    p.stop();
  });

  it('takes nothing on a node of another release, or one the scaler is draining', async () => {
    const p = await pool();
    const api = p.server('api-1', 'api', 'r2');
    await api.startPool();
    expect((await p.records.collection(POOL_RELEASE).get('current'))?.release).toBe('r2');
    await p.made('old');
    await p.server('old', 'node', 'r1').startPool();
    await p.nodes.put('draining', { candidate: 'rented', state: 'draining' });
    await p.server('draining', 'node', 'r2').startPool();
    const job = await p.call(api, 'o', 'a');
    await new Promise((r) => setTimeout(r, 400));
    expect((await p.queue.get(job.id))?.state).toBe('queued');
    expect(p.t.runs.size).toBe(0);
    p.stop();
  });

  it('runs work on a borrowed box before rented servers while its host leaves headroom', async () => {
    const p = await pool();
    const api = p.server('api-1', 'api');
    await api.startPool();
    await p.candidates.put('box', {
      kind: 'borrowed',
      priority: 10,
      enabled: true,
      takes: { lanes: ['engine'], sizes: ['short', 'long'] },
      caps: { cpus: 4, memoryGb: 8, slots: 1 },
      headroom: { cpus: 2, memoryGb: 4 },
    });
    // As registration writes it: no provider, booting until its worker first reports.
    await p.nodes.put('box-1', { candidate: 'box', state: 'booting' });
    const host: HostUse = { cpus: 16, memoryGb: 32, otherCpus: 1, otherMemoryGb: 2, at: '' };
    await p.server('box-1', 'node', 'r1', 1, undefined, async () => ({ ...host })).startPool();
    await p.made('node-1');
    await p.server('node-1', 'node').startPool();
    await until(async () => (await p.nodes.get('box-1'))?.state === 'ready');
    await until(async () => Boolean((await p.nodes.get('node-1'))?.seen_at));
    expect((await p.nodes.get('box-1'))?.host).toMatchObject({ otherCpus: 1 });

    const first = await p.call(api, 'o', 'first');
    await until(async () => (await api.store.get(first.id, 'o'))?.status === 'completed');
    expect(p.t.runs.get('first')).toEqual(['box-1']);

    // The owner's own use grows: 11 + the caps' 4 + 2 kept free is more than its 16 CPUs.
    host.otherCpus = 11;
    await until(async () => (await p.nodes.get('box-1'))?.host?.otherCpus === 11);
    const second = await p.call(api, 'o', 'second');
    await until(async () => (await api.store.get(second.id, 'o'))?.status === 'completed');
    expect(p.t.runs.get('second')).toEqual(['node-1']);
    p.stop();
  });

  it('takes nothing on a node whose candidate is disabled or missing', async () => {
    const p = await pool();
    const api = p.server('api-1', 'api');
    await api.startPool();
    await p.candidates.put('off', {
      kind: 'borrowed',
      priority: 10,
      enabled: false,
      takes: { lanes: ['engine'], sizes: ['short', 'long'] },
      caps: { slots: 1 },
    });
    await p.nodes.put('off-1', { candidate: 'off', state: 'ready' });
    await p.nodes.put('none-1', { state: 'ready' });
    await p.server('off-1', 'node').startPool();
    await p.server('none-1', 'node').startPool();
    await until(async () => Boolean((await p.nodes.get('off-1'))?.seen_at));
    await until(async () => Boolean((await p.nodes.get('none-1'))?.seen_at));
    const job = await p.call(api, 'o', 'a');
    await new Promise((r) => setTimeout(r, 300));
    expect((await p.queue.get(job.id))?.state).toBe('queued');
    expect(p.t.runs.size).toBe(0);
    p.stop();
  });

  it('takes a cancelled job out of the queue, so no node starts for it', async () => {
    const p = await pool();
    const api = p.server('api-1', 'api');
    await api.startPool();
    const job = await p.call(api, 'o', 'a');
    await until(async () => (await p.queue.get(job.id))?.state === 'queued');
    expect((await api.cancel(job.id, 'o'))?.status).toBe('cancelled');
    expect(await p.queue.get(job.id)).toBeUndefined();
    p.stop();
  });

  it('claims nothing while draining, and takes the work up once it no longer drains', async () => {
    const p = await pool();
    let draining = true;
    const api = p.server('api-1', 'api', 'r1', 1, () => draining);
    await api.startPool();
    // A short job another API node queued, one that is not in the pool itself (it never
    // started its part), so it runs nothing here.
    const other = p.server('api-2', 'api');
    const job = await p.call(other, 'o', 'short', { lane: 'engine', work: 10 });
    await until(
      async () => (await other.store.get(job.id, 'o'))?.statusMessage === WAITING_FOR_NODE,
    );
    await new Promise((r) => setTimeout(r, 300));
    // The draining API node says so on its record.
    expect((await p.nodes.get('api-1'))?.state).toBe('draining');
    expect((await p.queue.get(job.id))?.state).toBe('queued');
    expect(p.t.runs.size).toBe(0);
    draining = false;
    await until(async () => (await api.store.get(job.id, 'o'))?.status === 'completed');
    expect(p.t.runs.get('short')).toEqual(['api-1']);
    p.stop();
  });

  it('gives each media its own id back when made again, by recipe, in any order', () => {
    const first = { tool: 'create.stems', args: {} };
    const made = inCall(first, () => [
      madeMediaId(() => 'm_drums', 'drums'),
      madeMediaId(() => 'm_vocals', 'vocals'),
    ]);
    expect(made).toEqual(['m_drums', 'm_vocals']);
    // Made again with only vocals left to make: vocals gets its own id, not drums'.
    const again = asReplay(
      {
        id: 'j_x',
        tool: 'create.stems',
        call: {
          ...first,
          made: [
            { id: 'm_drums', key: 'drums' },
            { id: 'm_vocals', key: 'vocals' },
          ],
        },
      },
      () => madeMediaId(() => 'm_fresh', 'vocals'),
    );
    expect(again).toBe('m_vocals');
  });
});
