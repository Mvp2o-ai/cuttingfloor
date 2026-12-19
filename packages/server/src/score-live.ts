import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { barsBetween, beatsToSeconds, defineCollection, scoreEnd } from '@cuttingfloor/core';
import { BIN, MUSIC_CONTENT } from '@cuttingfloor/engine';
import {
  CfError,
  nativeView,
  type ScoreDoc,
  type ScoreFeed,
  type ScorePlayResult,
} from '@cuttingfloor/schema';
import type { Runtime } from './runtime.ts';
import { musicProject } from './score-render.ts';

// score.play's live links: a random token names one owner's track for a while. The feed it
// answers is the track's latest version as the engine plays it (the render project for the whole
// score, looped), so a view or an app can play it and follow every edit. The instruments are the
// engine's own content, served only under a live link (its token and lifetime) and only for the
// instruments the link's score plays: no address reaches them without one.

/** Limits of the platform. */
export const LIVE_LIMITS = {
  /** How long a live link answers. */
  linkMs: 24 * 3_600_000,
  /** Bar lines a feed lists. */
  bars: 10_000,
};

export interface LiveLink {
  owner: string;
  track_id: string;
  expires_at: string;
}

/** Live links by token. */
export const LIVE_LINKS = defineCollection<LiveLink>({
  name: 'live_links',
  scope: 'global',
  fs: { dir: 'live-links' },
  db: { ttlMs: LIVE_LIMITS.linkMs },
});

const TOKEN = /^[A-Za-z0-9_-]{32}$/;

/** Opens a live link on a score's track. The score becomes its track's latest version. */
export async function openLive(
  rt: Runtime,
  owner: string,
  scoreId: string,
): Promise<ScorePlayResult> {
  const doc = await rt.scores.get(owner, scoreId);
  // Playing a version makes it the one the view follows (and the one an older score gets from).
  await rt.scores.put(owner, doc);
  const head = await rt.scores.latest(owner, scoreId);
  if (!head) throw new CfError('engine_error', `Score ${scoreId} has no track`);
  const token = randomBytes(24).toString('base64url');
  const expires_at = new Date(Date.now() + LIVE_LIMITS.linkMs).toISOString();
  await rt.ws.records
    .collection(LIVE_LINKS)
    .put(token, { owner, track_id: head.track_id, expires_at });
  const base = rt.config.publicUrl;
  return {
    score_id: scoreId,
    track_id: head.track_id,
    feed: { url: `${base}/v1/score.feed/${token}`, expires_at },
    page_url: `${base}/studio/${token}`,
    native_view: nativeView('live_studio'),
  };
}

async function linkOf(rt: Runtime, token: string): Promise<LiveLink> {
  const link = TOKEN.test(token)
    ? await rt.ws.records.collection(LIVE_LINKS).get(token)
    : undefined;
  if (!link) throw new CfError('not_found', 'No live link with this address');
  if (Date.parse(link.expires_at) <= Date.now()) {
    throw new CfError('expired', `This live link expired at ${link.expires_at}`, {
      hint: 'score.play gives a new one',
    });
  }
  return link;
}

/** A bar's length in beats (a quarter note is a beat) under the score's first meter. */
function firstBar(doc: ScoreDoc): number {
  const m = doc.meter[0];
  return m ? (m.beats * 4) / m.unit : 4;
}

export type LiveFeedAnswer =
  | { status: 200; etag: string; body: ScoreFeed }
  | { status: 304; etag: string };

/**
 * The feed of a live link. `etag` is the latest score_id; when the caller already has it, the
 * answer is 304 with no body.
 */
