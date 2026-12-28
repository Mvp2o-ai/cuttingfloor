import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsRecords } from '@cuttingfloor/core';
import {
  API_CANDIDATE,
  JOB_QUEUE,
  POOL_CANDIDATES,
  POOL_NODES,
  POOL_RELEASE,
  POOL_START_FAILURE,
  type QueueEntry,
  WORKER_ENV,
} from '@cuttingfloor/jobs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { HetznerProvider, POOL_LABEL } from '../src/pool/hetzner.ts';
import { missingWorkerKeys, poolRoutes } from '../src/pool/routes.ts';
import { hoursToday, POOL_ALERTS, Scaler, tokenHash } from '../src/pool/scaler.ts';

// The render pool's scaler against a fake Hetzner Cloud API served over HTTP (the live proof
// covers the real one), with the pool's records on the filesystem store and the pool's routes
// served over HTTP.

const RELEASE = 'ghcr.io/mvp2o-ai/cuttingfloor:abc123';
const T0 = Date.parse('2026-12-27T10:00:00Z');
const MIN = 60_000;

interface FakeServer {
  id: number;
  name: string;
  created: string;
  labels: Record<string, string>;
  server_type: { name: string };
  public_net: { ipv4: { ip: string } | null };
  user_data?: string;
}

/** Hetzner's API as far as the pool uses it, with one server that is not the pool's (prod). */
class FakeHetzner {
  servers: FakeServer[] = [];
  ips = [1, 2, 3].map((n) => ({
    id: 900 + n,
    ip: `10.0.0.${n}`,
    type: 'ipv4',
    assignee_id: null as number | null,
    labels: { [POOL_LABEL]: 'ip' } as Record<string, string>,
  }));
  /** Error code a type's create answers with. */
  refuse = new Map<string, string>();
  creates: Array<{ type: string; body: Record<string, unknown> }> = [];
  deletes: number[] = [];
  clock: () => number = () => T0;
  #next = 1000;
  #http: Server | undefined;
  url = '';

  constructor() {
    this.servers.push({
      id: 177194133,
      name: 'cuttingfloor-fsn1',
      created: '2026-11-23T00:00:00Z',
      labels: { app: 'cuttingfloor' },
      server_type: { name: 'cpx42' },
      public_net: { ipv4: { ip: '2.31.35.57' } },
    });
    this.ips.push({ id: 800, ip: '2.31.35.57', type: 'ipv4', assignee_id: 177194133, labels: {} });
  }

  async listen(): Promise<void> {
    this.#http = createServer((req, res) => void this.#serve(req, res));
    await new Promise<void>((r) => this.#http?.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.#http.address() as AddressInfo).port}/v1`;
  }

  async close(): Promise<void> {
    await new Promise((r) => this.#http?.close(r));
  }

  /** Makes a server directly, as if made elsewhere (by a scaler that died). */
  add(name: string, createdAt: number, labels = { [POOL_LABEL]: 'node' }): FakeServer {
    const server = {
      id: this.#next++,
      name,
      created: new Date(createdAt).toISOString(),
      labels,
      server_type: { name: 'cpx62' },
      public_net: { ipv4: { ip: '10.9.9.9' } },
    };
    this.servers.push(server);
    return server;
  }

  async #serve(req: IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://x');
    const send = (status: number, body: unknown) =>
      void res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.headers.authorization !== 'Bearer test-token')
      return send(401, { error: { code: 'unauthorized', message: 'bad token' } });
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const selector = url.searchParams.get('label_selector');
    const labelled = <T extends { labels: Record<string, string> }>(all: T[]) =>
      selector ? all.filter((x) => selector in x.labels) : all;
    const page = <T>(all: T[]) => {
      const n = Number(url.searchParams.get('page') ?? 1);
      const per = Number(url.searchParams.get('per_page') ?? 25);
      return {
        items: all.slice((n - 1) * per, n * per),
        meta: { pagination: { next_page: n * per < all.length ? n + 1 : null } },
      };
    };
    const id = /^\/v1\/servers\/(\d+)$/.exec(url.pathname)?.[1];
    if (req.method === 'GET' && url.pathname === '/v1/servers') {
      const { items, meta } = page(labelled(this.servers));
      return send(200, { servers: items, meta });
    }
    if (req.method === 'GET' && url.pathname === '/v1/primary_ips') {
      const { items, meta } = page(labelled(this.ips));
      return send(200, { primary_ips: items, meta });
    }
    if (req.method === 'POST' && url.pathname === '/v1/servers') {
      this.creates.push({ type: body.server_type, body });
      const refused = this.refuse.get(body.server_type);
      if (refused)
        return send(412, { error: { code: refused, message: `no ${body.server_type}` } });
      const ip = this.ips.find((i) => i.id === body.public_net.ipv4);
      if (!ip || ip.assignee_id !== null)
        return send(409, { error: { code: 'conflict', message: 'ip in use' } });
      const server: FakeServer = {
        id: this.#next++,
        name: body.name,
        created: new Date(this.clock()).toISOString(),
        labels: body.labels,
        server_type: { name: body.server_type },
        public_net: { ipv4: { ip: ip.ip } },
        user_data: body.user_data,
      };
      ip.assignee_id = server.id;
      this.servers.push(server);
      return send(201, { server });
    }
    if (id && req.method === 'GET') {
      const server = this.servers.find((s) => s.id === Number(id));
      return server ? send(200, { server }) : send(404, { error: { code: 'not_found' } });
    }
    if (id && req.method === 'DELETE') {
      const server = this.servers.find((s) => s.id === Number(id));
      if (!server) return send(404, { error: { code: 'not_found' } });
      this.deletes.push(server.id);
      this.servers = this.servers.filter((s) => s !== server);
      for (const ip of this.ips) if (ip.assignee_id === server.id) ip.assignee_id = null;
      return send(200, { action: { id: 1 } });
    }
    send(404, { error: { code: 'not_found' } });
  }
}

