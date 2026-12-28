import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Candidate,
  hostSampler,
  mayClaim,
  type PoolNode,
  type PoolView,
  type QueueEntry,
  qualifies,
  toStart,
} from '@cuttingfloor/jobs';
import { afterAll, describe, expect, it } from 'vitest';

// The placement policy on its own: records in, a decision out.

const NOW = Date.parse('2026-12-27T14:00:00Z');
const BOOT = 156_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const api: Candidate = {
  kind: 'api',
  priority: 0,
  enabled: true,
  takes: { lanes: ['engine', 'heavy', 'sandbox'], sizes: ['short'] },
  caps: { slots: 2 },
};
const box: Candidate = {
  kind: 'borrowed',
  priority: 10,
  enabled: true,
  takes: { lanes: ['engine', 'heavy'], sizes: ['short', 'long'] },
  caps: { cpus: 8, memoryGb: 24, slots: 2 },
  headroom: { cpus: 4, memoryGb: 16 },
};
const far: Candidate = {
  kind: 'borrowed',
  priority: 20,
  enabled: true,
  takes: { lanes: ['engine'], sizes: ['long'] },
  caps: { slots: 1 },
};
const rented: Candidate = {
  kind: 'rented',
  priority: 100,
  enabled: true,
  takes: { lanes: ['engine', 'heavy', 'sandbox'], sizes: ['short', 'long'] },
};

const node = (candidate: string, more: Partial<PoolNode> = {}): PoolNode => ({
  candidate,
  state: 'ready',
  release: 'r1',
  slots: 1,
  seen_at: ago(5000),
  ...more,
});
const quiet = { cpus: 16, memoryGb: 63, otherCpus: 0.4, otherMemoryGb: 3.8, at: ago(5000) };

const entry = (more: Partial<QueueEntry> = {}): QueueEntry => ({
  owner: 'o',
  tool: 'export.video',
  lane: 'engine',
  short: false,
  state: 'queued',
  node: '',
  createdAt: ago(1000),
  attempt: 1,
  ...more,
});

function view(
  nodes: Record<string, PoolNode>,
  entries: Record<string, QueueEntry> = {},
  candidates: Record<string, Candidate> = { api, box, far, rented },
): PoolView {
  return {
    release: 'r1',
    candidates: new Map(Object.entries(candidates)),
    nodes: Object.entries(nodes).map(([id, value]) => ({ id, value })),
    entries: Object.entries(entries).map(([id, value]) => ({ id, value })),
  };
}

describe('qualifies', () => {
  it('needs the candidate enabled, the node ready, on the release, and heard from in 45 s', () => {
    expect(qualifies(rented, node('rented'), 'r1', NOW)).toBe(true);
    expect(qualifies({ ...rented, enabled: false }, node('rented'), 'r1', NOW)).toBe(false);
    expect(qualifies(rented, node('rented', { state: 'draining' }), 'r1', NOW)).toBe(false);
    expect(qualifies(rented, node('rented', { release: 'r0' }), 'r1', NOW)).toBe(false);
    expect(qualifies(rented, node('rented', { seen_at: ago(46_000) }), 'r1', NOW)).toBe(false);
    expect(qualifies(undefined, node('rented'), 'r1', NOW)).toBe(false);
  });

  it("keeps a borrowed box's headroom: other use + caps + headroom within the host", () => {
    expect(qualifies(box, node('box', { host: quiet }), 'r1', NOW)).toBe(true);
    // 4.1 + 8 + 4 > 16 CPUs.
    expect(qualifies(box, node('box', { host: { ...quiet, otherCpus: 4.1 } }), 'r1', NOW)).toBe(
      false,
    );
    // 23.1 + 24 + 16 > 63 GB.
    expect(
      qualifies(box, node('box', { host: { ...quiet, otherMemoryGb: 23.1 } }), 'r1', NOW),
    ).toBe(false);
    // Unmeasured is unchecked: no work on faith.
    expect(qualifies(box, node('box'), 'r1', NOW)).toBe(false);
  });
});

