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

// A recorded space for the convolution device: content ir_<name>, one zone.
await writeFile(join(content, 'irs.json'), JSON.stringify({ irs: { concert_hall: {} } }));
await mkdir(join(content, 'ir_concert_hall'));
await writeFile(join(content, 'ir_concert_hall', 'ir.flac'), 'fake flac of a hall');
await writeFile(
  join(content, 'ir_concert_hall', 'zones.json'),
  JSON.stringify({ gain_db: -16.5, zones: [{ file: 'ir.flac' }] }),
);

const { LocalCredentialStore } = await import('@cuttingfloor/credentials');
const { LIVE_LINKS, Runtime } = await import('@cuttingfloor/server');
const { createHttpServer } = await import('../src/http.ts');
const { ScriptKeys } = await import('../src/keys.ts');

const USER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ08';
const OTHER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ09';
let base: string;
let server: Server;
let key: string;
let otherKey: string;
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
  otherKey = (await keys.create(OTHER, 'live test')).key;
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

async function tool(name: string, args: Rec, as = key): Promise<Rec> {
  const r = await fetch(`${base}/v1/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${as}` },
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

  it('serves zones only under a live link, never to be stored, and refuses a wrong hash', async () => {
    const { score_id } = await track();
    const play = await tool('score.play', { score_id });
    const feedUrl = (play.feed as { url: string }).url;
    const feed = (await (await fetch(feedUrl)).json()) as {
      instruments: Record<string, { zones_url: string }>;
    };
    const zonesUrl = feed.instruments.grand_piano?.zones_url as string;
    expect(zonesUrl).toBe(`${feedUrl}/music/grand_piano/zones.json`);
    const r = await fetch(zonesUrl);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('no-store');
    const zones = (await r.json()) as { zones: Array<{ file_url: string }> };
    const url = zones.zones[0]?.file_url as string;
    expect(url.startsWith(`${feedUrl}/music/grand_piano/`)).toBe(true);
    expect(url).toMatch(/\/music\/grand_piano\/[0-9a-f]{16}\/060-080\.flac$/);
    const file = await fetch(url);
    expect(file.status).toBe(200);
    expect(file.headers.get('cache-control')).toBe('no-store');
    expect(await file.text()).toBe('fake flac of grand_piano');
    expect((await fetch(url.replace(/[0-9a-f]{16}/, '0000000000000000'))).status).toBe(404);
    expect((await fetch(`${feedUrl}/music/not_here/zones.json`)).status).toBe(404);
    // No address reaches the sounds without a link: not the old public one, not a made-up token.
    const path = new URL(url).pathname.split('/').slice(-3).join('/');
    expect((await fetch(`${base}/v1/music/grand_piano/zones.json`)).status).toBe(404);
    expect((await fetch(`${base}/v1/music/${path}`)).status).toBe(404);
    const forged = url.replace(feedUrl.slice(-32), 'x'.repeat(32));
    expect((await fetch(forged)).status).toBe(404);
  });

  it('offers a convolution’s recorded space as an instrument of one zone, under the link', async () => {
    const { score_id } = await track();
    const room = await tool('score.add_device', {
      score_id,
      master: true,
      name: 'convolution',
      params: { ir: 'concert_hall', wet: 0.3 },
    });
    const play = await tool('score.play', { score_id: room.score_id as string });
    const feedUrl = (play.feed as { url: string }).url;
    const feed = (await (await fetch(feedUrl)).json()) as {
      instruments: Record<string, { zones_url: string }>;
    };
    expect(feed.instruments.ir_concert_hall?.zones_url).toBe(
      `${feedUrl}/music/ir_concert_hall/zones.json`,
    );
    const zones = (await (await fetch(`${feedUrl}/music/ir_concert_hall/zones.json`)).json()) as {
      gain_db: number;
      zones: Array<{ file_url: string }>;
    };
    expect(zones.gain_db).toBe(-16.5);
    const file = await fetch(zones.zones[0]?.file_url as string);
    expect(await file.text()).toBe('fake flac of a hall');
    // A score that plays no convolution gets no space.
    const plain = (await tool('score.play', { score_id })).feed as { url: string };
    expect((await fetch(`${plain.url}/music/ir_concert_hall/zones.json`)).status).toBe(404);
  });

  it('refuses zones to a link whose score does not play the instrument (another owner’s)', async () => {
    // The first owner's piano, and a second owner whose score plays only a kit.
    const { score_id } = await track();
    const mine = (await tool('score.play', { score_id })).feed as { url: string };
    const pianoUrl = (
      (await (await fetch(`${mine.url}/music/grand_piano/zones.json`)).json()) as {
        zones: Array<{ file_url: string }>;
      }
    ).zones[0]?.file_url as string;
    let other = (await tool(
      'score.create',
      { tempo: 120, meter: { beats: 4, unit: 4 }, sample_rate: 48_000 },
      otherKey,
    )) as {
      score_id: string;
    };
    other = (await tool(
      'score.batch',
      {
        score_id: other.score_id,
        ops: [
          { tool: 'score.add_part', args: { name: 'Kick' }, as: 'kick' },
          {
            tool: 'score.add_device',
            args: { part_id: { $ref: 'kick.part_id' }, name: 'kit_808' },
          },
          {
            tool: 'score.add_region',
            args: {
              part_id: { $ref: 'kick.part_id' },
              at_beats: 0,
              length_beats: 4,
              notes: [{ pitch: 36, at_beats: 0, length_beats: 0.5, velocity: 100 }],
            },
          },
        ],
      },
      otherKey,
    )) as { score_id: string };
    const theirs = (await tool('score.play', { score_id: other.score_id }, otherKey)).feed as {
      url: string;
    };
    const theirToken = theirs.url.slice(-32);
    expect((await fetch(`${theirs.url}/music/kit_808/zones.json`)).status).toBe(200);
    expect((await fetch(`${theirs.url}/music/grand_piano/zones.json`)).status).toBe(404);
    expect((await fetch(pianoUrl.replace(mine.url.slice(-32), theirToken))).status).toBe(404);
    // Nor the first owner's own link once the latest version stops playing the piano.
    const parts = (await tool('score.get', { score_id, include: ['parts'] })).parts as Rec[];
    const piano = parts.find((p) => p.name === 'Piano')?.part_id as string;
    await tool('score.remove_part', { score_id, part_id: piano });
    expect((await fetch(pianoUrl)).status).toBe(404);
  });

  it('refuses zones once the link has expired', async () => {
    const { score_id } = await track();
    const play = await tool('score.play', { score_id });
    const feedUrl = (play.feed as { url: string }).url;
    const zones = (await (await fetch(`${feedUrl}/music/grand_piano/zones.json`)).json()) as {
      zones: Array<{ file_url: string }>;
    };
    const token = feedUrl.slice(-32);
    const links = runtime.ws.records.collection(LIVE_LINKS);
    const link = await links.get(token);
    await links.put(token, {
      ...(link as NonNullable<typeof link>),
      expires_at: new Date(Date.now() - 1000).toISOString(),
    });
    for (const url of [`${feedUrl}/music/grand_piano/zones.json`, zones.zones[0]?.file_url]) {
      const gone = await fetch(url as string);
      expect(gone.status).toBe(410);
      expect(((await gone.json()) as Rec).code).toBe('expired');
    }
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