let hetzner: FakeHetzner;
let root: string;
let records: FsRecords;
let clock: number;
let alerts: Array<{ key: string; subject: string }>;
let scaler: Scaler;

const provider = () =>
  new HetznerProvider({
    token: 'test-token',
    sshKey: 'cuttingfloor-pool',
    location: 'fsn1',
    baseUrl: hetzner.url,
  });

function makeScaler(types?: { name: string; vcpus: number }[]): Scaler {
  return new Scaler({
    records,
    provider: provider(),
    envUrl: 'https://cuttingfloor.example/pool/env',
    alert: async (a) => void alerts.push({ key: a.key, subject: a.subject }),
    now: () => clock,
    log: () => undefined,
    ...(types ? { types } : {}),
  });
}

async function queue(n: number, short = false, state: QueueEntry['state'] = 'queued', node = '') {
  const q = records.collection(JOB_QUEUE);
  for (let i = 0; i < n; i++)
    await q.put(`j_${Math.random().toString(36).slice(2)}`, {
      owner: 'o_test',
      tool: 'export.video',
      lane: 'engine',
      short,
      state,
      node,
      createdAt: new Date(clock).toISOString(),
      attempt: 1,
    });
}

/** What a worker writes about itself on each heartbeat. */
async function heartbeat(name: string, running = 0, release = RELEASE) {
  const nodes = records.collection(POOL_NODES);
  const node = await nodes.get(name);
  await nodes.update(name, {
    set: {
      release,
      slots: 4,
      running,
      seen_at: new Date(clock).toISOString(),
      ...(node?.ready_at ? {} : { ready_at: new Date(clock).toISOString() }),
    },
  });
}

async function live() {
  return (await records.collection(POOL_NODES).find()).filter((e) => e.value.state !== 'gone');
}

beforeEach(async () => {
  hetzner = new FakeHetzner();
  await hetzner.listen();
  root = await mkdtemp(join(tmpdir(), 'cf-pool-'));
  records = new FsRecords(root);
  clock = T0;
  hetzner.clock = () => clock;
  alerts = [];
  await records
    .collection(POOL_RELEASE)
    .put('current', { release: RELEASE, at: new Date(T0).toISOString() });
  scaler = makeScaler();
});

afterEach(async () => {
  await hetzner.close();
  await rm(root, { recursive: true, force: true });
});

