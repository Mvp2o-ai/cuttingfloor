import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BIN,
  checkMusicProject,
  fft,
  MUSIC_CONTENT,
  type MusicProjectInput,
  measureLoudness,
} from '../src/index.ts';

// The live player (tools/music/live) against the music engine: the same projects rendered by
// cf-music (Tracktion) and by cf-live (its real-time path, in blocks) must sound the same, and
// the live player's own behaviour (looping, version swaps at bar lines, ramped value changes)
// is measured from the samples. The browser builds are played in a bare worklet-like scope and
// compared with the native build. Needs cf-music, cf-live, the worklet files, the content and
// FFmpeg (the image has them); skipped elsewhere unless CUTTINGFLOOR_REQUIRE_ENGINES says they
// must be there.

const exec = promisify(execFile);
const LIVE = process.env.CUTTINGFLOOR_LIVE ?? 'cf-live';
const LIVE_WEB = process.env.CUTTINGFLOOR_LIVE_WEB ?? '/usr/share/cuttingfloor/live';

async function have(): Promise<boolean> {
  try {
    await exec(BIN.ffmpeg, ['-version']);
    const { stdout } = await exec(BIN.music, ['catalog', '--content', MUSIC_CONTENT]);
    await exec(LIVE, ['version']);
    await access(join(LIVE_WEB, 'cf-live-worklet.js'));
    return stdout.includes('grand_piano');
  } catch {
    return false;
  }
}
const ready = await have();
if (!ready && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error(
    'CUTTINGFLOOR_REQUIRE_ENGINES is set but cf-music, cf-live, its worklet files, the content or FFmpeg is missing',
  );
}

const SR = 48000;
let dir = '';

// --- measuring ------------------------------------------------------------------------------

interface Wav {
  left: Float64Array;
  right: Float64Array;
}

async function readWav(file: string): Promise<Wav> {
  const b = await readFile(file);
  let at = 12;
  let bits = 0;
  let channels = 0;
  while (at < b.length) {
    const id = b.toString('ascii', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      channels = b.readUInt16LE(at + 10);
      bits = b.readUInt16LE(at + 22);
    } else if (id === 'data') {
      const frames = size / (channels * (bits / 8));
      const left = new Float64Array(frames);
      const right = new Float64Array(frames);
      for (let i = 0; i < frames; i++) {
        left[i] = b.readIntLE(at + 8 + i * channels * 3, 3) / 8388608;
        right[i] = b.readIntLE(at + 8 + (i * channels + 1) * 3, 3) / 8388608;
      }
      expect(bits).toBe(24);
      return { left, right };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error(`no data in ${file}`);
}

/** Residual energy against the reference's, dB: how far a is from b. */
function nullDb(a: Wav, b: Wav, from = 0, until = a.left.length): number {
  let diff = 0;
  let ref = 0;
  for (const ch of ['left', 'right'] as const) {
    const x = a[ch];
    const y = b[ch];
    for (let i = from; i < until; i++) {
      const d = (x[i] as number) - ((y[i] as number) ?? 0);
      diff += d * d;
      ref += (x[i] as number) ** 2;
    }
  }
  return 10 * Math.log10((diff + 1e-30) / (ref + 1e-30));
}

const ISO_THIRDS = [
  25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600,
  2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000,
];

/** Third-octave band levels (dB) of one channel: mean Hann-windowed power, 8192-point frames. */
function thirdOctaves(x: Float64Array): number[] {
  const n = 8192;
  const power = new Float64Array(n / 2);
  for (let start = 0; start + n <= x.length; start += n / 2) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++)
      re[i] = (x[start + i] as number) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    fft(re, im);
    for (let k = 0; k < n / 2; k++)
      power[k] = (power[k] as number) + (re[k] as number) ** 2 + (im[k] as number) ** 2;
  }
  const bin = SR / n;
  return ISO_THIRDS.map((fc) => {
    let s = 0;
    for (let k = Math.ceil((fc * 2 ** (-1 / 6)) / bin); k < (fc * 2 ** (1 / 6)) / bin; k++)
      s += power[k] as number;
    return 10 * Math.log10(s + 1e-30);
  });
}

/** The largest band difference (dB) between a and b over the bands within 60 dB of a's loudest. */
function bandDiff(a: Wav, b: Wav): number {
  let worst = 0;
  for (const ch of ['left', 'right'] as const) {
    const x = thirdOctaves(a[ch]);
    const y = thirdOctaves(b[ch]);
    const top = Math.max(...x);
    for (let i = 0; i < x.length; i++)
      if ((x[i] as number) > top - 60)
        worst = Math.max(worst, Math.abs((x[i] as number) - (y[i] as number)));
  }
  return worst;
}

// --- rendering ------------------------------------------------------------------------------

/** The engine project cf-music reads (version 1, every default filled in). */
const engineProject = (p: MusicProjectInput) => ({ version: 1, ...checkMusicProject(p) });

async function cfMusic(name: string, project: object): Promise<Wav & { file: string }> {
  const json = join(dir, `${name}.music.json`);
  const file = join(dir, `${name}.music.wav`);
  await writeFile(json, JSON.stringify(project));
  await exec(BIN.music, ['render', json, file, '--content', MUSIC_CONTENT]);
  return { ...(await readWav(file)), file };
}

interface LiveFacts {
  frames: number;
  latency: number;
  cpu_share: number;
  events: { apply?: string; at_frame?: number; commit?: number; playing?: number }[];
}

