import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// score.play end to end over HTTP as an app calls it: the tool (POST /v1/score.play), then the
// feed its result links to, followed through edits by ETag, the engine's instrument zones, and
// the page behind page_url. The instruments come from a stand-in content folder.

const content = await mkdtemp(join(tmpdir(), 'cf-live-content-'));
process.env.CUTTINGFLOOR_MUSIC_CONTENT = content;
await writeFile(
  join(content, 'manifest.json'),
  JSON.stringify({ instruments: ['grand_piano'], kits: ['kit_808'] }),
);
for (const name of ['grand_piano', 'kit_808']) {
  await mkdir(join(content, name));
  await writeFile(join(content, name, '060-080.flac'), `fake flac of ${name}`);
  await writeFile(
    join(content, name, 'zones.json'),
    JSON.stringify({
      name,
      kind: name === 'kit_808' ? 'kit' : 'instrument',
      sample_rate: 48000,
      gain_db: 0,
      zones: [{ root: 60, vel: 80, lo: 0, hi: 127, vlo: 1, vhi: 127, file: '060-080.flac' }],
    }),
  );
}

const { LocalCredentialStore } = await import('@cuttingfloor/credentials');
const { LIVE_LINKS, Runtime } = await import('@cuttingfloor/server');
const { createHttpServer } = await import('../src/http.ts');
const { ScriptKeys } = await import('../src/keys.ts');

const USER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ08';
let base: string;
let server: Server;
let key: string;
let runtime: InstanceType<typeof Runtime>;

