import { execFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { FsRecords } from '@cuttingfloor/core';
import {
  type Candidate,
  POOL_CANDIDATES,
  POOL_NODES,
  POOL_RELEASE,
  WORKER_ENV,
} from '@cuttingfloor/jobs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { poolAdminRoutes } from '../src/pool/admin.ts';
import { followRelease } from '../src/pool/follow.ts';
import {
  discover,
  discoverTable,
  type PoolDeps,
  parseProbe,
  recommend,
  register,
  unregister,
} from '../src/pool/register.ts';
import { poolRoutes } from '../src/pool/routes.ts';

// Registering a borrowed box, end to end over HTTP: the `cuttingfloor pool` commands against the
// API node's /pool/admin and /pool/env routes on one record store. SSH is the one stand-in: a
// function playing the box, which runs what the box would (fetching its env from its address).

const RELEASE = 'ghcr.io/mvp2o-ai/cuttingfloor:abc123';
const KEY = 'cfa_admin';
const BOX_IP = '10.0.0.7';
const run = promisify(execFile);

/** What probe.sh prints on a 16-CPU, 64 GB box using little of it. */
const PROBE = [
  'cpus=16',
  `mem_kb=${64 * 1024 * 1024}`,
  `avail_kb=${60 * 1024 * 1024}`,
  `disk_free_kb=${200 * 1024 * 1024}`,
  'docker=27.3.1',
  'compose=2.29.7',
  'runsc=none',
  'os=Debian GNU/Linux 13 (trixie)',
  'load=0.31 0.40 0.38',
  'containers=agentnode caddy ',
  'busy_cpus=0.40',
  'sample_seconds=60',
].join('\n');

let records: FsRecords;
let root: string;
let http: Server;
let base: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cf-pool-reg-'));
  records = new FsRecords(root);
  await records.collection(POOL_RELEASE).put('current', { release: RELEASE, at: '' });
  const env = Object.fromEntries(
    Object.values(WORKER_ENV).map((from) => [from, `value-of-${from}`]),
  );
  const pool = poolRoutes({ records, env });
  const admin = poolAdminRoutes({
    records,
    isAdmin: async (req) => req.headers.authorization === `Bearer ${KEY}`,
  });
  http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    void (async () => (await admin(req, res, url)) || (await pool(req, res, url)))().then(
      (done) => {
        if (!done) res.writeHead(404).end();
      },
    );
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((r) => http.close(r));
  await rm(root, { recursive: true, force: true });
});

/** The box: answers the probe, and runs the join as it would (its env fetch, from its address). */
function box() {
  const scripts: string[] = [];
  const env: { text?: string } = {};
  const ssh: PoolDeps['ssh'] = async (_target, script) => {
    scripts.push(script);
    if (script.includes('probe.sh') || script.startsWith('SAMPLE=')) return PROBE;
    if (script.includes('join: render node started')) {
      const token = /^TOKEN='([^']+)'$/m.exec(script)?.[1] ?? '';
      const url = /^ENV_URL='([^']+)'$/m.exec(script)?.[1] ?? '';
      const res = await fetch(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': BOX_IP },
      });
      env.text = res.ok ? await res.text() : `refused ${res.status}`;
      return 'join: render node started';
    }
    return 'stopped';
  };
  return { ssh, scripts, env };
}

function deps(ssh: PoolDeps['ssh'], yes = true): PoolDeps & { lines: string[] } {
  const lines: string[] = [];
  return {
    ssh,
    fetch,
    confirm: async () => yes,
    print: (line) => lines.push(line),
    url: base,
    adminKey: KEY,
    lines,
  };
}

const consent = {
  owner: 'api-apifunnel-ai',
  consentBy: 'the box owner (test)',
  trustedBy: 'Ken (test)',
};