async function cfLive(
  name: string,
  feedOrProject: object,
  args: string[] = [],
): Promise<Wav & { file: string; facts: LiveFacts }> {
  const json = join(dir, `${name}.live.json`);
  const file = join(dir, `${name}.live.wav`);
  await writeFile(json, JSON.stringify(feedOrProject));
  const { stdout } = await exec(LIVE, ['render', json, file, '--content', MUSIC_CONTENT, ...args]);
  const facts = JSON.parse(stdout.trim().split('\n').at(-1) ?? '{}') as LiveFacts;
  return { ...(await readWav(file)), file, facts };
}

async function writeFeed(name: string, feed: object): Promise<string> {
  const file = join(dir, `${name}.feed.json`);
  await writeFile(file, JSON.stringify(feed));
  return file;
}

/** A 32-bit float WAV made by FFmpeg (both engines read its samples exactly). */
async function makeAudio(name: string, filter: string, seconds: number): Promise<string> {
  const file = join(dir, `${name}.wav`);
  await exec(BIN.ffmpeg, [
    ...['-v', 'error', '-y', '-f', 'lavfi', '-i', filter, '-t', String(seconds)],
    ...['-ar', '48000', '-c:a', 'pcm_f32le', file],
  ]);
  return file;
}

// --- projects -------------------------------------------------------------------------------

const hits = (pattern: [number, number, number][]) =>
  pattern.map(([start, pitch, velocity]) => ({ start, length: 0.1, pitch, velocity }));

const drumPattern = hits([
  [0, 36, 120],
  [0, 42, 80],
  [0.25, 42, 60],
  [0.5, 38, 110],
  [0.5, 42, 80],
  [0.75, 46, 90],
  [1, 36, 120],
  [1.125, 36, 70],
  [1.25, 42, 60],
  [1.5, 38, 110],
  [1.5, 49, 100],
  [1.75, 42, 50],
]);

const chord = (start: number, pitches: number[], length: number, velocity = 80) =>
  pitches.map((pitch) => ({ start, length, pitch, velocity }));

function band(): MusicProjectInput {
  const bass = [36, 36, 43, 41].map((pitch, i) => ({
    start: i * 0.5,
    length: 0.4,
    pitch,
    velocity: 100,
  }));
  return {
    sample_rate: 48000,
    until: 2,
    tracks: [
      { id: 'drums', devices: [{ id: 'kit', name: 'kit_acoustic' }], notes: drumPattern },
      {
        id: 'bass',
        devices: [
          {
            id: 'bass-synth',
            name: 'synth',
            params: {
              oscillators: [
                { wave: 'saw', level: 0.4 },
                { wave: 'square', octave: -1, level: 0.2 },
              ],
              filter: { type: 'lowpass', cutoff_hz: 600, resonance: 1.4, slope_db_per_octave: 24 },
              amp_envelope: { attack_ms: 2, decay_ms: 200, sustain: 0.6, release_ms: 60 },
              filter_envelope: { decay_ms: 150, sustain: 0, amount_octaves: 2 },
              gain_db: -6,
            },
          },
          {
            id: 'bass-eq',
            name: 'eq',
            params: {
              bands: [
                { type: 'peak', hz: 120, gain_db: 3, q: 1 },
                { type: 'high_shelf', hz: 4000, gain_db: -4, q: 0.7 },
              ],
            },
          },
          {
            id: 'bass-comp',
            name: 'compressor',
            params: { threshold_db: -24, ratio: 4, attack_ms: 5, release_ms: 80, makeup_db: 4 },
          },
          { id: 'bass-sat', name: 'saturation', params: { drive_db: 8, wet: 0.6 } },
        ],
        notes: bass,
      },
      {
        id: 'pad',
        gain_db: -8,
        pan: 0.3,
        devices: [
          { id: 'strings', name: 'strings', params: { attack_ms: 200 } },
          { id: 'pad-chorus', name: 'chorus', params: { rate_hz: 0.6, depth: 0.5, wet: 0.4 } },
          { id: 'pad-delay', name: 'delay', params: { time_ms: 250, feedback: 0.35, wet: 0.25 } },
          {
            id: 'pad-verb',
            name: 'reverb',
            params: { size: 0.6, decay_seconds: 2, damping: 0.4, wet: 0.4, dry: 1 },
          },
        ],
        notes: chord(0, [60, 64, 67], 1.9, 70),
      },
      {
        id: 'keys',
        pan: -0.4,
        gain_db: -4,
        devices: [
          { id: 'piano', name: 'grand_piano' },
          { id: 'keys-limit', name: 'limiter', params: { ceiling_dbtp: -6, release_ms: 40 } },
        ],
        notes: [...chord(0, [72, 76], 0.45, 90), ...chord(1, [74, 77], 0.45, 90)],
      },
      {
        id: 'lead',
        gain_db: -10,
        devices: [{ id: 'pl', name: 'pluck' }],
        notes: [67, 69, 71, 72].map((pitch, i) => ({
          start: 0.25 + i * 0.5,
          length: 0.2,
          pitch,
          velocity: 100,
        })),
      },
    ],
    master: {
      devices: [
        { id: 'm-eq', name: 'eq', params: { bands: [{ type: 'highpass', hz: 30, q: 0.7 }] } },
        {
          id: 'm-comp',
          name: 'compressor',
          params: { threshold_db: -18, ratio: 2, attack_ms: 10, release_ms: 120, makeup_db: 2 },
        },
        { id: 'm-limit', name: 'limiter', params: { ceiling_dbtp: -1, release_ms: 60 } },
      ],
    },
  };
}