export async function liveFeed(
  rt: Runtime,
  token: string,
  ifNoneMatch?: string,
): Promise<LiveFeedAnswer> {
  const link = await linkOf(rt, token);
  const head = await rt.scores.latest(link.owner, link.track_id);
  if (!head) throw new CfError('expired', 'The score this link plays is no longer kept');
  const etag = `"${head.score_id}"`;
  if (ifNoneMatch?.split(',').some((t) => t.trim() === etag)) {
    return { status: 304, etag };
  }
  const doc = await rt.scores.get(link.owner, head.score_id);
  const end = scoreEnd(doc) > 1e-9 ? scoreEnd(doc) : firstBar(doc);
  const media = new Set<string>();
  const { project } = musicProject(doc, { from_beats: 0, until_beats: end }, (id) => {
    media.add(id);
    return id;
  });
  const content = await contentManifest();
  const instruments: ScoreFeed['instruments'] = {};
  const base = rt.config.publicUrl;
  for (const name of devicesOf(project)) {
    const preset = content.presets[name];
    if (content.sampled.has(name))
      instruments[name] = { zones_url: `${base}/v1/score.feed/${token}/music/${name}/zones.json` };
    else if (preset) instruments[name] = { synth: preset };
  }
  const mediaOut: ScoreFeed['media'] = {};
  for (const id of media)
    mediaOut[id] = {
      url: `${base}/v1/score.feed/${token}/media/${id}.flac`,
      duration: doc.media[id]?.duration ?? 0,
    };
  return {
    status: 200,
    etag,
    body: {
      version: 1,
      track_id: link.track_id,
      score_id: head.score_id,
      revision: head.revision,
      updated_at: head.updated_at,
      expires_at: link.expires_at,
      name: doc.name,
      parts: doc.parts.map((p) => ({
        part_id: p.id,
        name: p.name,
        gain_db: p.gain_db,
        pan: p.pan,
        mute: p.mute,
        solo: p.solo,
      })),
      loop: {
        from_beats: 0,
        until_beats: end,
        from_seconds: 0,
        until_seconds: beatsToSeconds(doc.tempo, end),
      },
      bars: barsBetween(doc, 0, end, LIVE_LIMITS.bars)
        .map((b) => b.seconds)
        .filter((s) => s < beatsToSeconds(doc.tempo, end) - 1e-9),
      project: project as unknown as Record<string, unknown>,
      instruments,
      media: mediaOut,
    },
  };
}

/**
 * A medium a live link's score plays, as FLAC on stdout of FFmpeg. Only media the link's latest
 * score names answer.
 */