describe('starting render nodes', () => {
  it('starts one cpx62 for waiting long work, with a reserved address and no secret in its user data', async () => {
    await queue(2);
    await scaler.tick();
    const pool = hetzner.servers.filter((s) => POOL_LABEL in s.labels);
    expect(pool).toHaveLength(1);
    const [server] = pool;
    expect(server?.server_type.name).toBe('cpx62');
    expect(server?.public_net.ipv4?.ip).toBe('10.0.0.1');
    const body = hetzner.creates[0]?.body as Record<string, unknown>;
    expect(body.ssh_keys).toEqual(['cuttingfloor-pool']);
    expect(body.public_net).toMatchObject({ enable_ipv6: false, ipv4: 901 });
    const userData = server?.user_data ?? '';
    expect(userData).toContain(`docker pull "${RELEASE}"`);
    expect(userData).toContain('https://cuttingfloor.example/pool/env');
    expect(userData).not.toMatch(/\{\{|PASSWORD|SECRET|MONGODB/);
    // The record names the server, and holds only a hash of the token in the user data.
    const [entry] = await live();
    expect(entry?.id).toBe(server?.name);
    expect(entry?.value).toMatchObject({
      state: 'booting',
      provider_id: String(server?.id),
      ip: '10.0.0.1',
      release: RELEASE,
      type: 'cpx62',
    });
    const token = /Bearer ([\w-]+)/.exec(userData)?.[1] ?? '';
    expect(token.length).toBeGreaterThan(20);
    expect(entry?.value.env_token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(entry?.value)).not.toContain(token);
  });

  it('starts nothing for short work the API node has room for, nor with no release written, and counts booting slots', async () => {
    // The API node, as it writes itself at start: short work first, two at once.
    await records.collection(POOL_CANDIDATES).put(API_CANDIDATE.name, API_CANDIDATE.seed);
    await records.collection(POOL_NODES).put('cuttingfloor-fsn1', {
      candidate: API_CANDIDATE.name,
      state: 'ready',
      release: RELEASE,
      slots: 2,
      seen_at: new Date(clock).toISOString(),
    });
    await queue(2, true);
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(0);
    // Its record is the API node's own: not one of the scaler's, so never changed or deleted.
    expect(await records.collection(POOL_NODES).get('cuttingfloor-fsn1')).toMatchObject({
      state: 'ready',
    });
    await records.collection(JOB_QUEUE).clear();
    await queue(3);
    await records.collection(POOL_RELEASE).delete('current');
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(0);
    await records.collection(POOL_RELEASE).put('current', { release: RELEASE, at: '' });
    await scaler.tick();
    await scaler.tick();
    // 3 long jobs fit the 4 slots of the one booting node: a second tick starts no other.
    expect(hetzner.creates).toHaveLength(1);
  });

  it('scales on after a failed write of the rented candidate', async () => {
    const real = records.collection.bind(records);
    let failed = 0;
    records.collection = ((def: Parameters<typeof real>[0], ...rest: unknown[]) => {
      const c = (real as (...a: unknown[]) => ReturnType<typeof real>)(def, ...rest);
      if (def !== POOL_CANDIDATES || failed) return c;
      return Object.assign(Object.create(c), {
        insertOnce: () => {
          failed += 1;
          return Promise.reject(new Error('no primary'));
        },
      });
    }) as typeof records.collection;
    await queue(1);
    await expect(scaler.tick()).rejects.toThrow('no primary');
    expect(hetzner.creates).toHaveLength(0);
    await scaler.tick();
    expect(failed).toBe(1);
    expect(hetzner.creates).toHaveLength(1);
  });

  it('leaves a borrowed box alone: not counted in its caps, never deleted or changed', async () => {
    const nodes = records.collection(POOL_NODES);
    await records.collection(POOL_CANDIDATES).put('box', {
      kind: 'borrowed',
      priority: 10,
      enabled: true,
      takes: { lanes: ['engine'], sizes: ['long'] },
      caps: { cpus: 8, memoryGb: 24, slots: 1 },
      headroom: { cpus: 4, memoryGb: 16 },
    });
    // Booting with no server of the pool's provider, made long ago: a node of the scaler's
    // would be marked gone; and one ready, full.
    await nodes.put('box-booting', {
      candidate: 'box',
      state: 'booting',
      created_at: '2026-12-01T00:00:00Z',
    });
    await nodes.put('box-1', {
      candidate: 'box',
      state: 'ready',
      release: RELEASE,
      slots: 1,
      seen_at: new Date(clock).toISOString(),
      ready_at: new Date(clock).toISOString(),
      host: { cpus: 16, memoryGb: 63, otherCpus: 0.4, otherMemoryGb: 3.8, at: '' },
    });
    const before = await nodes.find();
    // 13 long jobs: the box has its one slot claimed, so 12 want servers: 3 of 4 slots.
    await queue(1, false, 'claimed', 'box-1');
    await queue(12);
    await scaler.tick();
    // The 3 servers at once are all rented ones: the box's records took none of them.
    expect(hetzner.creates).toHaveLength(3);
    for (const { id, value } of before) expect(await nodes.get(id)).toEqual(value);
    clock += 2 * 60 * MIN;
    await scaler.tick();
    expect(await nodes.get('box-booting')).toMatchObject({ state: 'booting' });
    expect((await nodes.get('box-1'))?.state).toBe('ready');
  });

  it('starts ceil(gap / slots) nodes, never more than 3 at once', async () => {
    await queue(9);
    await scaler.tick();
    expect((await live()).length).toBe(3);
    await queue(20);
    await scaler.tick();
    expect((await live()).length).toBe(3);
    expect(hetzner.creates).toHaveLength(3);
  });

  it('tries the next type when one is unavailable, and stops for an hour on the account limit', async () => {
    hetzner.refuse.set('cpx62', 'resource_unavailable');
    hetzner.refuse.set('ccx33', 'placement_error');
    await queue(1);
    await scaler.tick();
    expect(hetzner.creates.map((c) => c.type)).toEqual(['cpx62', 'ccx33', 'cpx52']);
    expect((await live())[0]?.value.type).toBe('cpx52');

    hetzner.refuse.set('cpx52', 'resource_limit_exceeded');
    hetzner.refuse.set('cpx62', 'resource_limit_exceeded');
    await queue(8);
    hetzner.creates = [];
    await scaler.tick();
    // The limit refuses every type: no other is tried, the record of the try is gone.
    expect(hetzner.creates.map((c) => c.type)).toEqual(['cpx62']);
    expect(alerts.map((a) => a.key)).toEqual(['limit-2026-12-27']);
    expect((await live()).length).toBe(1);
    clock += 30 * MIN;
    await heartbeat((await live())[0]?.id ?? '', 1);
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(1);
    clock += 31 * MIN;
    hetzner.refuse.clear();
    await heartbeat((await live())[0]?.id ?? '', 1);
    await scaler.tick();
    expect(hetzner.creates.length).toBeGreaterThan(1);
    // One alert a day for the limit.
    expect(alerts.filter((a) => a.key.startsWith('limit'))).toHaveLength(1);
  });

  it('waits 15 minutes after any other failed start, alerts once a day, and tells the API nodes', async () => {
    const failure = () => records.collection(POOL_START_FAILURE).get('current');
    // Every reserved address taken (lost, or held by servers made elsewhere).
    for (const ip of hetzner.ips) ip.assignee_id ??= 1;
    await queue(1);
    await scaler.tick();
    expect(await failure()).toMatchObject({
      code: 'address',
      until: new Date(T0 + 15 * MIN).toISOString(),
    });
    expect(alerts.map((a) => a.key)).toEqual(['start-address-2026-12-27']);
    for (const ip of hetzner.ips) if (ip.assignee_id === 1) ip.assignee_id = null;
    // The provider's API fails: no other try until the wait is over.
    hetzner.refuse.set('cpx62', 'server_error');
    clock += 14 * MIN;
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(0);
    clock += 2 * MIN;
    await scaler.tick();
    expect(hetzner.creates.map((c) => c.type)).toEqual(['cpx62']);
    expect(await failure()).toMatchObject({
      code: 'other',
      until: new Date(T0 + 31 * MIN).toISOString(),
    });
    clock += 16 * MIN;
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(2);
    expect(alerts.map((a) => a.key)).toEqual([
      'start-address-2026-12-27',
      'start-other-2026-12-27',
    ]);
    hetzner.refuse.clear();
    clock += 16 * MIN;
    await scaler.tick();
    expect((await live()).map((e) => e.value.state)).toEqual(['booting']);
    // A record for each of the three failed tries and the node: none for the ticks between.
    expect((await records.collection(POOL_NODES).find()).length).toBe(4);
  });

  it('stops at 36 node-hours a day, and alerts at 50% and 100% once each', async () => {
    const nodes = records.collection(POOL_NODES);
    // 35 hours today on servers already deleted.
    for (let i = 0; i < 5; i++)
      await nodes.put(`cf-pool-old${i}`, {
        provider: 'hetzner',
        provider_id: String(i + 1),
        type: 'cpx62',
        created_at: '2026-12-27T00:00:00Z',
        deleted_at: '2026-12-27T07:00:00Z',
        state: 'gone',
      });
    expect(
      hoursToday(
        (await nodes.find()).map((e) => e.value),
        clock,
      ),
    ).toBe(35);
    await queue(12);
    await scaler.tick();
    expect((await live()).length).toBe(1);
    expect(alerts.map((a) => a.key)).toEqual(['hours-50-2026-12-27']);
    await scaler.tick();
    expect(alerts.map((a) => a.key)).toEqual(['hours-50-2026-12-27', 'hours-100-2026-12-27']);
    expect((await live()).length).toBe(1);
    await scaler.tick();
    expect(alerts).toHaveLength(2);
    expect((await records.collection(POOL_ALERTS).find()).length).toBe(2);

    // At the cap the node takes no more work but finishes what it runs.
    const [node] = await live();
    const name = node?.id ?? '';
    clock = T0 + 30 * MIN;
    await heartbeat(name, 1);
    await scaler.tick();
    expect((await records.collection(POOL_NODES).get(name))?.state).toBe('draining');
    expect(hetzner.servers.some((s) => s.name === name)).toBe(true);
    // 39 hours with its own: it would start the 40th, so it goes, running or not, and says so.
    await nodes.put('cf-pool-old5', {
      provider: 'hetzner',
      provider_id: '6',
      type: 'cpx62',
      created_at: '2026-12-27T07:00:00Z',
      deleted_at: '2026-12-27T09:30:00Z',
      state: 'gone',
    });
    clock = T0 + 56 * MIN;
    await heartbeat(name, 1);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(false);
    expect(alerts.map((a) => a.key)).toContain(`cut-${name}`);
  });
});

describe('a node through its life', () => {
  async function started(): Promise<string> {
    await queue(1);
    await scaler.tick();
    const [entry] = await live();
    await records.collection(JOB_QUEUE).clear();
    return entry?.id ?? '';
  }

  it('turns ready on its first heartbeat, and is deleted idle in the last 5 minutes of its hour', async () => {
    const name = await started();
    clock += 3 * MIN;
    await heartbeat(name);
    await scaler.tick();
    expect((await records.collection(POOL_NODES).get(name))?.state).toBe('ready');
    clock = T0 + 54 * MIN;
    await heartbeat(name);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(true);
    clock = T0 + 56 * MIN;
    await heartbeat(name);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(false);
    expect(await records.collection(POOL_NODES).get(name)).toMatchObject({
      state: 'gone',
      deleted_at: new Date(clock).toISOString(),
    });
    // Its address is free for the next node.
    expect(
      hetzner.ips.filter((i) => POOL_LABEL in i.labels).every((i) => i.assignee_id === null),
    ).toBe(true);
  });

  it('keeps a node that runs a job past its hour, and one whose queue still has work for it', async () => {
    const name = await started();
    clock = T0 + 57 * MIN;
    await heartbeat(name, 1);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(true);
    await heartbeat(name, 0);
    await queue(1);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(true);
    // Still not taken in the hour's last minute: it can't take it (another owner's limit).
    clock = T0 + 59.5 * MIN;
    await heartbeat(name, 0);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(false);
  });

  it('drains a node of an older release: kept while it runs, deleted once idle', async () => {
    const name = await started();
    clock += 3 * MIN;
    await heartbeat(name, 2);
    await scaler.tick();
    await records.collection(POOL_RELEASE).put('current', { release: `${RELEASE}-next`, at: '' });
    await scaler.tick();
    expect((await records.collection(POOL_NODES).get(name))?.state).toBe('draining');
    expect(hetzner.servers.some((s) => s.name === name)).toBe(true);
    clock += MIN;
    await heartbeat(name, 0);
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(false);
  });

  it('starts no node for the jobs a draining node still runs (a deploy during a pool job)', async () => {
    const name = await started();
    clock += 3 * MIN;
    await queue(2, false, 'claimed', name);
    await heartbeat(name, 2);
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(1);
    await records.collection(POOL_RELEASE).put('current', { release: `${RELEASE}-next`, at: '' });
    await scaler.tick();
    await scaler.tick();
    expect((await records.collection(POOL_NODES).get(name))?.state).toBe('draining');
    // Nothing waits: the two jobs finish where they run, so no new server is made.
    expect(hetzner.creates).toHaveLength(1);
    // Work that does wait starts a node on the new release.
    await queue(1);
    await scaler.tick();
    expect(hetzner.creates).toHaveLength(2);
    expect((await live()).find((e) => e.id !== name)?.value.release).toBe(`${RELEASE}-next`);
  });

  it('deletes a node silent for 5 minutes, and one not ready 15 minutes after it was made', async () => {
    const name = await started();
    clock += 2 * MIN;
    await heartbeat(name, 1);
    await scaler.tick();
    clock += 4 * MIN;
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(true);
    clock += 2 * MIN;
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === name)).toBe(false);

    const slow = await started();
    clock += 14 * MIN;
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === slow)).toBe(true);
    clock += 2 * MIN;
    await scaler.tick();
    expect(hetzner.servers.some((s) => s.name === slow)).toBe(false);
    expect(alerts.map((a) => a.key)).toContain('boot-2026-12-27');
  });

  it('deletes a pool server no record names after 10 minutes, and never a server without the label', async () => {
    const orphan = hetzner.add('cf-pool-dead', T0);
    clock = T0 + 9 * MIN;
    await scaler.tick();
    expect(hetzner.servers).toContain(orphan);
    clock = T0 + 11 * MIN;
    await scaler.tick();
    expect(hetzner.servers).not.toContain(orphan);
    expect(hetzner.deletes).toEqual([orphan.id]);
    // Prod is never listed, and asking to delete it by id is refused before any DELETE.
    expect(hetzner.servers.some((s) => s.name === 'cuttingfloor-fsn1')).toBe(true);
    await expect(provider().delete('177194133')).rejects.toThrow(/not a pool server/);
    expect(hetzner.deletes).toEqual([orphan.id]);
    expect((await provider().list()).map((s) => s.name)).not.toContain('cuttingfloor-fsn1');
  });
});