function sends(): MusicProjectInput {
  return {
    sample_rate: 48000,
    until: 2,
    tracks: [
      {
        id: 'ep',
        devices: [{ id: 'ep-i', name: 'electric_piano' }],
        notes: [...chord(0, [60, 64, 67], 0.8), ...chord(1, [62, 65, 69], 0.8)],
        sends: [
          { id: 'ep-verb', to: 'verb', level_db: -6 },
          { id: 'ep-echo', to: 'echo', level_db: -12, before_gain: true },
        ],
        gain_db: -6,
      },
      {
        id: 'pluck',
        output: 'group',
        devices: [{ id: 'pl', name: 'pluck' }],
        notes: [72, 74, 76, 79].map((pitch, i) => ({
          start: i * 0.5,
          length: 0.2,
          pitch,
          velocity: 100,
        })),
        sends: [{ id: 'pl-verb', to: 'verb', level_db: -3 }],
      },
      {
        id: 'group',
        gain_db: -3,
        devices: [
          {
            id: 'group-filter',
            name: 'filter',
            params: { type: 'lowpass', cutoff_hz: 3000, resonance: 0.9 },
          },
          { id: 'group-sat', name: 'saturation', params: { drive_db: 4, wet: 0.5 } },
        ],
      },
      {
        id: 'verb',
        devices: [
          {
            id: 'verb-fx',
            name: 'reverb',
            params: { size: 0.8, decay_seconds: 3, damping: 0.3, wet: 1, dry: 0 },
          },
        ],
      },
      {
        id: 'echo',
        pan: 0.5,
        devices: [
          { id: 'echo-fx', name: 'delay', params: { time_ms: 333, feedback: 0.5, wet: 1 } },
        ],
        sends: [{ id: 'echo-verb', to: 'verb', level_db: -9 }],
      },
    ],
  };
}

const sinePad = (id: string, cutoff = 2000) => ({
  id,
  name: 'synth',
  params: {
    oscillators: [
      { wave: 'saw', level: 0.3 },
      { wave: 'triangle', octave: 1, level: 0.2, detune_cents: 7 },
    ],
    filter: { type: 'lowpass', cutoff_hz: cutoff, resonance: 2, slope_db_per_octave: 12 },
    amp_envelope: { attack_ms: 30, decay_ms: 100, sustain: 0.8, release_ms: 200 },
  },
});

function automation(): MusicProjectInput {
  return {
    sample_rate: 48000,
    until: 2,
    tracks: [
      {
        id: 'pad',
        devices: [
          sinePad('pad-synth'),
          {
            id: 'pad-filter',
            name: 'filter',
            params: { type: 'lowpass', cutoff_hz: 1000, resonance: 3, slope_db_per_octave: 24 },
          },
        ],
        notes: chord(0, [48, 55, 60], 1.9, 100),
        sends: [{ id: 'pad-verb', to: 'verb', level_db: -10 }],
      },
      {
        id: 'verb',
        devices: [
          {
            id: 'verb-fx',
            name: 'reverb',
            params: { size: 0.5, decay_seconds: 1.5, damping: 0.5, wet: 1, dry: 0 },
          },
        ],
      },
    ],
    automation: [
      {
        target: { track: 'pad', param: 'gain_db' },
        points: [
          { time: 0, value: -20, curve: 'linear' },
          { time: 0.6, value: -3, curve: 'smooth' },
          { time: 1.2, value: -12, curve: 'hold' },
          { time: 1.6, value: -6, curve: 'hold' },
        ],
      },
      {
        target: { device: 'pad-filter', param: 'cutoff_hz' },
        points: [
          { time: 0, value: 300, curve: 'smooth' },
          { time: 1.5, value: 6000, curve: 'hold' },
        ],
      },
      {
        target: { track: 'pad', param: 'pan' },
        points: [
          { time: 0, value: -0.8, curve: 'linear' },
          { time: 2, value: 0.8, curve: 'hold' },
        ],
      },
      {
        target: { send: 'pad-verb', param: 'level_db' },
        points: [
          { time: 0, value: -30, curve: 'linear' },
          { time: 1.8, value: 0, curve: 'hold' },
        ],
      },
    ],
  };
}

function samples(sweep: string, loop: string, clip: string): MusicProjectInput {
  return {
    sample_rate: 48000,
    until: 2,
    tracks: [
      {
        id: 'chops',
        devices: [
          {
            id: 'slicer',
            name: 'sampler',
            params: {
              file: sweep,
              source_in_seconds: 0,
              root_note: 60,
              one_shot: true,
              slices: [
                { note: 60, source_in_seconds: 0, source_out_seconds: 0.2 },
                { note: 61, source_in_seconds: 0.4, source_out_seconds: 0.55 },
              ],
            },
          },
        ],
        notes: [
          { start: 0, length: 0.1, pitch: 60, velocity: 120 },
          { start: 0.5, length: 0.1, pitch: 61, velocity: 100 },
          { start: 1, length: 0.1, pitch: 60, velocity: 80 },
          { start: 1.5, length: 0.1, pitch: 61, velocity: 127 },
        ],
      },
      {
        id: 'held',
        pan: 0.4,
        devices: [
          {
            id: 'looper',
            name: 'sampler',
            params: {
              file: loop,
              source_in_seconds: 0.1,
              source_out_seconds: 0.35,
              root_note: 57,
              loop: true,
              attack_ms: 5,
              release_ms: 100,
            },
          },
        ],
        notes: [
          { start: 0.1, length: 0.8, pitch: 57, velocity: 100 },
          { start: 1.0, length: 0.7, pitch: 61.5, velocity: 90 },
        ],
      },
      {
        id: 'audio',
        pan: -0.4,
        devices: [
          { id: 'audio-limit', name: 'limiter', params: { ceiling_dbtp: -12, release_ms: 30 } },
        ],
        clips: [
          { file: clip, at: 0.25, from: 0.1, until: 0.6, gain_db: -3 },
          { file: clip, at: 1.1, from: 0, until: 0.5, gain_db: -6, stretch_to: 0.8 },
        ],
      },
    ],
  };
}