describe('cuttingfloor pool register', () => {
  it('writes the confirmed candidate and a booting node, and the box fetches its env once', async () => {
    const b = box();
    const d = deps(b.ssh);
    const done = await register(d, 'root@box', { name: 'box-1', ip: BOX_IP, ...consent });
    expect(done).toEqual({ name: 'box-1', release: RELEASE });
    const candidate = await records.collection(POOL_CANDIDATES).get('box-1');
    expect(candidate).toMatchObject({
      kind: 'borrowed',
      priority: 10,
      enabled: true,
      takes: { lanes: ['engine', 'heavy'], sizes: ['short', 'long'] },
      caps: { cpus: 11, memoryGb: 40, slots: 2 },
      headroom: { cpus: 4, memoryGb: 16 },
      owner: 'api-apifunnel-ai',
      consent: { by: 'the box owner (test)' },
      trusted_with_prod_keys: { by: 'Ken (test)' },
    });
    expect(candidate?.probe?.facts).toMatchObject({ cpus: 16, docker: '27.3.1' });
    const node = await records.collection(POOL_NODES).get('box-1');
    expect(node).toMatchObject({
      candidate: 'box-1',
      state: 'booting',
      ip: BOX_IP,
      release: RELEASE,
    });
    expect(node?.provider).toBeUndefined();
    // The join carried the token on stdin; the box fetched its env with it, once.
    const lines = (b.env.text ?? '').trim().split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        'CUTTINGFLOOR_NODE=box-1',
        `CUTTINGFLOOR_RELEASE=${RELEASE}`,
        'CUTTINGFLOOR_POOL_SLOTS=2',
        'CUTTINGFLOOR_POOL_CPUS=11',
        'CUTTINGFLOOR_POOL_MEMORY=40g',
      ]),
    );
    expect((await records.collection(POOL_NODES).get('box-1'))?.env_token_hash).toBe('');
    const token = /^TOKEN='([^']+)'$/m.exec(b.scripts[1] ?? '')?.[1] ?? '';
    expect(JSON.stringify(await records.collection(POOL_NODES).find())).not.toContain(token);
    expect(d.lines.join('\n')).not.toContain(token);
  });

  it('writes nothing unless a person confirms the production keys, then the box', async () => {
    const b = box();
    await expect(
      register(deps(b.ssh, false), 'root@box', { name: 'box-1', ip: BOX_IP, ...consent }),
    ).rejects.toThrow('production keys not confirmed');
    const second = deps(b.ssh);
    let asked = 0;
    second.confirm = async () => ++asked === 1;
    await expect(
      register(second, 'root@box', { name: 'box-1', ip: BOX_IP, ...consent }),
    ).rejects.toThrow('Not registered: not confirmed');
    expect(await records.collection(POOL_CANDIDATES).find()).toHaveLength(0);
    expect(await records.collection(POOL_NODES).find()).toHaveLength(0);
    expect(b.scripts).toHaveLength(2);
  });

  it('refuses a box with no Docker, and installs nothing there', async () => {
    const b = box();
    const ssh: PoolDeps['ssh'] = async (t, s) =>
      s.startsWith('SAMPLE=') ? PROBE.replace('docker=27.3.1', 'docker=none') : b.ssh(t, s);
    await expect(
      register(deps(ssh), 'root@box', { name: 'box-1', ip: BOX_IP, ...consent }),
    ).rejects.toThrow('No Docker');
    expect(await records.collection(POOL_NODES).find()).toHaveLength(0);
  });
});

