import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { Runtime } from '@cuttingfloor/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpServer } from '../src/http.ts';

// A file named in any script downloads under that name from the server's own link: a header
// holds only Latin-1, so the name goes as UTF-8 beside an ASCII stand-in.

describe('a download named in any script', () => {
  let dir: string;
  let runtime: Runtime;
  let http: Server;
  let client: Client;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cf-download-names-'));
    runtime = new Runtime({
      dataDir: join(dir, 'data'),
      mode: 'local',
      publicUrl: 'http://127.0.0.1:0',
      mediaRoots: [],
      exportsDir: join(dir, 'exports'),
      maxJobs: 1,
      outputUrlTtlMs: 3_600_000,
      maxDownloadBytes: 1024 ** 2,
      allowPrivateUrls: true,
      inlineMaxBytes: 1024,
      motionUrl: null,
    });
    await runtime.start({ sweep: false });
    http = createHttpServer({ runtime, credentials: new LocalCredentialStore({}, false) });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    (runtime.config as { publicUrl: string }).publicUrl = base;
    client = new Client({ name: 'download-names', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  });

  afterAll(async () => {
    await client?.close();
    http?.closeAllConnections();
    await new Promise((r) => http?.close(r));
    await runtime?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      content: unknown;
    };
    if (r.isError) throw new Error(`${name}: ${JSON.stringify(r.content)}`);
    return r.structuredContent ?? {};
  };

  it('serves GET and HEAD with the name as UTF-8', async () => {
    const { timeline_id } = await call('timeline.create', {
      name: 'رسائل عثمان',
      sequence: { width: 1280, height: 720, fps: { num: 25, den: 1 } },
    });
    const filename = 'رسائل عثمان – المسودة';
    const { job_id } = await call('export.timeline', { timeline_id, format: 'otio', filename });
    const job = await call('job.get', { job_id, wait_seconds: 30 });
    expect(job.status).toBe('completed');
    const { url } = job.result as { url: string };
    const want = `attachment; filename="${filename.replace(/[^\x20-\x7e]/g, '_')}.otio"; filename*=UTF-8''${encodeURIComponent(`${filename}.otio`)}`;
    const head = await fetch(url, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-disposition')).toBe(want);
    const file = await fetch(url);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-disposition')).toBe(want);
    expect(JSON.parse(await file.text())).toMatchObject({ name: 'رسائل عثمان' });
  });
});