/**
 * The mix tools: a kick keying a bass compressor (soft knee, RMS, parallel, key high-pass) and a
 * master compressor, a transient shaper on the drums, width on a pad (lows mono), a convolution
 * room and a plate on sends, with the key level and the width automated.
 */
function mixTools(): MusicProjectInput {
  return {
    sample_rate: 48000,
    until: 2,
    tracks: [
      {
        id: 'drums',
        devices: [
          { id: 'kit', name: 'kit_808' },
          { id: 'shape', name: 'transient', params: { attack: 0.6, sustain: -0.3 } },
          // 24 samples of latency ahead of the keys: they must still line up with the bass.
          { id: 'grit', name: 'saturation', params: { drive_db: 3, wet: 0.3 } },
        ],
        notes: drumPattern,
        sends: [
          { id: 'key-bass', to: 'bass-comp', level_db: -3, before_gain: true },
          { id: 'key-master', to: 'm-comp', level_db: 0 },
          { id: 'drums-room', to: 'room', level_db: -12 },
          { id: 'drums-plate', to: 'plate', level_db: -14 },
        ],
      },
      {
        id: 'bass',
        devices: [
          {
            id: 'bass-synth',
            name: 'synth',
            params: {
              oscillators: [{ wave: 'saw', level: 0.6 }],
              filter: { type: 'lowpass', cutoff_hz: 700, resonance: 1, slope_db_per_octave: 24 },
              amp_envelope: { attack_ms: 2, sustain: 1, release_ms: 40 },
            },
          },
          {
            id: 'bass-comp',
            name: 'compressor',
            params: {
              threshold_db: -30,
              ratio: 6,
              attack_ms: 2,
              release_ms: 90,
              knee_db: 6,
              mix: 0.8,
              detector: 'rms',
              rms_ms: 8,
              key_highpass_hz: 60,
            },
          },
        ],
        notes: [36, 36, 43, 41].map((pitch, i) => ({
          start: i * 0.5,
          length: 0.48,
          pitch,
          velocity: 110,
        })),
      },
      {
        id: 'pad',
        gain_db: -6,
        devices: [
          sinePad('pad-synth'),
          { id: 'pad-width', name: 'width', params: { width: 1.6, mono_below_hz: 150 } },
          { id: 'pad-chorus', name: 'chorus', params: { rate_hz: 0.5, depth: 0.6, wet: 0.5 } },
        ],
        notes: chord(0, [48, 55, 64], 1.9, 90),
        sends: [{ id: 'pad-room', to: 'room', level_db: -8 }],
      },
      {
        id: 'plate',
        devices: [
          {
            id: 'plate-ir',
            name: 'convolution',
            params: { ir: 'large_bright_plate', predelay_ms: 20, wet: 1, dry: 0 },
          },
        ],
      },
      {
        id: 'room',
        devices: [
          {
            id: 'room-ir',
            name: 'convolution',
            params: { ir: 'chamber_hall', predelay_ms: 12, wet: 1, dry: 0 },
          },
        ],
      },
    ],
    master: {
      devices: [
        // Five master devices: past Tracktion's default of four, all must play.
        { id: 'm-eq', name: 'eq', params: { bands: [{ type: 'highpass', hz: 25 }] } },
        {
          id: 'm-comp',
          name: 'compressor',
          params: { threshold_db: -24, ratio: 2, attack_ms: 10, release_ms: 150, knee_db: 4 },
        },
        { id: 'm-width', name: 'width', params: { width: 1.1 } },
        { id: 'm-gain', name: 'gain', params: { gain_db: 2 } },
        { id: 'm-limit', name: 'limiter', params: { ceiling_dbtp: -1, release_ms: 60 } },
      ],
    },
    automation: [
      {
        target: { send: 'key-bass', param: 'level_db' },
        points: [
          { time: 0, value: -12, curve: 'linear' },
          { time: 2, value: 0, curve: 'hold' },
        ],
      },
      {
        target: { device: 'pad-width', param: 'width' },
        points: [
          { time: 0, value: 0.5, curve: 'smooth' },
          { time: 1.5, value: 2, curve: 'hold' },
        ],
      },
    ],
  };
}

/** The project played twice in a row: what a loop of it must sound like, as one render. */
function unrolled(p: MusicProjectInput, times: number): MusicProjectInput {
  const L = p.until;
  const tracks = (p.tracks ?? []).map((t) => ({
    ...t,
    notes: Array.from({ length: times }, (_, k) =>
      (t.notes ?? []).map((n) => ({ ...n, start: n.start + k * L })),
    ).flat(),
    clips: Array.from({ length: times }, (_, k) =>
      (t.clips ?? []).map((c) => ({ ...c, at: c.at + k * L })),
    ).flat(),
  }));
  const automation = (p.automation ?? []).map((a) => ({
    ...a,
    points: Array.from({ length: times }, (_, k) =>
      a.points.map((pt) => ({ ...pt, time: pt.time + k * L })),
    ).flat(),
  }));
  return { ...p, until: L * times, tracks, automation };
}