type Rec = Record<string, unknown>;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cf-live-'));
  runtime = new Runtime({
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
  key = (await keys.create(USER, 'live test')).key;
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

async function tool(name: string, args: Rec): Promise<Rec> {
  const r = await fetch(`${base}/v1/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(args),
  });
  const body = (await r.json()) as Rec;
  if (r.status !== 200) throw new Error(`${name}: ${r.status} ${JSON.stringify(body)}`);
  return body;
}

/** Two bars at 120 in 4/4: a piano chord and an 808 kick. */
async function track(): Promise<{ score_id: string; piano: string }> {
  let { score_id } = (await tool('score.create', {
    tempo: 120,
    meter: { beats: 4, unit: 4 },
    sample_rate: 48_000,
  })) as { score_id: string };
  const batch = await tool('score.batch', {
    score_id,
    ops: [
      { tool: 'score.add_part', args: { name: 'Piano' }, as: 'piano' },
      {
        tool: 'score.add_device',
        args: { part_id: { $ref: 'piano.part_id' }, name: 'grand_piano' },
      },
      {
        tool: 'score.add_region',
        args: {
          part_id: { $ref: 'piano.part_id' },
          at_beats: 0,
          length_beats: 8,
          notes: [60, 64, 67].map((pitch) => ({
            pitch,
            at_beats: 0,
            length_beats: 4,
            velocity: 80,
          })),
        },
      },
      { tool: 'score.add_part', args: { name: 'Kick' }, as: 'kick' },
      { tool: 'score.add_device', args: { part_id: { $ref: 'kick.part_id' }, name: 'kit_808' } },
      {
        tool: 'score.add_region',
        args: {
          part_id: { $ref: 'kick.part_id' },
          at_beats: 0,
          length_beats: 8,
          notes: [0, 2, 4, 6].map((at_beats) => ({
            pitch: 36,
            at_beats,
            length_beats: 0.5,
            velocity: 100,
          })),
        },
      },
    ],
  });
  score_id = batch.score_id as string;
  return { score_id, piano: (batch.results as Rec[])[0]?.part_id as string };
}

describe('score.play', () => {
  it('opens a feed that plays the whole score and follows its edits', async () => {
    const { score_id, piano } = await track();
    const play = await tool('score.play', { score_id });
    expect(play.score_id).toBe(score_id);
    expect(play.native_view).toEqual({ component: 'live_studio', version: 2 });
    const feedUrl = (play.feed as { url: string }).url;
    expect(feedUrl).toMatch(/\/v1\/score\.feed\/[A-Za-z0-9_-]{32}$/);

    const first = await fetch(feedUrl);
    expect(first.status).toBe(200);
    expect(first.headers.get('etag')).toBe(`"${score_id}"`);
    // A view in a host's sandbox is another origin: it can read the ETag only when exposed.
    expect(first.headers.get('access-control-expose-headers')).toContain('etag');
    const feed = (await first.json()) as Rec & {
      loop: Rec;
      bars: number[];
      project: { tracks: Array<{ devices: Array<{ name: string }>; notes: unknown[] }> };
      instruments: Record<string, { zones_url: string }>;
    };
    expect(feed.score_id).toBe(score_id);
    expect(feed.track_id).toBe(play.track_id);
    // Eight beats at 120: four seconds, two bars.
    expect(feed.loop).toEqual({ from_beats: 0, until_beats: 8, from_seconds: 0, until_seconds: 4 });
    expect(feed.bars).toEqual([0, 2]);
    expect(feed.project.tracks.map((t) => t.devices[0]?.name)).toEqual(['grand_piano', 'kit_808']);
    expect(feed.project.tracks[0]?.notes).toHaveLength(3);
    expect(Object.keys(feed.instruments).sort()).toEqual(['grand_piano', 'kit_808']);
    expect((feed.parts as Rec[]).map((p) => [p.part_id, p.name, p.mute])).toEqual([
      [piano, 'Piano', false],
      [expect.any(String), 'Kick', false],
    ]);

    // Nothing new: 304 with no body.
    const same = await fetch(feedUrl, { headers: { 'if-none-match': `"${score_id}"` } });
    expect(same.status).toBe(304);

    // An edit moves the feed before the edit's call returns.
    const louder = await tool('score.set_part', { score_id, part_id: piano, gain_db: 3 });
    const next = await fetch(feedUrl, { headers: { 'if-none-match': `"${score_id}"` } });
    expect(next.status).toBe(200);
    const moved = (await next.json()) as Rec & { project: { tracks: Array<{ gain_db: number }> } };
    expect(moved.score_id).toBe(louder.score_id);
    expect(moved.revision).toBe((feed.revision as number) + 1);
    expect(moved.project.tracks[0]?.gain_db).toBe(3);

    // The old version says a newer one exists; an edit made on it says what it left out.
    const old = await tool('score.get', { score_id, include: ['parts'] });
    expect(old.latest_score_id).toBe(louder.score_id);
    const branch = await tool('score.set_part', { score_id, part_id: piano, pan: -0.5 });
    expect((branch.warnings as string[]).join(' ')).toContain(
      `${score_id} was not the latest version`,
    );
    const latest = await tool('score.get', { score_id: branch.score_id as string, include: [] });
    expect(latest.latest_score_id).toBeUndefined();
  });

  it('serves the engine’s zones content-addressed, and refuses a wrong hash', async () => {
    const r = await fetch(`${base}/v1/music/grand_piano/zones.json`);
    expect(r.status).toBe(200);
    const zones = (await r.json()) as { zones: Array<{ file_url: string }> };
    const url = zones.zones[0]?.file_url as string;
    expect(url).toMatch(/\/v1\/music\/grand_piano\/[0-9a-f]{16}\/060-080\.flac$/);
    const file = await fetch(url);
    expect(file.status).toBe(200);
    expect(file.headers.get('cache-control')).toContain('immutable');
    expect(await file.text()).toBe('fake flac of grand_piano');
    expect((await fetch(url.replace(/[0-9a-f]{16}/, '0000000000000000'))).status).toBe(404);
    expect((await fetch(`${base}/v1/music/not_here/zones.json`)).status).toBe(404);
  });

  it('answers 404 for an unknown link and 410 once a link has expired', async () => {
    const { score_id } = await track();
    const play = await tool('score.play', { score_id });
    const feedUrl = (play.feed as { url: string }).url;
    expect((await fetch(feedUrl.replace(/[A-Za-z0-9_-]{32}$/, 'x'.repeat(32)))).status).toBe(404);
    const token = feedUrl.slice(-32);
    const links = runtime.ws.records.collection(LIVE_LINKS);
    const link = await links.get(token);
    await links.put(token, {
      ...(link as NonNullable<typeof link>),
      expires_at: new Date(Date.now() - 1000).toISOString(),
    });
    const gone = await fetch(feedUrl);
    expect(gone.status).toBe(410);
    expect(((await gone.json()) as Rec).code).toBe('expired');
  });

  it('opens the same player in a browser on page_url', async () => {
    const { score_id } = await track();
    const play = await tool('score.play', { score_id });
    const page = await fetch(play.page_url as string);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(await page.text()).toContain((play.feed as { url: string }).url);
  });
});