describe('the day’s hours', () => {
  it('counts each started hour on the UTC day it starts', () => {
    const node = (from: string, to?: string) => ({
      provider_id: '1',
      created_at: from,
      ...(to ? { deleted_at: to } : {}),
    });
    const at = Date.parse('2026-12-27T12:00:00Z');
    expect(hoursToday([node('2026-12-27T11:00:00Z', '2026-12-27T11:05:00Z')], at)).toBe(1);
    expect(hoursToday([node('2026-12-27T09:30:00Z', '2026-12-27T11:30:00.001Z')], at)).toBe(3);
    // Made at 22:30 yesterday: its hours from 23:30 count yesterday, 00:30 on count today.
    expect(hoursToday([node('2026-12-26T22:30:00Z', '2026-12-27T02:00:00Z')], at)).toBe(2);
    expect(hoursToday([node('2026-12-27T11:30:00Z')], at)).toBe(1);
    expect(hoursToday([{ created_at: '2026-12-27T11:00:00Z' }], at)).toBe(0);
  });
});

describe('the pool routes over HTTP', () => {
  let http: Server;
  let base: string;
  // The API node's own env: its sources for WORKER_ENV, and beside them its own records user,
  // bucket key and link-signing key, which no node is ever given.
  const env: Record<string, string> = {
    ...Object.fromEntries(Object.values(WORKER_ENV).map((from) => [from, `value-of-${from}`])),
    CUTTINGFLOOR_MONGODB_USER: 'api_user_x',
    CUTTINGFLOOR_MONGODB_PASSWORD: 'api_password_x',
    CUTTINGFLOOR_MONGODB_URI: 'mongodb+srv://api_user_x:api_password_x@h/',
    CUTTINGFLOOR_S3_ACCESS_KEY_ID: 'api_s3_key_x',
    CUTTINGFLOOR_S3_SECRET_ACCESS_KEY: 'api_s3_secret_x',
    CUTTINGFLOOR_URL_SECRET: 'url_secret_x',
    STRIPE_SECRET_KEY: 'sk_live_x',
    WORKOS_API_KEY: 'workos_x',
    CUTTINGFLOOR_KEY_SECRET: 'key_x',
    CUTTINGFLOOR_POOL_HCLOUD_TOKEN: 'hcloud_x',
    KAZI_CREDITS_KEY: 'kazi_x',
    PADDLE_API_KEY: 'paddle_x',
    RESEND_API_KEY: 're_x',
    CUTTINGFLOOR_PARTNER_KEYS: 'p=x',
  };

  beforeEach(async () => {
    const route = poolRoutes({ records, env, now: () => clock });
    http = createServer((req, res) => {
      void route(req, res, new URL(req.url ?? '/', 'http://x')).then((done) => {
        if (!done) res.writeHead(404).end();
      });
    });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((r) => http.close(r));
  });

  async function booted(): Promise<{ name: string; token: string; ip: string }> {
    await queue(1);
    await scaler.tick();
    const server = hetzner.servers.find((s) => POOL_LABEL in s.labels);
    const token = /Bearer ([\w-]+)/.exec(server?.user_data ?? '')?.[1] ?? '';
    return { name: server?.name ?? '', token, ip: server?.public_net.ipv4?.ip ?? '' };
  }

  const fetchEnv = (token: string, from: string) =>
    fetch(`${base}/pool/env`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': `6.6.6.6, ${from}` },
    });

  it('answers a booting node once, from its own address, with WORKER_ENV and its own settings only', async () => {
    const { name, token, ip } = await booted();
    expect((await fetchEnv(token, '10.0.0.9')).status).toBe(403);
    expect((await fetchEnv('x'.repeat(43), ip)).status).toBe(403);
    const res = await fetchEnv(token, ip);
    expect(res.status).toBe(200);
    const text = await res.text();
    const got = Object.fromEntries(
      text
        .trim()
        .split('\n')
        .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
    );
    expect(Object.keys(got).sort()).toEqual(
      [
        ...Object.keys(WORKER_ENV),
        'CUTTINGFLOOR_NODE',
        'CUTTINGFLOOR_RELEASE',
        'CUTTINGFLOOR_POOL_ROLE',
        'CUTTINGFLOOR_POOL_SLOTS',
        'CUTTINGFLOOR_MAX_JOBS',
      ].sort(),
    );
    expect(got).toMatchObject({
      CUTTINGFLOOR_NODE: name,
      CUTTINGFLOOR_RELEASE: RELEASE,
      CUTTINGFLOOR_POOL_ROLE: 'node',
      CUTTINGFLOOR_POOL_SLOTS: '4',
      CUTTINGFLOOR_MAX_JOBS: '4',
      // The worker's own user and bucket key, under the names a server reads.
      CUTTINGFLOOR_MONGODB_USER: 'value-of-CUTTINGFLOOR_WORKER_MONGODB_USER',
      CUTTINGFLOOR_MONGODB_PASSWORD: 'value-of-CUTTINGFLOOR_WORKER_MONGODB_PASSWORD',
      CUTTINGFLOOR_S3_ACCESS_KEY_ID: 'value-of-CUTTINGFLOOR_WORKER_S3_ACCESS_KEY_ID',
      CUTTINGFLOOR_S3_SECRET_ACCESS_KEY: 'value-of-CUTTINGFLOOR_WORKER_S3_SECRET_ACCESS_KEY',
    });
    expect(got.CUTTINGFLOOR_URL_SECRET).toBeUndefined();
    for (const secret of [
      'api_user_x',
      'api_password_x',
      'api_s3_key_x',
      'api_s3_secret_x',
      'url_secret_x',
      'sk_live_x',
      'workos_x',
      'key_x',
      'hcloud_x',
      'kazi_x',
      'paddle_x',
      're_x',
      'p=x',
    ])
      expect(text).not.toContain(secret);
    // Once only.
    expect((await fetchEnv(token, ip)).status).toBe(403);
    expect((await records.collection(POOL_NODES).get(name))?.env_token_hash).toBe('');
  });

  it("gives no node an environment while this server lacks the worker's own keys", async () => {
    const { token, ip } = await booted();
    const { CUTTINGFLOOR_WORKER_S3_SECRET_ACCESS_KEY: _gone, ...without } = env;
    const route = poolRoutes({ records, env: without, now: () => clock });
    const bare = createServer((req, res) => {
      void route(req, res, new URL(req.url ?? '/', 'http://x'));
    });
    await new Promise<void>((r) => bare.listen(0, '127.0.0.1', r));
    const res = await fetch(`http://127.0.0.1:${(bare.address() as AddressInfo).port}/pool/env`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': ip },
    });
    await new Promise((r) => bare.close(r));
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(text).toContain('CUTTINGFLOOR_WORKER_S3_SECRET_ACCESS_KEY');
    expect(text).not.toMatch(/api_|value-of-/);
    // The token is left for when the keys are there: the node's next try gets its environment.
    expect((await fetchEnv(token, ip)).status).toBe(200);
  });

  it('names the worker keys a server lacks, which keep an API node with a pool token from starting', () => {
    expect(missingWorkerKeys(env)).toEqual([]);
    expect(
      missingWorkerKeys({
        ...env,
        CUTTINGFLOOR_WORKER_MONGODB_PASSWORD: '',
        CUTTINGFLOOR_WORKER_S3_ACCESS_KEY_ID: undefined,
      }),
    ).toEqual(['CUTTINGFLOOR_WORKER_MONGODB_PASSWORD', 'CUTTINGFLOOR_WORKER_S3_ACCESS_KEY_ID']);
    // This server's own keys are no stand-in for them.
    expect(
      missingWorkerKeys({ CUTTINGFLOOR_MONGODB_USER: 'u', CUTTINGFLOOR_S3_ACCESS_KEY_ID: 'k' }),
    ).toHaveLength(4);
  });

  it('refuses the token 15 minutes after the node was made', async () => {
    const { token, ip } = await booted();
    clock += 15 * MIN + 1;
    expect((await fetchEnv(token, ip)).status).toBe(403);
  });

  it("answers a registered box with its candidate's slots and limits", async () => {
    await records.collection(POOL_CANDIDATES).put('box', {
      kind: 'borrowed',
      priority: 10,
      enabled: true,
      takes: { lanes: ['engine'], sizes: ['long'] },
      caps: { cpus: 8, memoryGb: 24, slots: 2 },
      headroom: { cpus: 4, memoryGb: 16 },
    });
    const token = 't'.repeat(43);
    // As registration writes it: no provider and no type, booting, its address and a token.
    await records.collection(POOL_NODES).put('box-1', {
      candidate: 'box',
      state: 'booting',
      ip: '10.0.0.7',
      created_at: new Date(clock).toISOString(),
      env_token_hash: tokenHash(token),
    });
    const res = await fetchEnv(token, '10.0.0.7');
    expect(res.status).toBe(200);
    const lines = (await res.text()).trim().split('\n');
    expect(lines).toEqual(
      expect.arrayContaining([
        'CUTTINGFLOOR_NODE=box-1',
        'CUTTINGFLOOR_POOL_SLOTS=2',
        'CUTTINGFLOOR_MAX_JOBS=2',
        'CUTTINGFLOOR_POOL_CPUS=8',
        'CUTTINGFLOOR_POOL_MEMORY=24g',
      ]),
    );
    // A booting box is not the scaler's: a tick leaves it as it was.
    await scaler.tick();
    expect((await records.collection(POOL_NODES).get('box-1'))?.state).toBe('booting');
  });

  it('GET /healthz/pool shows the nodes, the day’s hours and the queue, without addresses', async () => {
    const { name } = await booted();
    await queue(2, true);
    const res = await fetch(`${base}/healthz/pool`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      release: RELEASE,
      hours_today: 1,
      hours_cap: 36,
      nodes_cap: 3,
      queue: { queued: 3, queued_long: 1, claimed: 0, oldest_queued_seconds: 0 },
      nodes: [
        {
          name,
          candidate: 'rented',
          takes_work: false,
          type: 'cpx62',
          state: 'booting',
          release: RELEASE,
        },
      ],
      candidates: [{ name: 'rented', kind: 'rented', priority: 100, enabled: true }],
    });
    expect(JSON.stringify(body)).not.toMatch(/10\.0\.0\.|o_test/);
  });
});