const feed = (revision: number, p: MusicProjectInput, bars: number[]) => ({
  version: 1,
  track_id: 'sc_test',
  score_id: 'sc_test',
  revision,
  updated_at: '2026-12-18T00:00:00Z',
  loop: { from_beats: 0, until_beats: 8, from_seconds: 0, until_seconds: p.until },
  bars,
  project: engineProject(p),
  instruments: {},
  media: {},
});

// --- tests ----------------------------------------------------------------------------------

describe.skipIf(!ready)('live player', () => {
  let media: { sweep: string; loop: string; clip: string };
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cf-live-test-'));
    media = {
      sweep: await makeAudio('sweep', 'aevalsrc=0.5*sin(2*PI*(200+800*t)*t):s=48000', 1),
      loop: await makeAudio(
        'loop',
        'aevalsrc=0.4*sin(2*PI*220*t)+0.1*sin(2*PI*660*t)|0.3*sin(2*PI*221*t):s=48000',
        0.5,
      ),
      clip: await makeAudio('clip', 'anoisesrc=c=pink:a=0.3:seed=7,lowpass=f=3000', 1),
    };
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('sounds as cf-music: band levels within 2 dB, loudness within 0.5 LU, and a null', async () => {
    const fixtures: Record<string, { project: MusicProjectInput; dry: boolean }> = {
      piano_chords: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [
            {
              id: 'piano',
              devices: [{ id: 'gp', name: 'grand_piano' }],
              notes: [...chord(0, [48, 60, 64, 67], 0.9, 90), ...chord(1, [53, 57, 65, 69], 0.9)],
            },
          ],
        },
      },
      kit_808: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [{ id: 'd', devices: [{ id: 'k', name: 'kit_808' }], notes: drumPattern }],
        },
      },
      kit_acoustic: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [{ id: 'd', devices: [{ id: 'k', name: 'kit_acoustic' }], notes: drumPattern }],
        },
      },
      // Takes: repeated snares at one velocity (the layers either side), a guitar phrase whose
      // notes come round their four round robins. Live must choose what cf-music chooses.
      kit_studio_takes: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [
            {
              id: 'd',
              devices: [{ id: 'k', name: 'kit_studio' }],
              notes: hits(
                [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((t): [number, number, number] => [
                  t,
                  38,
                  100,
                ]),
              ),
            },
          ],
        },
      },
      hollowbody_takes: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [
            {
              id: 'g',
              devices: [{ id: 'gtr', name: 'hollowbody_guitar' }],
              notes: [57, 60, 57, 62, 57, 60, 57, 64].map((pitch, i) => ({
                start: i * 0.25,
                length: 0.2,
                pitch,
                velocity: 90,
              })),
            },
          ],
        },
      },
      // Glides on a synth (with glide_ms from the note before), a recorded instrument and a
      // kit; release zones on the piano and the guitar.
      glides_and_releases: {
        dry: false,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [
            {
              id: 'lead',
              devices: [
                { ...sinePad('lead-synth'), params: { ...sinePad('x').params, glide_ms: 80 } },
              ],
              notes: [
                {
                  start: 0,
                  length: 0.5,
                  pitch: 60,
                  velocity: 100,
                  glide: { pitch: 67, start: 0.1, length: 0.3 },
                },
                {
                  start: 0.6,
                  length: 0.8,
                  pitch: 64,
                  velocity: 100,
                  glide: { pitch: 62, start: 0, length: 0 },
                },
              ],
            },
            {
              id: 'keys',
              devices: [{ id: 'rh', name: 'rhodes' }],
              notes: [
                {
                  start: 0,
                  length: 1,
                  pitch: 55,
                  velocity: 90,
                  glide: { pitch: 57, start: 0.2, length: 0.6 },
                },
              ],
            },
            {
              id: 'piano',
              devices: [{ id: 'cg', name: 'concert_grand' }],
              notes: chord(0.25, [48, 55, 64], 0.6, 80),
            },
            {
              id: 'gtr',
              devices: [{ id: 'hb', name: 'hollowbody_guitar' }],
              notes: [57, 59].map((pitch, i) => ({
                start: 0.5 + i * 0.5,
                length: 0.3,
                pitch,
                velocity: 110,
              })),
            },
            {
              id: 'drop',
              devices: [{ id: 'k', name: 'kit_studio' }],
              notes: [
                {
                  start: 1,
                  length: 0.5,
                  pitch: 36,
                  velocity: 120,
                  glide: { pitch: 31, start: 0, length: 0.5 },
                },
              ],
            },
          ],
        },
      },
      // Recorded basses (release zones, retuned notes, ghost notes, a glide), the synthesised 808
      // bass sliding, and the plain names that link to recorded content.
      basses: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2.5,
          tracks: [
            {
              id: 'fingers',
              devices: [{ id: 'b', name: 'hollowbody_bass' }],
              notes: [28, 28, 31, 33, 40, 38].map((pitch, i) => ({
                start: i * 0.3,
                length: 0.25,
                pitch,
                velocity: 70 + i * 10,
                ...(i === 4 ? { glide: { pitch: 45, start: 0.05, length: 0.15 } } : {}),
              })),
            },
            {
              id: 'ghosts',
              devices: [{ id: 'g', name: 'hollowbody_bass_ghost' }],
              notes: hits([0.15, 0.45, 0.75].map((t): [number, number, number] => [t, 28, 50])),
            },
            {
              id: 'linked-bass',
              devices: [{ id: 'p', name: 'electric_bass' }],
              notes: [33, 33, 33, 33].map((pitch, i) => ({
                start: 1.8 + i * 0.1,
                length: 0.08,
                pitch,
                velocity: 100,
              })),
            },
            {
              id: 'upright',
              devices: [{ id: 'u', name: 'acoustic_bass' }],
              notes: [{ start: 0.2, length: 0.6, pitch: 36, velocity: 90 }],
            },
            {
              id: '808',
              devices: [{ id: 'e', name: 'bass_808' }],
              notes: [
                {
                  start: 1,
                  length: 1.2,
                  pitch: 28,
                  velocity: 120,
                  glide: { pitch: 31, start: 0.5, length: 0.3 },
                },
              ],
            },
          ],
        },
      },
      // Kits: a close kit with its room mics on a second part (the same takes), cymbals one
      // library borrows from another, the synthesised 808's takes, the linked kit_acoustic.
      kits: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 2,
          tracks: [
            { id: 'close', devices: [{ id: 'km', name: 'kit_modern' }], notes: drumPattern },
            {
              id: 'room',
              devices: [{ id: 'kr', name: 'kit_modern_room', params: { gain_db: -6 } }],
              notes: drumPattern,
            },
            { id: 'vintage', devices: [{ id: 'kv', name: 'kit_vintage' }], notes: drumPattern },
            {
              id: 'analogue',
              devices: [{ id: 'ka', name: 'kit_808_analogue' }],
              notes: hits(
                [0, 0.125, 0.25, 0.375, 0.5, 0.625].map((t): [number, number, number] => [
                  t,
                  42,
                  100,
                ]),
              ),
            },
            { id: 'linked', devices: [{ id: 'kl', name: 'kit_acoustic' }], notes: drumPattern },
          ],
        },
      },
      // Recorded sustains held past their loop's start and end (the baked crossfade), an
      // ensemble of layered sections, and a solo wind line.
      sustains: {
        dry: true,
        project: {
          sample_rate: 48000,
          until: 7,
          tracks: [
            {
              id: 'strings',
              devices: [{ id: 's', name: 'strings' }],
              notes: chord(0, [36, 48, 55, 64], 6.5, 90),
            },
            {
              id: 'brass',
              devices: [{ id: 'b', name: 'brass' }],
              notes: chord(1, [41, 53, 60], 2, 100),
            },
            {
              id: 'flute',
              devices: [{ id: 'f', name: 'flute' }],
              notes: [72, 74, 76, 79].map((pitch, i) => ({
                start: 3 + i * 0.4,
                length: 0.38,
                pitch,
                velocity: 100,
              })),
            },
          ],
        },
      },
      band_with_effects: { dry: false, project: band() },
      sends_groups_returns: { dry: false, project: sends() },
      automation: { dry: false, project: automation() },
      sampler_and_clips: { dry: false, project: samples(media.sweep, media.loop, media.clip) },
      mix_tools: { dry: false, project: mixTools() },
    };
    const report: Record<string, object> = {};
    const checks: (() => void)[] = [];
    for (const [name, { project, dry }] of Object.entries(fixtures)) {
      const p = engineProject(project);
      const music = await cfMusic(name, p);
      const live = await cfLive(name, p);
      expect(live.left.length).toBe(music.left.length);
      const bands = bandDiff(music, live);
      const lm = await measureLoudness(music.file);
      const ll = await measureLoudness(live.file);
      const lu = Math.abs((lm.integrated_lufs as number) - (ll.integrated_lufs as number));
      const residual = nullDb(music, live);
      report[name] = {
        band_diff_db: +bands.toFixed(4),
        lufs_music: lm.integrated_lufs,
        lufs_live: ll.integrated_lufs,
        lu_diff: +lu.toFixed(4),
        null_db: +residual.toFixed(1),
        latency: live.facts.latency,
        live_cpu_share: +live.facts.cpu_share.toFixed(4),
      };
      checks.push(() => {
        expect(lm.integrated_lufs, name).not.toBeNull();
        expect(bands, name).toBeLessThan(2);
        expect(lu, name).toBeLessThan(0.5);
        // Dry instruments are the same 24-bit samples; with effects and several parts the sums
        // add in another order (float rounding, about -140 dB).
        expect(residual, name).toBeLessThan(dry ? -200 : -120);
      });
    }
    console.log('cf-live parity', JSON.stringify(report, null, 1));
    for (const check of checks) check();
  }, 300_000);

  it('loops seamlessly: two passes are one render of the project played twice', async () => {
    // Tails ring over the wrap, effects keep their state, automation starts over.
    const project = automation();
    const pad = project.tracks?.[0];
    pad?.notes?.push({ start: 1.7, length: 0.6, pitch: 67, velocity: 100 }); // across the wrap
    project.tracks?.push({
      id: 'drums',
      devices: [{ id: 'k', name: 'kit_808' }],
      notes: drumPattern,
      sends: [{ id: 'drum-verb', to: 'verb', level_db: -12 }],
    });
    project.master = {
      devices: [{ id: 'm-limit', name: 'limiter', params: { ceiling_dbtp: -1, release_ms: 60 } }],
    };
    const music = await cfMusic('wrap', engineProject(unrolled(project, 2)));
    const live = await cfLive('wrap', engineProject(project), ['--loops', '2', '--block', '100']);
    expect(live.left.length).toBe(2 * 2 * SR);
    const whole = nullDb(music, live);
    const atWrap = nullDb(music, live, 2 * SR - 4800, 2 * SR + 4800);
    // The wrap sample itself: no step beyond what the music has there.
    const step = (w: Wav, i: number) => Math.abs((w.left[i] as number) - (w.left[i - 1] as number));
    console.log('cf-live wrap', JSON.stringify({ null_db: whole, null_at_wrap_db: atWrap }));
    expect(whole).toBeLessThan(-120);
    expect(atWrap).toBeLessThan(-120);
    expect(Math.abs(step(live, 2 * SR) - step(music, 2 * SR))).toBeLessThan(1e-3);
  }, 120_000);

  it('ramps a values-only version in over 20 ms without restarting a note', async () => {
    const v1: MusicProjectInput = {
      sample_rate: 48000,
      until: 4,
      tracks: [
        {
          id: 'tone',
          gain_db: -6,
          devices: [
            {
              id: 's',
              name: 'synth',
              params: {
                oscillators: [{ wave: 'sine', level: 0.5 }],
                amp_envelope: { attack_ms: 0, decay_ms: 0, sustain: 1, release_ms: 10 },
              },
            },
          ],
          notes: [{ start: 0, length: 3.9, pitch: 57, velocity: 127 }],
        },
      ],
    };
    const v2 = structuredClone(v1);
    (v2.tracks?.[0] as { gain_db: number }).gain_db = -18;
    const at = 1.3;
    const second = await writeFeed('ramp-v2', feed(2, v2, [0, 1, 2, 3]));
    const ref = await cfLive('ramp-ref', feed(1, v1, [0, 1, 2, 3]));
    const swap = await cfLive('ramp', feed(1, v1, [0, 1, 2, 3]), ['--apply', `${second}@${at}`]);
    expect(swap.facts.events[0]?.commit).toBe(1); // values only
    const from = Math.round(at * SR);
    // Before the change, the same samples.
    expect(nullDb(ref, swap, 0, from)).toBeLessThan(-200);
    const gainDb = (i: number) =>
      20 * Math.log10(Math.abs(swap.left[i] as number) / Math.abs(ref.left[i] as number));
    const usable = (i: number) => Math.abs(ref.left[i] as number) > 0.05;
    let first = -1;
    let t10 = -1;
    let t90 = -1;
    for (let i = from - 10; i < from + 0.1 * SR; i++) {
      if (!usable(i)) continue;
      const g = gainDb(i);
      if (first < 0 && g < -1e-4) first = i;
      if (t10 < 0 && g < -1.2) t10 = i;
      if (t90 < 0 && g < -10.8) t90 = i;
    }
    const rampMs = ((t90 - t10) / 0.8 / SR) * 1000;
    // After it, the same note at exactly 12 dB less: nothing restarted.
    let worst = 0;
    for (let i = from + 0.03 * SR; i < 3.8 * SR; i++)
      if (usable(i)) worst = Math.max(worst, Math.abs(gainDb(i) + 12));
    console.log(
      'cf-live ramp',
      JSON.stringify({
        starts_after_samples: first - from,
        ramp_ms: rampMs,
        worst_db_after: worst,
      }),
    );
    expect(first - from).toBeGreaterThanOrEqual(0);
    expect(first - from).toBeLessThan(128);
    expect(rampMs).toBeGreaterThan(18);
    expect(rampMs).toBeLessThan(22);
    expect(worst).toBeLessThan(1e-3);
  }, 120_000);

  it('swaps a structural version in at the next bar line, tails ringing on', async () => {
    const bars = [0, 0.5, 1, 1.5];
    const v1: MusicProjectInput = {
      sample_rate: 48000,
      until: 2,
      tracks: [
        {
          id: 'pad',
          devices: [
            sinePad('pad-synth'),
            {
              id: 'pad-verb',
              name: 'reverb',
              params: { size: 0.6, decay_seconds: 2, damping: 0.4, wet: 0.5, dry: 1 },
            },
            { id: 'pad-delay', name: 'delay', params: { time_ms: 180, feedback: 0.5, wet: 0.3 } },
          ],
          notes: chord(0, [48, 55], 1.95, 100),
        },
        {
          id: 'piano',
          devices: [{ id: 'gp', name: 'grand_piano' }],
          // A sustained chord across the bar line where the swap lands.
          notes: [...chord(0.25, [60, 64, 67], 1.6, 90), ...chord(1.5, [62, 65], 0.3, 80)],
        },
      ],
    };
    // The same music with one more (empty) track: a new graph that must sound the same.
    const same = structuredClone(v1);
    same.tracks?.push({ id: 'empty' });
    // New notes on every bar: they must start at the bar line after the commit, not before.
    const more = structuredClone(v1);
    more.tracks?.push({
      id: 'ticks',
      devices: [
        {
          id: 'n',
          name: 'synth',
          params: {
            oscillators: [{ wave: 'noise', level: 0.3 }],
            amp_envelope: { attack_ms: 0, decay_ms: 30, sustain: 0, release_ms: 0 },
          },
        },
      ],
      notes: bars.map((start) => ({ start, length: 0.05, pitch: 60, velocity: 127 })),
    });
    const at = 0.6;
    const ref = await cfLive('swap-ref', feed(1, v1, bars), ['--loops', '2']);
    const sameFile = await writeFeed('swap-same', feed(2, same, bars));
    const moreFile = await writeFeed('swap-more', feed(2, more, bars));
    const swapped = await cfLive('swap-same', feed(1, v1, bars), [
      ...['--loops', '2', '--apply', `${sameFile}@${at}`],
    ]);
    const added = await cfLive('swap-more', feed(1, v1, bars), [
      ...['--loops', '2', '--apply', `${moreFile}@${at}`],
    ]);
    expect(swapped.facts.events[0]?.commit).toBe(0); // a new graph
    // The old graph's notes and tails play on under the new one: no cut, no click.
    const equivalent = nullDb(ref, swapped);
    const aroundBar = nullDb(ref, swapped, 0.9 * SR, 1.1 * SR);
    // The new notes: nothing before the bar line at 1.0 (the one at 0.5 was already past),
    // then sound from its first sample.
    const bar = 1 * SR;
    let first = -1;
    let before = 0;
    for (let i = 0; i < 2 * SR; i++) {
      const d = Math.abs((added.left[i] as number) - (ref.left[i] as number));
      if (i < bar) before = Math.max(before, d);
      if (first < 0 && d > 1e-4) first = i;
    }
    const secondPass = nullDb(ref, added, 2 * SR, 2 * SR + 0.04 * SR);
    console.log(
      'cf-live swap',
      JSON.stringify({
        equivalent_null_db: equivalent,
        equivalent_null_around_bar_db: aroundBar,
        new_notes_first_sample: first,
        bar_sample: bar,
        largest_difference_before_bar: before,
        second_pass_first_bar_differs_db: secondPass,
      }),
    );
    expect(equivalent).toBeLessThan(-100);
    expect(aroundBar).toBeLessThan(-100);
    expect(before).toBeLessThan(1e-6);
    expect(first).toBe(bar);
    // In the next pass the new version plays from the loop's start: the tick at 0 is there.
    expect(secondPass).toBeGreaterThan(-20);
  }, 120_000);

  it('plays the same samples in the browser builds (WASM and plain JS) as natively', async () => {
    const p = automation();
    const live = await cfLive('web-native', feed(4, p, [0, 1]), ['--no-trim']);
    const results: Record<string, number> = {};
    for (const [file, wasm] of [
      ['cf-live-worklet-wasm.js', true],
      ['cf-live-worklet.js', false],
    ] as const) {
      const out = await playWorklet(join(LIVE_WEB, file), wasm, JSON.stringify(feed(4, p, [0, 1])));
      let worst = 0;
      for (let i = 0; i < live.left.length; i++)
        worst = Math.max(worst, Math.abs((out.left[i] as number) - (live.left[i] as number)));
      results[file] = worst;
      // 24-bit rounding of the native WAV, and libm's last bits.
      expect(worst, file).toBeLessThan(1e-5);
    }
    console.log('cf-live web vs native', JSON.stringify(results));
  }, 120_000);
});