export async function liveMedia(rt: Runtime, token: string, mediaId: string): Promise<Readable> {
  const link = await linkOf(rt, token);
  const head = await rt.scores.latest(link.owner, link.track_id);
  const doc = head && (await rt.scores.find(link.owner, head.score_id));
  if (!doc?.media[mediaId]) throw new CfError('not_found', `This score plays no media ${mediaId}`);
  const record = await rt.media.get(link.owner, mediaId);
  const file = await rt.media.sourceFile(record, 'export');
  const child = spawn(
    BIN.ffmpeg,
    [
      '-v',
      'error',
      '-nostdin',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-c:a',
      'flac',
      '-f',
      'flac',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  child.stdout.on('close', () => child.kill());
  return child.stdout;
}

// ---------------------------------------------------------------------------- instruments

interface Content {
  /** Named instruments and kits, and impulse responses (ir_<name>): folders with zones.json. */
  sampled: Set<string>;
  /** Synth presets: the synth params each plays with, whatever params a device gives. */
  presets: Record<string, Record<string, unknown>>;
}

let manifest: Promise<Content> | undefined;

/** The impulse responses the image's content holds (irs.json), as their folders. */
async function impulseFolders(): Promise<string[]> {
  try {
    const m = JSON.parse(await readFile(join(MUSIC_CONTENT, 'irs.json'), 'utf8')) as {
      irs?: Record<string, unknown>;
    };
    return Object.keys(m.irs ?? {}).map((n) => `ir_${n}`);
  } catch {
    return [];
  }
}

/** What the image's content holds (its manifest.json and irs.json). */
function contentManifest(): Promise<Content> {
  manifest ??= readFile(join(MUSIC_CONTENT, 'manifest.json'), 'utf8')
    .then(async (t) => {
      const m = JSON.parse(t) as {
        instruments?: string[];
        kits?: string[];
        presets?: Record<string, Record<string, unknown>>;
      };
      return {
        sampled: new Set([
          ...(m.instruments ?? []),
          ...(m.kits ?? []),
          ...(await impulseFolders()),
        ]),
        presets: m.presets ?? {},
      };
    })
    .catch(() => {
      manifest = undefined;
      return { sampled: new Set<string>(), presets: {} };
    });
  return manifest;
}

interface Zones {
  doc: Record<string, unknown> & { zones: Array<Record<string, unknown> & { file: string }> };
  hashes: Map<string, string>;
}

const zonesCache = new Map<string, Promise<Zones>>();

async function zonesOf(name: string): Promise<Zones> {
  if (!/^[a-z0-9_]{1,40}$/.test(name) || !(await contentManifest()).sampled.has(name)) {
    throw new CfError('not_found', `No instrument ${name}`);
  }
  let z = zonesCache.get(name);
  if (!z) {
    z = (async () => {
      const dir = join(MUSIC_CONTENT, name);
      const doc = JSON.parse(await readFile(join(dir, 'zones.json'), 'utf8')) as Zones['doc'];
      const hashes = new Map<string, string>();
      for (const zone of doc.zones) {
        // Takes borrowed from another velocity layer name that layer's file.
        if (hashes.has(zone.file)) continue;
        const bytes = await readFile(join(dir, zone.file));
        hashes.set(zone.file, createHash('sha256').update(bytes).digest('hex').slice(0, 16));
      }
      return { doc, hashes };
    })();
    z.catch(() => zonesCache.delete(name));
    zonesCache.set(name, z);
  }
  return z;
}

/** The device names a render project plays, in order. */
/** The content a project's devices play: their names, and a convolution's ir_<name>. */
function devicesOf(project: ReturnType<typeof musicProject>['project']): string[] {
  const names = new Set<string>();
  for (const track of [...project.tracks, project.master ?? { devices: [] }])
    for (const d of track.devices ?? [])
      names.add(d.name === 'convolution' ? `ir_${String(d.params?.ir)}` : d.name);
  return [...names];
}

const playedCache = new Map<string, Set<string>>();

/**
 * Checks a live link may have an instrument's zones: the link answers (not unknown, not expired)
 * and its track's latest version plays the instrument.
 */
async function zonesAllowed(rt: Runtime, token: string, name: string): Promise<void> {
  const link = await linkOf(rt, token);
  const head = await rt.scores.latest(link.owner, link.track_id);
  if (!head) throw new CfError('expired', 'The score this link plays is no longer kept');
  let played = playedCache.get(head.score_id);
  if (!played) {
    const doc = await rt.scores.get(link.owner, head.score_id);
    const end = scoreEnd(doc) > 1e-9 ? scoreEnd(doc) : firstBar(doc);
    played = new Set(
      devicesOf(musicProject(doc, { from_beats: 0, until_beats: end }, (id) => id).project),
    );
    if (playedCache.size >= 256) playedCache.delete(playedCache.keys().next().value as string);
    playedCache.set(head.score_id, played);
  }
  if (!played.has(name)) throw new CfError('not_found', `This score plays no instrument ${name}`);
}

/**
 * An instrument's zones.json for a live link, each zone with file_url: its FLAC under the same
 * link.
 */
export async function liveZones(
  rt: Runtime,
  token: string,
  name: string,
): Promise<Record<string, unknown>> {
  await zonesAllowed(rt, token, name);
  const { doc, hashes } = await zonesOf(name);
  const base = rt.config.publicUrl;
  return {
    ...doc,
    zones: doc.zones.map((zone) => ({
      ...zone,
      file_url: `${base}/v1/score.feed/${token}/music/${name}/${hashes.get(zone.file)}/${zone.file}`,
    })),
  };
}

/** The FLAC of one zone for a live link, when hash is its content's. */
export async function liveZoneFile(
  rt: Runtime,
  token: string,
  name: string,
  hash: string,
  file: string,
): Promise<Buffer> {
  await zonesAllowed(rt, token, name);
  const { hashes } = await zonesOf(name);
  if (hashes.get(file) !== hash)
    throw new CfError('not_found', `No zone file ${name}/${hash}/${file}`);
  return readFile(join(MUSIC_CONTENT, name, file));
}
