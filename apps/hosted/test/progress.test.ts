import { mkdtemp } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// progress.start and progress.set end to end over HTTP as an app calls them: the tools
// (POST /v1/progress.*), then the feed the start links to, followed through updates by ETag.

const { LocalCredentialStore } = await import('@cuttingfloor/credentials');
const { Runtime } = await import('@cuttingfloor/server');
const { createHttpServer } = await import('../src/http.ts');
const { ScriptKeys } = await import('../src/keys.ts');

const USER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ18';
const OTHER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ19';
let base: string;
let server: Server;
let key: string;
let otherKey: string;

type Rec = Record<string, unknown>;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cf-progress-'));
  const runtime = new Runtime({
    dataDir: join(dir, 'data'),
    mode: 'hosted',
    publicUrl: 'http://127.0.0.1:0',
    mediaRoots: [],
    exportsDir: null,
    maxJobs: 2,
    outputUrlTtlMs: 3_600_000,
    maxDownloadBytes: 1024 ** 3,
    allowPrivateUrls: false,
    inlineMaxBytes: 1024,
    motionUrl: null,
  });
  await runtime.start({ sweep: false });
  const keys = new ScriptKeys(runtime.ws);
  key = (await keys.create(USER, 'progress test')).key;
  otherKey = (await keys.create(OTHER, 'progress test')).key;
  server = createHttpServer({
    runtime,
    credentials: new LocalCredentialStore({}, false),
    scriptKeys: keys,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  (runtime.config as { publicUrl: string }).publicUrl = base;
});

afterAll(() => server?.close());

async function call(name: string, args: Rec, as = key): Promise<{ status: number; body: Rec }> {
  const r = await fetch(`${base}/v1/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${as}` },
    body: JSON.stringify(args),
  });
  return { status: r.status, body: (await r.json()) as Rec };
}

describe('progress', () => {
  it('starts a meter whose feed follows each update until it ends at 100', async () => {
    const start = await call('progress.start', { title: 'Your song', message: 'Laying drums' });
    expect(start.status).toBe(200);
    const id = start.body.progress_id as string;
    expect(id).toMatch(/^pg_[A-Za-z0-9_-]{32}$/);
    expect(start.body).toMatchObject({
      title: 'Your song',
      message: 'Laying drums',
      percent: 0,
      done: false,
    });
    const feedUrl = (start.body.feed as { url: string }).url;
    expect(feedUrl).toBe(`${base}/v1/progress.feed/${id}`);

    const first = await fetch(feedUrl);
    expect(first.status).toBe(200);
    const etag = first.headers.get('etag') as string;
    // A view in a host's sandbox is another origin: it can read the ETag only when exposed.
    expect(first.headers.get('access-control-expose-headers')).toContain('etag');
    expect(await first.json()).toMatchObject({
      version: 1,
      progress_id: id,
      percent: 0,
      message: 'Laying drums',
    });

    // Nothing new: 304 with no body.
    expect((await fetch(feedUrl, { headers: { 'if-none-match': etag } })).status).toBe(304);

    // An update moves the feed before its call returns.
    const set = await call('progress.set', {
      progress_id: id,
      message: 'Adding bass',
      percent: 40,
    });
    expect(set.body).toMatchObject({
      progress_id: id,
      percent: 40,
      done: false,
      title: 'Your song',
    });
    const moved = await fetch(feedUrl, { headers: { 'if-none-match': etag } });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({ percent: 40, message: 'Adding bass', done: false });

    const end = await call('progress.set', { progress_id: id, message: 'Mixed', percent: 100 });
    expect(end.body.done).toBe(true);
    expect(await (await fetch(feedUrl)).json()).toMatchObject({ percent: 100, done: true });
  });

  it("answers someone else's meter as missing and refuses a percent past 100", async () => {
    const start = await call('progress.start', { message: 'Cutting', percent: 10 });
    const id = start.body.progress_id as string;
    const theirs = await call(
      'progress.set',
      { progress_id: id, message: 'x', percent: 50 },
      otherKey,
    );
    expect(theirs.status).toBe(404);
    expect(theirs.body.code).toBe('not_found');
    const over = await call('progress.set', { progress_id: id, message: 'x', percent: 120 });
    expect(over.status).toBe(400);
    // The meter did not move.
    expect(await (await fetch((start.body.feed as { url: string }).url)).json()).toMatchObject({
      percent: 10,
    });
    // An address that names no meter.
    expect((await fetch(`${base}/v1/progress.feed/pg_${'a'.repeat(32)}`)).status).toBe(404);
  });
});
