import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import {
  JOB_QUEUE,
  type Job,
  POOL_CANDIDATES,
  POOL_NODES,
  WAITING_FOR_NODE,
} from '@cuttingfloor/jobs';
import { createServer, Runtime, type RuntimeConfig } from '@cuttingfloor/server';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it } from 'vitest';
import { toolDeps } from '../src/http.ts';
import { RENTED_CANDIDATE } from '../src/pool/scaler.ts';
import { poolReplay } from '../src/pool-replay.ts';

// The render pool end to end, through the SDK client: an API node takes the call and queues the
// export; a render node on the same records claims it, makes the tool call again with the
// tools a request gets, and runs it; the API node answers job.get with the result. No engine is
// needed: export.timeline writes its file in JS.

const OWNER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ42';
const SEQ = { width: 1280, height: 720, fps: { num: 25, den: 1 } };
const cleanup: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step();
});

async function until(ok: () => Promise<boolean>, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await ok())) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function server(dataDir: string, node: string, role: 'api' | 'node'): Promise<Runtime> {
  const config: RuntimeConfig = {
    dataDir,
    mode: 'hosted',
    publicUrl: 'http://127.0.0.1:8787',
    mediaRoots: [],
    exportsDir: null,
    maxJobs: 2,
    outputUrlTtlMs: 3_600_000,
    maxDownloadBytes: 1024 ** 2,
    allowPrivateUrls: false,
    inlineMaxBytes: 1024,
    motionUrl: null,
    node,
    urlSecret: Buffer.alloc(32, 7).toString('base64'),
    pool: { role, release: 'r1', slots: 1 },
  };
  const runtime = new Runtime(config);
  await runtime.start({ sweep: false });
  runtime.replay = poolReplay(
    toolDeps({ runtime, credentials: new LocalCredentialStore({}, false) }),
  );
  cleanup.push(async () => {
    runtime.stop();
    await runtime.close();
  });
  return runtime;
}

describe('the render pool', () => {
  it('runs an export the API node queued on a render node, made again from its call', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cf-render-pool-'));
    cleanup.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const data = join(dir, 'data');
    const api = await server(data, 'api-1', 'api');
    await api.jobs.startPool();
    const mcp = createServer({
      runtime: api,
      credentials: new LocalCredentialStore({}, false),
      owner: () => OWNER,
    });
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
    await mcp.connect(serverSide);
    const client = new Client({ name: 'pool', version: '0.0.0' });
    await client.connect(clientSide);
    const call = async (name: string, args: Record<string, unknown>) =>
      (await client.callTool({ name, arguments: args })) as {
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
      };

    const made = await call('timeline.create', { name: 'Cut', sequence: SEQ });
    const timeline = made.structuredContent?.timeline_id as string;
    const started = await call('export.timeline', { timeline_id: timeline, format: 'otio' });
    const jobId = started.structuredContent?.job_id as string;
    const queue = api.ws.records.collection(JOB_QUEUE);
    // The API node keeps the call with the job and leaves it to the pool.
    await until(async () => (await queue.get(jobId))?.state === 'queued');
    const queued = (await api.jobs.store.get(jobId, OWNER)) as Job;
    expect(queued.call).toMatchObject({
      tool: 'export.timeline',
      args: { timeline_id: timeline, format: 'otio' },
    });
    expect(queued.node).toBeUndefined();

    await api.ws.records
      .collection(POOL_CANDIDATES)
      .put(RENTED_CANDIDATE.name, RENTED_CANDIDATE.seed);
    await api.ws.records
      .collection(POOL_NODES)
      .put('node-1', { provider: 'test', candidate: RENTED_CANDIDATE.name, state: 'ready' });
    const node = await server(data, 'node-1', 'node');
    await node.jobs.startPool();
    await until(async () => (await api.jobs.store.get(jobId, OWNER))?.status === 'completed');
    const done = (await api.jobs.store.get(jobId, OWNER)) as Job;
    expect(done.node).toBe('node-1');
    expect(done.result?.isError).toBeFalsy();

    // The client reads it from the API node as from any job.
    const got = await call('job.get', { job_id: jobId });
    expect(got.isError).toBeFalsy();
    expect(got.structuredContent).toMatchObject({ status: 'completed' });
    expect(JSON.stringify(got.structuredContent)).toContain('.otio');
    await until(async () => (await queue.get(jobId)) === undefined);
    await client.close();
  });

  it('runs a still on the API node at once when no render node is up', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cf-render-pool-'));
    cleanup.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const api = await server(join(dir, 'data'), 'api-1', 'api');
    await api.jobs.startPool();
    const mcp = createServer({
      runtime: api,
      credentials: new LocalCredentialStore({}, false),
      owner: () => OWNER,
    });
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
    await mcp.connect(serverSide);
    const client = new Client({ name: 'pool', version: '0.0.0' });
    await client.connect(clientSide);
    const started = (await client.callTool({
      name: 'create.still',
      arguments: { html: '<h1>Title</h1>', width: 640, height: 360 },
    })) as { structuredContent?: Record<string, unknown> };
    const jobId = started.structuredContent?.job_id as string;
    expect(jobId).toBeTruthy();
    // Short work: it never waits for a render server (this server has no sandbox, so it fails
    // here, which is enough to show where it ran).
    await until(async () => (await api.jobs.store.get(jobId, OWNER))?.status === 'completed');
    const done = (await api.jobs.store.get(jobId, OWNER)) as Job;
    expect(done.statusMessage).not.toBe(WAITING_FOR_NODE);
    expect(done.node ?? 'api-1').toBe('api-1');
    await client.close();
  });
});
