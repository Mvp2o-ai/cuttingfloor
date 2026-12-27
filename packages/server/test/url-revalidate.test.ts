// A url imported again is asked after by the strong ETag it served: unchanged (304), the held
// copy is shared into a new media without downloading the file; changed, weak or no ETag, it
// downloads as before. Another account revalidates only the demo account's copy of a demo clip.
// Skips on hosts without FFmpeg; the Docker test target runs it.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, ok, settled, type TestEnv, testRuntime } from './helpers.ts';

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
if (!ffmpeg && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but ffmpeg is missing');
}

const DEMO = 'user_demo_guests';
let env: TestEnv;
let site: ReturnType<typeof createHttpServer>;
let base: string;
/** What each url serves: its bytes and the ETag header sent with them (none when absent). */
const served = new Map<string, { body: Buffer; etag?: string }>();
/** Every request the site answered: its path, the If-None-Match it carried, the status sent. */
let requests: Array<{ path: string; ifNoneMatch?: string; status: number }>;

const clip = async (name: string, seconds: number) => {
  const file = join(env.mediaDir, name);
  await exec('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:rate=24',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=48000',
    '-t',
    String(seconds),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-shortest',
    file,
  ]);
  return readFile(file);
};

describe.skipIf(!ffmpeg)('url imports revalidated by ETag', () => {
  let a: Buffer;
  let b: Buffer;

  beforeAll(async () => {
    site = createHttpServer((req, res) => {
      const path = req.url ?? '';
      const ifNoneMatch = req.headers['if-none-match'];
      const file = served.get(path);
      const status = !file ? 404 : file.etag && ifNoneMatch === file.etag ? 304 : 200;
      requests.push({ path, ...(ifNoneMatch ? { ifNoneMatch } : {}), status });
      if (status !== 200 || !file) {
        res.writeHead(status, file?.etag ? { etag: file.etag } : {});
        res.end();
        return;
      }
      res.writeHead(200, {
        'content-type': 'video/mp4',
        'content-length': file.body.length,
        ...(file.etag ? { etag: file.etag } : {}),
      });
      res.end(file.body);
    });
    await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    env = await testRuntime({ demoOwner: DEMO, demoUrls: [`${base}/demo.mp4`] });
    a = await clip('a.mp4', 2);
    b = await clip('b.mp4', 3);
  }, 120_000);

  afterAll(() => site?.close());
  beforeEach(() => {
    requests = [];
  });

  const imported = async (client: Client, path: string) => {
    const started = await ok<{ job_id: string; media_id: string }>(client, 'media.import', {
      source: { url: `${base}${path}` },
    });
    const done = await settled<{ result?: { media_id: string; status: string }; error?: unknown }>(
      client,
      started.job_id,
      120_000,
    );
    if (done.error) throw new Error(`import failed: ${JSON.stringify(done.error)}`);
    const media = await ok<{ status: string; duration_seconds: number | null }>(
      client,
      'media.get',
      { media_id: started.media_id },
    );
    return { media_id: started.media_id, ...media };
  };

  it('shares the held copy on a 304, and downloads changed bytes under the same url', async () => {
    served.set('/clip.mp4', { body: a, etag: '"sha256:aaa"' });
    const user = await connect(env.runtime, 'user_repeat');
    const first = await imported(user, '/clip.mp4');
    expect(requests).toEqual([{ path: '/clip.mp4', status: 200 }]);

    const again = await imported(user, '/clip.mp4');
    expect(requests.slice(1)).toEqual([
      { path: '/clip.mp4', ifNoneMatch: '"sha256:aaa"', status: 304 },
    ]);
    expect(again.media_id).not.toBe(first.media_id);
    expect(again.status).toBe('ready');
    expect(first.duration_seconds).toBeCloseTo(2, 0);
    expect(again.duration_seconds).toBe(first.duration_seconds);
    // The shared copy is a working media: a frame of it renders.
    await ok(user, 'render.frames', {
      media_id: again.media_id,
      at_seconds: [0.5],
      format: 'png',
    });

    // New bytes under the pinned url: the old ETag is asked after, and the new file comes.
    served.set('/clip.mp4', { body: b, etag: '"sha256:bbb"' });
    const changed = await imported(user, '/clip.mp4');
    expect(requests.slice(2)).toEqual([
      { path: '/clip.mp4', ifNoneMatch: '"sha256:aaa"', status: 200 },
    ]);
    expect(changed.duration_seconds).toBeCloseTo(3, 0);
    // ...and it is the new ETag the next import asks after.
    await imported(user, '/clip.mp4');
    expect(requests.slice(3)).toEqual([
      { path: '/clip.mp4', ifNoneMatch: '"sha256:bbb"', status: 304 },
    ]);
  }, 300_000);

  it('downloads every time without a strong ETag', async () => {
    served.set('/plain.mp4', { body: a });
    served.set('/weak.mp4', { body: a, etag: 'W/"a"' });
    const user = await connect(env.runtime, 'user_plain');
    for (const path of ['/plain.mp4', '/plain.mp4', '/weak.mp4', '/weak.mp4'])
      await imported(user, path);
    expect(requests.every((r) => r.status === 200 && !r.ifNoneMatch)).toBe(true);
    expect(requests).toHaveLength(4);
  }, 300_000);

  it("revalidates the demo account's copy of a demo clip from another account, and no other", async () => {
    served.set('/demo.mp4', { body: a, etag: '"sha256:demo"' });
    served.set('/other.mp4', { body: b, etag: '"sha256:other"' });
    const demo = await connect(env.runtime, DEMO);
    await imported(demo, '/demo.mp4');
    await imported(demo, '/other.mp4');
    requests = [];

    const visitor = await connect(env.runtime, 'user_visitor');
    const theirs = await imported(visitor, '/demo.mp4');
    expect(theirs.status).toBe('ready');
    // The demo account's file of a url that is not a demo clip is never offered to another.
    await imported(visitor, '/other.mp4');
    expect(requests).toEqual([
      { path: '/demo.mp4', ifNoneMatch: '"sha256:demo"', status: 304 },
      { path: '/other.mp4', status: 200 },
    ]);
  }, 300_000);
});
