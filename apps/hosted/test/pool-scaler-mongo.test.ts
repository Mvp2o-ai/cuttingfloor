import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MongoRecords } from '@cuttingfloor/core';
import { JOB_QUEUE, POOL_NODES, POOL_RELEASE } from '@cuttingfloor/jobs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PoolProvider, PoolServer } from '../src/pool/provider.ts';
import { poolRoutes } from '../src/pool/routes.ts';
import { Scaler } from '../src/pool/scaler.ts';
import { MONGO_TEST_TIMEOUT_MS, mongoReachable, TEST_MONGODB_URI, testDatabase } from './mongo.ts';

// The scaler on the MongoDB record store, as in production: two API nodes share one database,
// and only the one holding the `pool-scaler` lease starts render nodes; the env route's one
// answer holds there too.

const up = await mongoReachable();
vi.setConfig({ testTimeout: MONGO_TEST_TIMEOUT_MS, hookTimeout: MONGO_TEST_TIMEOUT_MS });
const RELEASE = 'ghcr.io/mvp2o-ai/cuttingfloor:abc123';

const tidy: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of tidy.splice(0).reverse()) await step();
});

/** A provider that keeps its servers in memory: what is made, by whom, with what user data. */
class MemoryProvider implements PoolProvider {
  readonly name = 'hetzner';
  servers: Array<PoolServer & { userData: string }> = [];
  async create(s: { name: string; type: string; userData: string }) {
    const server = {
      id: String(this.servers.length + 1),
      name: s.name,
      type: s.type,
      ip: '127.0.0.1',
      createdAt: new Date().toISOString(),
      userData: s.userData,
    };
    this.servers.push(server);
    return server;
  }
  async list() {
    return this.servers;
  }
  async delete(id: string) {
    this.servers = this.servers.filter((s) => s.id !== id);
  }
}

async function store(db: string): Promise<MongoRecords> {
  const records = new MongoRecords({ uri: TEST_MONGODB_URI, db, leaseMs: 3000 });
  await records.ready();
  tidy.push(() => records.close());
  return records;
}

describe.skipIf(!up)('the render pool scaler on MongoDB', () => {
  it('two API nodes: only the lease holder starts a node, and a node gets its env once', async () => {
    const db = testDatabase();
    tidy.push(async () => {
      const last = new MongoRecords({ uri: TEST_MONGODB_URI, db });
      await (await last.database()).dropDatabase();
      await last.close();
    });
    const a = await store(db);
    const b = await store(db);
    await a
      .collection(POOL_RELEASE)
      .put('current', { release: RELEASE, at: new Date().toISOString() });
    await a.collection(JOB_QUEUE).put('j_1', {
      owner: 'o_test',
      tool: 'export.video',
      lane: 'engine',
      short: false,
      state: 'queued',
      node: '',
      createdAt: new Date().toISOString(),
      attempt: 1,
    });
    const provider = new MemoryProvider();
    const scalers = [a, b].map(
      (records) =>
        new Scaler({
          records,
          provider,
          envUrl: 'http://127.0.0.1/pool/env',
          log: () => undefined,
        }),
    );
    for (const s of scalers) s.start();
    tidy.push(async () => {
      for (const s of scalers) await s.stop();
    });
    const end = Date.now() + 10_000;
    while (provider.servers.length === 0 && Date.now() < end)
      await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 500));
    expect(provider.servers).toHaveLength(1);
    const holder = await (await a.database())
      .collection('locks')
      .findOne({ _id: 'pool-scaler' as never });
    expect(holder).toBeTruthy();

    // The env route, served from the other API node's store.
    // The API node's own records user and bucket key beside the worker's: only the worker's go out.
    const route = poolRoutes({
      records: b,
      env: {
        CUTTINGFLOOR_RECORDS: 'mongo',
        CUTTINGFLOOR_MONGODB_USER: 'api_user_x',
        CUTTINGFLOOR_MONGODB_PASSWORD: 'api_password_x',
        CUTTINGFLOOR_S3_ACCESS_KEY_ID: 'api_s3_key_x',
        CUTTINGFLOOR_S3_SECRET_ACCESS_KEY: 'api_s3_secret_x',
        CUTTINGFLOOR_URL_SECRET: 'url_secret_x',
        CUTTINGFLOOR_WORKER_MONGODB_USER: 'worker_user_x',
        CUTTINGFLOOR_WORKER_MONGODB_PASSWORD: 'worker_password_x',
        CUTTINGFLOOR_WORKER_S3_ACCESS_KEY_ID: 'worker_s3_key_x',
        CUTTINGFLOOR_WORKER_S3_SECRET_ACCESS_KEY: 'worker_s3_secret_x',
      },
    });
    const http: Server = createServer((req, res) => {
      void route(req, res, new URL(req.url ?? '/', 'http://x')).then((done) => {
        if (!done) res.writeHead(404).end();
      });
    });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    tidy.push(() => new Promise((r) => http.close(() => r())));
    const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    const token = /Bearer ([\w-]+)/.exec(provider.servers[0]?.userData ?? '')?.[1] ?? '';
    const ask = () =>
      fetch(`${base}/pool/env`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
    const [first, second] = await Promise.all([ask(), ask()]);
    expect([first.status, second.status].sort()).toEqual([200, 403]);
    const ok = first.status === 200 ? first : second;
    const served = await ok.text();
    expect(served).toContain(`CUTTINGFLOOR_NODE=${provider.servers[0]?.name}`);
    for (const line of [
      'CUTTINGFLOOR_MONGODB_USER=worker_user_x',
      'CUTTINGFLOOR_MONGODB_PASSWORD=worker_password_x',
      'CUTTINGFLOOR_S3_ACCESS_KEY_ID=worker_s3_key_x',
      'CUTTINGFLOOR_S3_SECRET_ACCESS_KEY=worker_s3_secret_x',
    ])
      expect(served).toContain(line);
    expect(served).not.toMatch(/api_|url_secret_x|CUTTINGFLOOR_URL_SECRET/);
    expect(
      (await b.collection(POOL_NODES).get(provider.servers[0]?.name ?? ''))?.env_token_hash,
    ).toBe('');
  });
});