/** Runs a worklet module as an AudioWorkletGlobalScope would (no fetch, window or process). */
interface WorkletProcessor {
  port: { onmessage: (e: { data: object }) => void };
  process: (inputs: unknown, outputs: Float32Array[][]) => boolean;
}
type WorkletClass = new (options: object) => WorkletProcessor;

async function playWorklet(
  file: string,
  wasm: boolean,
  feedText: string,
): Promise<{ left: Float32Array; right: Float32Array }> {
  const messages: { type: string }[] = [];
  const registered: { cls?: WorkletClass } = {};
  const context: Record<string, unknown> = {
    console,
    sampleRate: SR,
    setTimeout,
    AudioWorkletProcessor: class {
      port = { postMessage: (m: { type: string }) => messages.push(m), onmessage: null };
    },
    registerProcessor: (name: string, cls: WorkletClass) => {
      if (name === 'cf-live') registered.cls = cls;
    },
  };
  // The WASM build compiles with the host's WebAssembly; the plain-JS one must do without.
  if (wasm) context.WebAssembly = (globalThis as { WebAssembly?: unknown }).WebAssembly;
  vm.createContext(context);
  vm.runInContext(await readFile(file, 'utf8'), context, { filename: file });
  const Processor = registered.cls;
  if (!Processor) throw new Error(`${file} registered no cf-live processor`);
  const bytes = wasm ? await readFile(join(LIVE_WEB, 'cf-live.wasm')) : undefined;
  const p = new Processor({
    processorOptions: { sampleRate: SR, ...(bytes ? { wasm: bytes } : {}) },
  });
  for (let i = 0; i < 500 && !messages.some((m) => m.type === 'ready'); i++)
    await new Promise((r) => setTimeout(r, 10));
  const send = (data: object) => p.port.onmessage({ data });
  send({ type: 'prepare', feed: feedText });
  send({ type: 'commit' });
  send({ type: 'start' });
  const frames = 2 * SR;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let at = 0; at < frames; at += 128) {
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    p.process([], [[l, r]]);
    left.set(l.subarray(0, Math.min(128, frames - at)), at);
    right.set(r.subarray(0, Math.min(128, frames - at)), at);
  }
  const errors = messages.filter((m) => m.type === 'error');
  if (errors.length) throw new Error(`${file}: ${JSON.stringify(errors)}`);
  return { left, right };
}