describe('cuttingfloor pool unregister', () => {
  it('disables the candidate, drains the node, waits for its jobs, then stops it', async () => {
    const b = box();
    await register(deps(b.ssh), 'root@box', { name: 'box-1', ip: BOX_IP, ...consent });
    const nodes = records.collection(POOL_NODES);
    // Its worker is up and running a job.
    await nodes.update('box-1', { set: { state: 'ready', running: 1 } });
    const d = deps(b.ssh);
    const stopping = unregister(d, 'box-1', { host: 'root@box', pollMs: 20 });
    // It has drained the node and seen it still running a job.
    for (const end = Date.now() + 5000; !d.lines.some((l) => l.includes('still running')); ) {
      if (Date.now() > end) throw new Error('unregister never waited on the running job');
      await new Promise((r) => setTimeout(r, 10));
    }
    expect((await records.collection(POOL_CANDIDATES).get('box-1'))?.enabled).toBe(false);
    expect((await nodes.get('box-1'))?.state).toBe('draining');
    // Still running: the box was not stopped.
    expect(b.scripts.some((s) => s.includes('compose -p cuttingfloor-pool down'))).toBe(false);
    await nodes.update('box-1', { set: { running: 0 } });
    await stopping;
    expect(b.scripts.at(-1)).toContain('docker compose -p cuttingfloor-pool down');
    expect((await nodes.get('box-1'))?.state).toBe('gone');
  });
});