describe('the boot files', () => {
  it('the node compose runs render-worker with no health check of the image, beside its own launcher', async () => {
    const compose = await readFile(
      new URL('../../../deploy/hetzner/pool/compose.yaml', import.meta.url),
      'utf8',
    );
    expect(compose).toContain('command: ["cuttingfloor", "render-worker"]');
    expect(compose).toContain('healthcheck: { disable: true }');
    expect(compose).toContain('command: ["cuttingfloor", "motion-launcher"]');
    expect(compose).not.toMatch(/^\s+ports:/m);
  });

  it('the user data a node is made with is cloud-config whose every command cloud-init can run', async () => {
    await queue(1);
    await scaler.tick();
    const userData = hetzner.servers.find((s) => POOL_LABEL in s.labels)?.user_data ?? '';
    expect(userData.startsWith('#cloud-config\n')).toBe(true);
    // As cloud-init reads it: a runcmd item that YAML turns into a mapping (an unquoted ": ")
    // fails the whole list ("Unable to shellify type 'dict'"), so no command runs.
    const doc = parse(userData) as { runcmd: unknown[]; write_files: unknown[] };
    expect(doc.runcmd.length).toBeGreaterThan(10);
    for (const item of doc.runcmd) {
      const ok =
        typeof item === 'string' ||
        (Array.isArray(item) && item.every((part) => typeof part === 'string'));
      expect(ok, `runcmd item ${JSON.stringify(item)}`).toBe(true);
    }
    const fetchEnv = doc.runcmd.find((c) => typeof c === 'string' && c.includes('/pool/env'));
    expect(fetchEnv).toContain('-H "authorization: Bearer ');
    expect(fetchEnv).toContain('https://cuttingfloor.example/pool/env');
    expect(doc.write_files).toEqual([
      { path: '/etc/docker/daemon.json', content: '{"max-concurrent-downloads": 16}' },
    ]);
  });
});