describe('mayClaim', () => {
  const nodes = {
    'api-1': node('api', { slots: 2 }),
    'box-1': node('box', { slots: 2, host: quiet }),
    'far-1': node('far'),
    'cf-pool-1': node('rented', { provider: 'hetzner', slots: 4 }),
  };

  it('gives short work to the API node first, long work to the borrowed box first', () => {
    const v = view(nodes);
    const short = { lane: 'engine', short: true } as const;
    const long = { lane: 'engine', short: false } as const;
    expect(mayClaim(short, 'api-1', v, NOW)).toBe(true);
    expect(mayClaim(short, 'box-1', v, NOW)).toBe(false);
    expect(mayClaim(short, 'cf-pool-1', v, NOW)).toBe(false);
    expect(mayClaim(long, 'api-1', v, NOW)).toBe(false);
    expect(mayClaim(long, 'box-1', v, NOW)).toBe(true);
    expect(mayClaim(long, 'far-1', v, NOW)).toBe(false);
    expect(mayClaim(long, 'cf-pool-1', v, NOW)).toBe(false);
  });

  it('passes work down the ladder as each rung fills, by claims in the queue', () => {
    const long = { lane: 'engine', short: false } as const;
    // The box's two slots are claimed (its own report may not say so yet).
    const full = view(nodes, {
      a: entry({ state: 'claimed', node: 'box-1' }),
      b: entry({ state: 'claimed', node: 'box-1' }),
    });
    expect(mayClaim(long, 'box-1', full, NOW)).toBe(false);
    expect(mayClaim(long, 'far-1', full, NOW)).toBe(true);
    // Far takes long engine work only: a short or heavy job skips it for the rented server.
    expect(mayClaim({ lane: 'heavy', short: false }, 'far-1', full, NOW)).toBe(false);
    expect(mayClaim({ lane: 'heavy', short: false }, 'cf-pool-1', full, NOW)).toBe(true);
    // The box's owner gets busy: it stops counting, so the next rung takes it.
    const busy = view({
      ...nodes,
      'box-1': node('box', { slots: 2, host: { ...quiet, otherCpus: 6 } }),
    });
    expect(mayClaim(long, 'box-1', busy, NOW)).toBe(false);
    expect(mayClaim(long, 'far-1', busy, NOW)).toBe(true);
  });

  it('lets any node of one priority try (the compare-and-set picks one)', () => {
    const v = view({
      'cf-pool-1': node('rented', { provider: 'hetzner' }),
      'cf-pool-2': node('rented', { provider: 'hetzner' }),
    });
    const long = { lane: 'engine', short: false } as const;
    expect(mayClaim(long, 'cf-pool-1', v, NOW)).toBe(true);
    expect(mayClaim(long, 'cf-pool-2', v, NOW)).toBe(true);
  });
});

describe('while the pool cannot start a render node', () => {
  const failing = (v: PoolView, until = NOW + 60_000): PoolView => ({
    ...v,
    startFailure: { at: ago(1000), code: 'other', until: new Date(until).toISOString() },
  });
  const long = { lane: 'engine', short: false } as const;

  it('gives long work to the API node, as the last rung, until the retry', () => {
    const apiOnly = view({ 'api-1': node('api', { slots: 2 }) });
    expect(mayClaim(long, 'api-1', apiOnly, NOW)).toBe(false);
    expect(mayClaim(long, 'api-1', failing(apiOnly), NOW)).toBe(true);
    // Past its retry time the failure no longer counts.
    expect(mayClaim(long, 'api-1', failing(apiOnly, NOW - 1), NOW)).toBe(false);
  });

  it('still sends long work first to any node that takes it and has room', () => {
    const both = failing(
      view({
        'api-1': node('api', { slots: 2 }),
        'cf-pool-1': node('rented', { provider: 'hetzner', slots: 4 }),
      }),
    );
    expect(mayClaim(long, 'cf-pool-1', both, NOW)).toBe(true);
    expect(mayClaim(long, 'api-1', both, NOW)).toBe(false);
    // Full: the API node takes it.
    const full = failing(
      view(
        {
          'api-1': node('api', { slots: 2 }),
          'cf-pool-1': node('rented', { provider: 'hetzner', slots: 1 }),
        },
        { x: entry({ state: 'claimed', node: 'cf-pool-1' }) },
      ),
    );
    expect(mayClaim(long, 'api-1', full, NOW)).toBe(true);
  });
});