describe('the pool admin routes', () => {
  const borrowed: Candidate = {
    kind: 'borrowed',
    priority: 10,
    enabled: true,
    takes: { lanes: ['engine'], sizes: ['long'] },
    caps: { cpus: 8, memoryGb: 24, slots: 2 },
    headroom: { cpus: 4, memoryGb: 16 },
    consent: { by: 'x', at: '2026-12-27T00:00:00Z' },
    trusted_with_prod_keys: { by: 'y', at: '2026-12-27T00:00:00Z' },
  };
  const put = (name: string, body: unknown, key = KEY) =>
    fetch(`${base}/pool/admin/candidates/${name}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('answers only an admin key', async () => {
    expect((await put('box-a', borrowed, 'cfa_other')).status).toBe(401);
    expect((await fetch(`${base}/pool/admin/candidates`)).status).toBe(401);
    expect(await records.collection(POOL_CANDIDATES).find()).toHaveLength(0);
  });

  it('refuses sandbox work on a box that keeps headroom, a borrowed box without consent, and unknown fields', async () => {
    const bad = [
      { ...borrowed, takes: { lanes: ['engine', 'sandbox'], sizes: ['long'] } },
      { ...borrowed, consent: undefined },
      { ...borrowed, caps: { slots: 2 } },
      { ...borrowed, hostname: 'mcp-node-0' },
      { ...borrowed, trusted_with_prod_keys: undefined },
    ];
    for (const body of bad) expect((await put('box-a', body)).status).toBe(400);
    // A borrowed box's name is neutral: /healthz/pool shows it to anyone.
    expect((await put('mcp-node-0', borrowed)).status).toBe(400);
    expect(await records.collection(POOL_CANDIDATES).find()).toHaveLength(0);
    expect((await put('box-a', borrowed)).status).toBe(200);
  });

  it('never touches a server the scaler made', async () => {
    await records
      .collection(POOL_NODES)
      .put('cf-pool-1', { provider: 'hetzner', candidate: 'rented', state: 'ready' });
    const post = (path: string) =>
      fetch(`${base}/pool/admin/nodes/${path}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ candidate: 'box', ip: BOX_IP }),
      });
    expect((await post('cf-pool-1')).status).toBe(409);
    expect((await post('cf-pool-1/drain')).status).toBe(409);
    expect((await post('cf-pool-1/gone')).status).toBe(409);
    expect((await records.collection(POOL_NODES).get('cf-pool-1'))?.state).toBe('ready');
  });

  it("names a borrowed box's node as its candidate, and nothing else", async () => {
    expect((await put('box-a', borrowed)).status).toBe(200);
    const post = (id: string) =>
      fetch(`${base}/pool/admin/nodes/${id}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ candidate: 'box-a', ip: BOX_IP }),
      });
    expect((await post('kens-laptop')).status).toBe(400);
    expect(await records.collection(POOL_NODES).get('kens-laptop')).toBeUndefined();
    const ok = await post('box-a');
    expect(ok.status).toBe(200);
    expect(await records.collection(POOL_NODES).get('box-a')).toMatchObject({
      candidate: 'box-a',
      state: 'booting',
    });
  });
});

describe("a borrowed box's worker", () => {
  it('names the new release for its update unit only once it is idle, and only an image of ours', async () => {
    const file = join(root, 'next');
    let running = 1;
    const logs: string[] = [];
    const follow = () =>
      followRelease({
        records,
        release: RELEASE,
        running: () => running,
        file,
        log: (l) => logs.push(l),
      });
    expect(await follow()).toBe(false);
    const next = 'ghcr.io/mvp2o-ai/cuttingfloor:def456';
    await records.collection(POOL_RELEASE).put('current', { release: next, at: '' });
    // Still running a job: it finishes first.
    expect(await follow()).toBe(false);
    await expect(readFile(file, 'utf8')).rejects.toThrow();
    running = 0;
    expect(await follow()).toBe(true);
    expect(await readFile(file, 'utf8')).toBe(`${next}\n`);
    await rm(file);
    await records.collection(POOL_RELEASE).put('current', { release: 'evil.example/x:1', at: '' });
    expect(await follow()).toBe(false);
    await expect(readFile(file, 'utf8')).rejects.toThrow();
    expect(logs.at(-1)).toContain('not an image of ours');
  });
});

describe('cuttingfloor pool discover', () => {
  /** Two hcloud contexts, as on Ken's machine, with servers of every kind discover meets. */
  const server = (
    id: number,
    name: string,
    ip: string,
    more: { status?: string; labels?: Record<string, string>; zone?: string } = {},
  ) => ({
    id,
    name,
    status: more.status ?? 'running',
    labels: more.labels ?? {},
    server_type: { name: 'cpx42' },
    public_net: { ipv4: { ip } },
    location: { name: 'fsn1', network_zone: more.zone ?? 'eu-central' },
  });
  const servers: Record<string, unknown[]> = {
    shop: [
      server(1, 'api', '10.1.0.1'),
      server(2, 'cf-pool-ab12', '10.1.0.2', { labels: { 'cuttingfloor-pool': 'node' } }),
      server(3, 'quiet-1', '10.1.0.3'),
      server(4, 'off-1', '10.1.0.4', { status: 'off' }),
    ],
    other: [server(5, 'ash-1', '10.2.0.5', { zone: 'us-east' }), server(6, 'locked-1', '10.2.0.6')],
  };
  const calls: string[][] = [];
  const hcloud = async (args: string[]) => {
    calls.push(args);
    if (args[0] === 'context') return 'shop\nother\n';
    const context = args[1] as string;
    if (args[3] === 'list') return JSON.stringify(servers[context]);
    // Metrics, % of one core: the quiet box peaks at 150 (1.5 cores) over the week.
    const id = args.at(-1);
    const values =
      id === '3'
        ? [
            [1, '20'],
            [2, '150'],
            [3, '40'],
          ]
        : [[1, '10']];
    return JSON.stringify({ metrics: { step: 3024, time_series: { cpu: { values } } } });
  };
  const ssh: PoolDeps['ssh'] = async (target, script) => {
    if (target === 'root@10.2.0.6')
      throw new Error('ssh root@10.2.0.6: Permission denied (publickey)');
    if (!script.startsWith('SAMPLE='))
      throw new Error(`discover ran something not the probe on ${target}`);
    return PROBE;
  };

  it('ranks every running server it may borrow, skips the pool, the API node and stopped ones, and registers nothing', async () => {
    calls.length = 0;
    const d = {
      ...deps(ssh),
      hcloud,
      resolve: async (host: string) => (host === '127.0.0.1' ? ['10.1.0.1'] : ['10.3.0.9']),
    };
    const rows = await discover(d, { hosts: ['root@box.example'], sample: 5 });
    expect(d.lines).toEqual([
      'skipped api: the API node',
      'skipped cf-pool-ab12: a rented node of the pool',
      'skipped off-1: off',
    ]);
    expect(rows.map((r) => r.name)).toEqual(['box.example', 'quiet-1', 'ash-1', 'locked-1']);
    const quiet = rows.find((r) => r.name === 'quiet-1');
    // The week's p99 (1.5 cores) beats the 0.4 sample: 16 - 4 headroom - 2 * 1.5 = 9 CPUs, 2 slots.
    expect(quiet).toMatchObject({
      source: 'shop',
      zone: 'eu-central',
      far: false,
      ownerCpus: 1.5,
      candidate: { caps: { cpus: 9, slots: 2 }, takes: { sizes: ['short', 'long'] } },
      blockers: [],
    });
    expect(quiet?.ownerCpusFrom).toContain('Hetzner 7-day p99');
    // A host given by hand: the sample, and its zone unknown.
    expect(rows[0]).toMatchObject({
      source: 'host',
      ownerCpus: 0.4,
      zone: null,
      candidate: { caps: { cpus: 11, slots: 2 } },
    });
    // Far from the data: long work only, after nearer boxes.
    expect(rows.find((r) => r.name === 'ash-1')).toMatchObject({
      far: true,
      candidate: { priority: 20, takes: { sizes: ['long'] } },
    });
    // One it could not reach is listed, blocked, last.
    expect(rows.at(-1)).toMatchObject({ name: 'locked-1', candidate: null });
    expect(rows.at(-1)?.blockers[0]).toContain('Permission denied');
    // Nothing was written: no candidate, no node, and hcloud was only read.
    expect(await records.collection(POOL_CANDIDATES).find()).toHaveLength(0);
    expect(await records.collection(POOL_NODES).find()).toHaveLength(0);
    for (const args of calls)
      expect(['context list', 'server list', 'server metrics']).toContain(
        args
          .filter((a) => !a.startsWith('-') && !['shop', 'other'].includes(a))
          .slice(0, 2)
          .join(' '),
      );
    const table = discoverTable(rows);
    expect(table[0]).toMatch(/^name\s+source\s+zone/);
    expect(table[2]).toMatch(/^quiet-1\s+shop\s+eu-central\s+16\s+64\s+1\.5 \(p99\)\s+9/);
  });
});

describe('recommend', () => {
  it('leaves the owner twice their use and a quarter of the box, with a slot per 4 CPUs', () => {
    const facts = parseProbe(PROBE);
    expect(facts).toMatchObject({ cpus: 16, memoryGb: 64, availableGb: 60, busyCpus: 0.4 });
    const { candidate, blockers } = recommend(facts);
    expect(candidate.caps).toEqual({ cpus: 11, memoryGb: 40, slots: 2 });
    expect(blockers).toEqual([]);
    // The owner's known peak counts when it is more than the sample; far boxes take long work.
    const far = recommend(facts, { far: true, peakCpus: 3, peakMemoryGb: 10 });
    expect(far.candidate).toMatchObject({
      priority: 20,
      takes: { sizes: ['long'] },
      caps: { cpus: 6, memoryGb: 28, slots: 1 },
    });
    expect(recommend(facts, { peakCpus: 6 }).blockers).toEqual([
      'Caps of 0 CPUs leave no 4-CPU job slot',
    ]);
  });
});

// The box's own scripts, where they can run (Linux: /proc, GNU sed).
describe.skipIf(process.platform !== 'linux')('the box scripts', () => {
  const dir = new URL('../../../deploy/hetzner/pool/borrowed/', import.meta.url);

  it('probe.sh reads the box and changes nothing', async () => {
    const { stdout } = await run('sh', [new URL('probe.sh', dir).pathname], {
      env: { ...process.env, SAMPLE: '1' },
    });
    const facts = parseProbe(stdout);
    expect(facts.cpus).toBeGreaterThan(0);
    expect(facts.memoryGb).toBeGreaterThan(0);
    expect(facts.sampleSeconds).toBe(1);
  });

  it('update.sh runs only an image of our repository, and moves the node to it', async () => {
    const pool = await mkdtemp(join(tmpdir(), 'cf-pool-box-'));
    const bin = join(pool, 'bin');
    await mkdir(join(pool, 'release'));
    await mkdir(bin);
    // A docker that logs what it is asked.
    await writeFile(join(bin, 'docker'), `#!/bin/sh\necho "$@" >> ${join(pool, 'docker.log')}\n`);
    await chmod(join(bin, 'docker'), 0o755);
    await writeFile(join(pool, '.env'), `CUTTINGFLOOR_IMAGE=${RELEASE}\n`);
    await writeFile(join(pool, 'cuttingfloor.env'), `CUTTINGFLOOR_RELEASE=${RELEASE}\nX=1\n`);
    const update = (next: string) =>
      writeFile(join(pool, 'release', 'next'), `${next}\n`).then(() =>
        run('sh', [new URL('update.sh', dir).pathname], {
          env: { ...process.env, POOL_DIR: pool, PATH: `${bin}:${process.env.PATH}` },
        }),
      );
    await expect(update('docker.io/someone/else:latest')).rejects.toThrow();
    await expect(update('ghcr.io/mvp2o-ai/cuttingfloor:x; rm -rf /')).rejects.toThrow();
    await expect(readFile(join(pool, 'docker.log'), 'utf8')).rejects.toThrow();
    const next = 'ghcr.io/mvp2o-ai/cuttingfloor:def456';
    const { stdout } = await update(next);
    expect(stdout).toContain(`updating ${RELEASE} -> ${next}`);
    expect(await readFile(join(pool, 'docker.log'), 'utf8')).toBe(
      `compose version\npull ${next}\ncompose -p cuttingfloor-pool up -d\n`,
    );
    expect(await readFile(join(pool, '.env'), 'utf8')).toBe(`CUTTINGFLOOR_IMAGE=${next}\n`);
    expect(await readFile(join(pool, 'cuttingfloor.env'), 'utf8')).toBe(
      `CUTTINGFLOOR_RELEASE=${next}\nX=1\n`,
    );
    await rm(pool, { recursive: true, force: true });
  });

  it('update.sh uses the standalone docker-compose where Docker has no compose plugin', async () => {
    const pool = await mkdtemp(join(tmpdir(), 'cf-pool-box-'));
    const bin = join(pool, 'bin');
    await mkdir(join(pool, 'release'));
    await mkdir(bin);
    const log = join(pool, 'calls.log');
    // Docker without the plugin (`docker compose` fails), and docker-compose beside it.
    await writeFile(
      join(bin, 'docker'),
      `#!/bin/sh\n[ "$1" = compose ] && exit 1\necho "docker $@" >> ${log}\n`,
    );
    await writeFile(join(bin, 'docker-compose'), `#!/bin/sh\necho "docker-compose $@" >> ${log}\n`);
    await chmod(join(bin, 'docker'), 0o755);
    await chmod(join(bin, 'docker-compose'), 0o755);
    await writeFile(join(pool, '.env'), `CUTTINGFLOOR_IMAGE=${RELEASE}\n`);
    await writeFile(join(pool, 'cuttingfloor.env'), `CUTTINGFLOOR_RELEASE=${RELEASE}\n`);
    const next = 'ghcr.io/mvp2o-ai/cuttingfloor:def456';
    await writeFile(join(pool, 'release', 'next'), `${next}\n`);
    await run('sh', [new URL('update.sh', dir).pathname], {
      env: { ...process.env, POOL_DIR: pool, PATH: `${bin}:${process.env.PATH}` },
    });
    expect(await readFile(log, 'utf8')).toBe(
      `docker pull ${next}\ndocker-compose -p cuttingfloor-pool up -d\n`,
    );
    await rm(pool, { recursive: true, force: true });
  });
});