describe('toStart', () => {
  const opts = { bootMs: BOOT, slotsPerNew: 4 };

  it('starts nothing while a candidate has room, and enough servers for the rest', () => {
    const nodes = { 'box-1': node('box', { slots: 2, host: quiet }) };
    const two = { a: entry(), b: entry() };
    expect(toStart(view(nodes, two), NOW, opts)).toBe(0);
    const seven = Object.fromEntries('abcdefg'.split('').map((k) => [k, entry()]));
    // 2 on the box, 5 left: two servers of 4.
    expect(toStart(view(nodes, seven), NOW, opts)).toBe(2);
  });

  it("counts a slot freeing within the boot time, only for a job that hasn't waited that long", () => {
    const nodes = {
      'box-1': node('box', { slots: 1, host: quiet, frees_in: 60 }),
      'far-1': node('far', { frees_in: 600 }),
    };
    const claimed = {
      x: entry({ state: 'claimed', node: 'box-1' }),
      y: entry({ state: 'claimed', node: 'far-1' }),
    };
    // One new job: the box frees in 60 s, under the 156 s boot.
    expect(toStart(view(nodes, { ...claimed, a: entry() }), NOW, opts)).toBe(0);
    // Far frees in 10 min: that's no help, so a second job starts a server.
    expect(toStart(view(nodes, { ...claimed, a: entry(), b: entry() }), NOW, opts)).toBe(1);
    // A job that has already waited past the boot time counts no freeing slot.
    expect(
      toStart(view(nodes, { ...claimed, a: entry({ createdAt: ago(BOOT + 1) }) }), NOW, opts),
    ).toBe(1);
    // No estimate counts as not freeing.
    const unknown = { ...nodes, 'box-1': node('box', { slots: 1, host: quiet, frees_in: null }) };
    expect(toStart(view(unknown, { ...claimed, a: entry() }), NOW, opts)).toBe(1);
  });

  it('rents nothing for a burst of short work while the API node is up, full or not', () => {
    const nodes = { 'api-1': node('api', { slots: 2 }) };
    const full = {
      x: entry({ state: 'claimed', node: 'api-1', short: true }),
      y: entry({ state: 'claimed', node: 'api-1', short: true }),
    };
    const burst = Object.fromEntries('abcde'.split('').map((k) => [k, entry({ short: true })]));
    expect(toStart(view(nodes, { ...full, ...burst }), NOW, opts)).toBe(0);
    // Short work that has waited past the boot time does rent.
    const stale = { a: entry({ short: true, createdAt: ago(BOOT + 1) }) };
    expect(toStart(view(nodes, { ...full, ...stale }), NOW, opts)).toBe(1);
    // With no API node up, short work rents at once.
    expect(toStart(view({}, burst), NOW, opts)).toBe(2);
  });

  it('rents nothing for the jobs a draining node of the old release still runs', () => {
    const old = {
      'cf-pool-1': node('rented', {
        provider: 'hetzner',
        state: 'draining',
        release: 'r0',
        slots: 4,
      }),
    };
    const running = {
      x: entry({ state: 'claimed', node: 'cf-pool-1' }),
      y: entry({ state: 'claimed', node: 'cf-pool-1' }),
    };
    // A new release is served (the view's r1) and nothing waits.
    expect(toStart(view(old, running), NOW, opts)).toBe(0);
    // One job waiting does start a server: the draining node takes none.
    expect(toStart(view(old, { ...running, a: entry() }), NOW, opts)).toBe(1);
  });

  it('counts the slots of rented servers still booting', () => {
    const booting = {
      'cf-pool-1': { provider: 'hetzner', state: 'booting', release: 'r1' } as PoolNode,
    };
    const five = Object.fromEntries('abcde'.split('').map((k) => [k, entry()]));
    expect(toStart(view(booting, five), NOW, opts)).toBe(1);
    const four = Object.fromEntries('abcd'.split('').map((k) => [k, entry()]));
    expect(toStart(view(booting, four), NOW, opts)).toBe(0);
  });

  it('never rents for work a server could not take now: an owner at their limit, or no rented candidate', () => {
    const limited = {
      x: entry({ state: 'claimed', node: 'elsewhere', owner: 'A' }),
      a: entry({ owner: 'A', ownerLimit: 1 }),
    };
    expect(toStart(view({}, limited), NOW, opts)).toBe(0);
    expect(toStart(view({}, { a: entry() }, { api, box }), NOW, opts)).toBe(0);
    expect(
      toStart(view({}, { a: entry() }, { rented: { ...rented, enabled: false } }), NOW, opts),
    ).toBe(0);
    expect(toStart(view({}, { a: entry() }), NOW, opts)).toBe(1);
  });
});

describe('hostSampler', () => {
  const temps: string[] = [];
  afterAll(() => Promise.all(temps.map((d) => rm(d, { recursive: true, force: true }))));

  it("measures the host's use apart from the worker's own cgroup", async () => {
    const root = await mkdtemp(join(tmpdir(), 'cf-host-'));
    temps.push(root);
    const proc = join(root, 'proc');
    const cgroup = join(root, 'cgroup');
    await Promise.all([mkdir(proc), mkdir(cgroup)]);
    const cpuLines = (busy: number, idle: number) =>
      `cpu  ${busy} 0 0 ${idle} 0 0 0 0 0 0\n${Array.from({ length: 4 }, (_, i) => `cpu${i} 0 0 0 0 0 0 0 0 0 0`).join('\n')}\n`;
    await writeFile(
      join(proc, 'meminfo'),
      'MemTotal:       16777216 kB\nMemAvailable:    8388608 kB\n',
    );
    // The worker's own anonymous memory: 2 GB of the 8 GB used.
    await writeFile(join(cgroup, 'memory.stat'), `anon ${2 * 1024 ** 3}\nfile 0\n`);
    await writeFile(join(proc, 'stat'), cpuLines(0, 0));
    await writeFile(join(cgroup, 'cpu.stat'), 'usage_usec 0\n');
    const sample = hostSampler({ proc, cgroup });
    expect(await sample()).toBeUndefined();
    // Half of all CPU time busy over the interval (2 of 4 CPUs); the worker used none.
    await writeFile(join(proc, 'stat'), cpuLines(400, 400));
    const host = await sample();
    expect(host).toMatchObject({ cpus: 4, memoryGb: 16, otherCpus: 2, otherMemoryGb: 6 });
  });

  it('is unmeasured where there is no /proc', async () => {
    const sample = hostSampler({ proc: join(tmpdir(), 'no-such-proc'), cgroup: '/nowhere' });
    expect(await sample()).toBeUndefined();
    expect(await sample()).toBeUndefined();
  });
});
