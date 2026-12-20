import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  CfError,
  musicContent,
  musicDevices,
  musicImpulses,
  type ParamDef,
} from '@cuttingfloor/schema';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BIN,
  checkMusicProject,
  fft,
  MUSIC_CONTENT,
  MUSIC_LIMITS,
  type MusicProjectInput,
  renderMusic,
} from '../src/index.ts';

// The music engine end to end: projects through renderMusic into cf-music and back, measured
// from the samples. Needs cf-music, its content and FFmpeg (the image has all three); skipped
// elsewhere unless CUTTINGFLOOR_REQUIRE_ENGINES says they must be there.

const exec = promisify(execFile);

async function have(): Promise<boolean> {
  try {
    await exec(BIN.ffmpeg, ['-version']);
    const { stdout } = await exec(BIN.music, ['catalog', '--content', MUSIC_CONTENT]);
    return stdout.includes('grand_piano') && stdout.includes('kit_909');
  } catch {
    return false;
  }
}
const ready = await have();
if (!ready && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error(
    'CUTTINGFLOOR_REQUIRE_ENGINES is set but cf-music, its content or FFmpeg is missing',
  );
}

const SR = 48000;
let dir = '';

// --- measuring ------------------------------------------------------------------------------

interface Wav {
  rate: number;
  left: Float64Array;
  right: Float64Array;
}

async function readWav(file: string): Promise<Wav> {
  const b = await readFile(file);
  let at = 12;
  let rate = 0;
  let bits = 0;
  let channels = 0;
  while (at < b.length) {
    const id = b.toString('ascii', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      channels = b.readUInt16LE(at + 10);
      rate = b.readUInt32LE(at + 12);
      bits = b.readUInt16LE(at + 22);
    } else if (id === 'data') {
      const frames = size / (channels * (bits / 8));
      const left = new Float64Array(frames);
      const right = new Float64Array(frames);
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < 2; c++) {
          const o = at + 8 + (i * channels + Math.min(c, channels - 1)) * 3;
          const v = b.readIntLE(o, 3) / 8388608;
          if (c === 0) left[i] = v;
          else right[i] = v;
        }
      }
      expect(bits).toBe(24);
      return { rate, left, right };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error(`no data in ${file}`);
}

const span = (x: Float64Array, from: number, until: number, rate = SR) =>
  x.subarray(Math.round(from * rate), Math.round(until * rate));

function rmsDb(x: Float64Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return 10 * Math.log10(s / Math.max(1, x.length) + 1e-30);
}

function peak(x: Float64Array): number {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p;
}

/** Frequency of a steady tone from its rising zero crossings (linear interpolation). */
function frequency(x: Float64Array, rate = SR): number {
  const crossings: number[] = [];
  for (let i = 1; i < x.length; i++) {
    const a = x[i - 1] as number;
    const b = x[i] as number;
    if (a < 0 && b >= 0) crossings.push(i - 1 + a / (a - b));
  }
  const first = crossings[0] as number;
  const last = crossings.at(-1) as number;
  return ((crossings.length - 1) * rate) / (last - first);
}

/** Level of one frequency (Goertzel), dB relative to a full-scale sine. */
function toneDb(x: Float64Array, hz: number, rate = SR): number {
  const w = (2 * Math.PI * hz) / rate;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1));
    const s = (x[i] as number) * hann + c * s1 - s2;
    s2 = s1;
    s1 = s;
  }
  const power = s1 * s1 + s2 * s2 - c * s1 * s2;
  return 20 * Math.log10((2 * Math.sqrt(power)) / (x.length * 0.5) + 1e-30);
}

/** Mean power spectrum (Hann, 8192-point frames, half overlap): power per bin. */
function spectrum(x: Float64Array): Float64Array {
  const n = 8192;
  const out = new Float64Array(n / 2);
  let frames = 0;
  for (let start = 0; start + n <= x.length; start += n / 2) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++)
      re[i] = (x[start + i] as number) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    fft(re, im);
    for (let k = 0; k < n / 2; k++)
      out[k] = (out[k] as number) + (re[k] as number) ** 2 + (im[k] as number) ** 2;
    frames++;
  }
  for (let k = 0; k < n / 2; k++) out[k] = (out[k] as number) / frames;
  return out;
}

/** Mean power in a sixth of an octave around hz, dB. */
function bandDb(power: Float64Array, hz: number, rate = SR): number {
  const bin = rate / 8192;
  const lo = Math.floor((hz * 2 ** (-1 / 12)) / bin);
  const hi = Math.ceil((hz * 2 ** (1 / 12)) / bin);
  let s = 0;
  for (let k = lo; k <= hi; k++) s += power[k] as number;
  return 10 * Math.log10(s / (hi - lo + 1));
}

/**
 * True peak by band-limited interpolation: each 8192-sample stretch (with 1024 either side, so
 * the edges do not matter) is upsampled 16x by zero-padding its spectrum. Linear.
 */
function truePeak(x: Float64Array): number {
  const n = 8192;
  const pad = 1024;
  const up = 16;
  let p = peak(x);
  for (let start = 0; start < x.length; start += n - 2 * pad) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (x[start + i - pad] as number) || 0;
    fft(re, im);
    const bigRe = new Float64Array(n * up);
    const bigIm = new Float64Array(n * up);
    for (let k = 0; k < n / 2; k++) {
      bigRe[k] = re[k] as number;
      bigIm[k] = im[k] as number;
      if (k > 0) {
        bigRe[n * up - k] = re[n - k] as number;
        bigIm[n * up - k] = im[n - k] as number;
      }
    }
    fft(bigRe, bigIm, true);
    for (let i = pad * up; i < (n - pad) * up; i++)
      p = Math.max(p, Math.abs(bigRe[i] as number) * up); // the inverse divides by n * up
  }
  return p;
}

const sha = async (file: string) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex');

// --- projects ------------------------------------------------------------------------------

const sineSynth = (id: string, level = 0.5, octave = 0) => ({
  id,
  name: 'synth',
  params: { oscillators: [{ wave: 'sine', level, octave }], amp_envelope: {} },
});

const tone = (id: string, pitch: number, start: number, length: number, extra = {}) => ({
  id,
  devices: [sineSynth(`${id}-synth`)],
  notes: [{ start, length, pitch, velocity: 127 }],
  ...extra,
});

/** A small song: kit, bass synth, piano and strings, reverb on a send, limiter on the master. */
function song(seconds: number): MusicProjectInput {
  const beat = 0.5;
  const beats = Math.floor(seconds / beat);
  const drums = [];
  const bass = [];
  const keys = [];
  for (let b = 0; b < beats; b++) {
    drums.push({ start: b * beat, length: 0.1, pitch: b % 2 ? 38 : 36, velocity: 110 });
    drums.push({ start: b * beat, length: 0.1, pitch: 42, velocity: 70 });
    drums.push({ start: b * beat + 0.25, length: 0.1, pitch: 42, velocity: 50 });
    bass.push({
      start: b * beat,
      length: 0.4,
      pitch: [36, 36, 41, 43][Math.floor(b / 2) % 4] as number,
      velocity: 100,
    });
    if (b % 4 === 0) {
      for (const p of [60, 64, 67])
        keys.push({ start: b * beat, length: 1.8, pitch: p, velocity: 80 });
    }
  }
  return {
    sample_rate: 48000,
    until: seconds,
    tracks: [
      {
        id: 'drums',
        devices: [{ id: 'kit', name: 'kit_808' }],
        notes: drums,
        sends: [{ id: 'drums-verb', to: 'verb', level_db: -18 }],
      },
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
                { wave: 'noise', level: 0.01 },
              ],
              filter: { type: 'lowpass', cutoff_hz: 500, resonance: 1.5, slope_db_per_octave: 24 },
              amp_envelope: { attack_ms: 2, decay_ms: 200, sustain: 0.6, release_ms: 60 },
              filter_envelope: { decay_ms: 150, sustain: 0, amount_octaves: 2 },
              gain_db: -6,
            },
          },
          { id: 'bass-sat', name: 'saturation', params: { drive_db: 6, wet: 0.5 } },
        ],
        notes: bass,
      },
      {
        id: 'keys',
        pan: -0.2,
        devices: [
          { id: 'piano', name: 'grand_piano' },
          { id: 'keys-chorus', name: 'chorus', params: { rate_hz: 0.7, depth: 0.4, wet: 0.3 } },
        ],
        notes: keys,
        sends: [{ id: 'keys-verb', to: 'verb', level_db: -9 }],
      },
      {
        id: 'pad',
        gain_db: -10,
        pan: 0.2,
        devices: [
          { id: 'strings', name: 'strings', params: { attack_ms: 300 } },
          { id: 'pad-delay', name: 'delay', params: { time_ms: 375, feedback: 0.3, wet: 0.2 } },
        ],
        notes: [{ start: 0, length: seconds - 0.5, pitch: 48, velocity: 90 }],
      },
      {
        id: 'verb',
        devices: [
          {
            id: 'verb-fx',
            name: 'reverb',
            params: { size: 0.7, decay_seconds: 2.5, wet: 1, dry: 0 },
          },
        ],
      },
    ],
    master: {
      devices: [
        {
          id: 'master-eq',
          name: 'eq',
          params: { bands: [{ type: 'highpass', hz: 30, slope_db_per_octave: 24 }] },
        },
        { id: 'master-limiter', name: 'limiter', params: { ceiling_dbtp: -1 } },
      ],
    },
  };
}

async function render(
  name: string,
  project: MusicProjectInput,
  extra: Parameters<typeof renderMusic>[2] = {},
) {
  const file = join(dir, `${name}.${extra.format ?? 'wav'}`);
  const r = await renderMusic(project, file, extra);
  return { ...r, wav: extra.format === 'mp3' ? null : await readWav(file) };
}

async function makeTone(name: string, filter: string, seconds: number): Promise<string> {
  const file = join(dir, `${name}.wav`);
  await exec(BIN.ffmpeg, [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    filter,
    '-t',
    String(seconds),
    '-ar',
    '48000',
    '-c:a',
    'pcm_s24le',
    file,
  ]);
  return file;
}

// --- tests ----------------------------------------------------------------------------------

describe.skipIf(!ready)('music engine', () => {
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cf-music-test-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('renders a song to non-silent audio of the length asked for, with its facts', async () => {
    const r = await render('song', song(6));
    expect(r.frames).toBe(6 * SR);
    expect(r.length_seconds).toBe(6);
    expect(r.wav?.left.length).toBe(6 * SR);
    expect(r.ends_seconds).toBeUndefined();
    expect(r.sample_peak_dbfs).toBeGreaterThan(-20);
    expect(r.loudness.integrated_lufs).toBeGreaterThan(-40);
    expect(r.loudness.true_peak_dbtp).toBeLessThanOrEqual(-1);
    expect(r.clipped_samples).toBe(0);
    // Every second has sound in it.
    for (let s = 0; s < 6; s++)
      expect(rmsDb(span(r.wav?.left as Float64Array, s, s + 1))).toBeGreaterThan(-40);
  }, 120_000);

  it('plays a sine note at A4 at 440 Hz, and pitch 69.5 a quarter-tone above', async () => {
    for (const [pitch, hz] of [
      [69, 440],
      [69.5, 440 * 2 ** (0.5 / 12)],
      [60, 261.6255653],
    ] as const) {
      const r = await render(`sine-${pitch}`, {
        sample_rate: 48000,
        until: 1.5,
        tracks: [tone('a', pitch, 0, 1.5)],
      });
      const f = frequency(span(r.wav?.left as Float64Array, 0.2, 1.3));
      expect(f).toBeCloseTo(hz, 2);
      // Level 0.5, velocity 127, gains 0: the synth's -12 dB of headroom under -6 dB.
      expect(r.sample_peak_dbfs).toBeCloseTo(-18.0206, 3);
    }
    // The same at 44.1 kHz.
    const r = await render('sine-44k', {
      sample_rate: 44100,
      until: 1,
      tracks: [tone('a', 69, 0, 1)],
    });
    expect(r.frames).toBe(44100);
    expect(frequency(span(r.wav?.left as Float64Array, 0.1, 0.9, 44100), 44100)).toBeCloseTo(
      440,
      2,
    );
  }, 120_000);

  it('renders each track alone, and the parts add up to the whole', async () => {
    const project: MusicProjectInput = {
      sample_rate: 48000,
      until: 1,
      tracks: [
        tone('low', 57, 0, 1),
        tone('high', 81, 0, 1),
        tone('mid', 69, 0, 1, { gain_db: -6 }),
      ],
    };
    const full = await render('alone-full', project);
    const sum = new Float64Array(SR);
    for (const [id, hz] of [
      ['low', 220],
      ['high', 880],
      ['mid', 440],
    ] as const) {
      const r = await render(`alone-${id}`, { ...project, alone: [id] });
      const x = r.wav?.left as Float64Array;
      expect(frequency(span(x, 0.1, 0.9))).toBeCloseTo(hz, 1);
      for (let i = 0; i < SR; i++) sum[i] = (sum[i] as number) + (x[i] as number);
    }
    let worst = 0;
    for (let i = 0; i < SR; i++)
      worst = Math.max(worst, Math.abs((sum[i] as number) - (full.wav?.left[i] as number)));
    expect(worst).toBeLessThan(1e-6);
  }, 120_000);

  it('renders a range as the same samples the whole render has there', async () => {
    const full = await render('range-full', song(4));
    const part = await render('range-part', { ...song(4), from: 1.25, until: 2.5 });
    expect(part.frames).toBe(1.25 * SR);
    expect(part.from_seconds).toBe(1.25);
    const a = span(full.wav?.left as Float64Array, 1.25, 2.5);
    const b = part.wav?.left as Float64Array;
    expect(Buffer.from(b.buffer).equals(Buffer.from(Float64Array.from(a).buffer))).toBe(true);
  }, 120_000);

  it('runs a tail on until the sound falls under tail_db, later with a longer reverb', async () => {
    const withVerb = (decay: number): MusicProjectInput => ({
      sample_rate: 48000,
      until: 1,
      tail_db: -60,
      tracks: [
        {
          ...tone('a', 69, 0, 1),
          devices: [
            sineSynth('a-synth'),
            { id: 'verb', name: 'reverb', params: { decay_seconds: decay, wet: 0.5, dry: 1 } },
          ],
        },
      ],
    });
    const short = await render('tail-short', withVerb(0.3));
    const long = await render('tail-long', withVerb(3));
    expect(short.ends_seconds).toBeGreaterThan(1);
    expect(long.ends_seconds).toBeGreaterThan((short.ends_seconds as number) + 1);
    expect(long.tail_capped).toBe(false);
    expect(long.length_seconds).toBeCloseTo(long.ends_seconds as number, 6);
    // Past ends_seconds nothing is over -60 dB; just before it, something is.
    const x = long.wav?.left as Float64Array;
    expect(
      peak(span(x, (long.ends_seconds as number) - 0.05, long.ends_seconds as number)),
    ).toBeGreaterThan(10 ** -3);
    // A note that would start inside the tail does not start: only what rings on is heard.
    const late = await render('tail-late', {
      ...withVerb(0.3),
      tracks: [
        {
          ...tone('a', 69, 0, 0.5),
          notes: [
            { start: 0, length: 0.5, pitch: 69, velocity: 127 },
            { start: 1.2, length: 0.5, pitch: 81, velocity: 127 },
          ],
        },
      ],
    });
    expect(late.ends_seconds).toBeLessThan(1.01);
    // Without tail_db the render stops exactly at until.
    const { tail_db: _, ...noTail } = withVerb(3);
    const cut = await render('tail-none', noTail);
    expect(cut.frames).toBe(SR);
    expect(cut.ends_seconds).toBeUndefined();
  }, 120_000);

  it('moves a track level along its automation: linear, smooth and hold', async () => {
    const r = await render('automation', {
      sample_rate: 48000,
      until: 3,
      tracks: [tone('a', 69, 0, 3)],
      automation: [
        {
          target: { track: 'a', param: 'gain_db' },
          points: [
            { time: 0, value: -40, curve: 'linear' },
            { time: 1, value: 0, curve: 'hold' },
            { time: 2, value: -20, curve: 'smooth' },
            { time: 3, value: 0, curve: 'linear' },
          ],
        },
      ],
    });
    const x = r.wav?.left as Float64Array;
    // A level 0.5 sine is -9.03 dB RMS, 12 dB down in the synth (-21.03); the gain is added.
    // Ten periods of 440 Hz either side, so the window holds whole cycles.
    const level = (t: number) => rmsDb(span(x, t - 10 / 440, t + 10 / 440)) + 21.0309;
    expect(level(0.25)).toBeCloseTo(-30, 0);
    expect(level(0.75)).toBeCloseTo(-10, 0);
    expect(level(1.5)).toBeCloseTo(0, 1); // held at 0 until the step at 2 s
    expect(level(1.97)).toBeCloseTo(0, 1);
    expect(level(2.03)).toBeCloseTo(-20 + 20 * 0.5 * (1 - Math.cos(Math.PI * 0.03)), 0);
    expect(level(2.5)).toBeCloseTo(-10, 0); // halfway through the smooth rise
  }, 120_000);

  it('sends a share of a track to another, before or after its own gain', async () => {
    const project = (before: boolean): MusicProjectInput => ({
      sample_rate: 48000,
      until: 1,
      tracks: [
        // Its own output is silenced by its gain; only the send can carry it.
        tone('a', 69, 0, 1, {
          gain_db: -120,
          sends: [{ id: 'a-to-b', to: 'b', level_db: -6, before_gain: before }],
        }),
        { id: 'b', devices: [{ id: 'b-gain', name: 'gain', params: { gain_db: 0 } }] },
      ],
    });
    const pre = await render('send-pre', project(true));
    expect(peak(span(pre.wav?.left as Float64Array, 0.1, 0.9))).toBeCloseTo(
      0.5 * 10 ** (-12 / 20) * 10 ** (-6 / 20),
      4,
    );
    const post = await render('send-post', project(false));
    expect(peak(post.wav?.left as Float64Array)).toBeLessThan(1e-5);
    // The send's level follows its automation.
    const moving = await render('send-auto', {
      ...project(true),
      automation: [
        {
          target: { send: 'a-to-b', param: 'level_db' },
          points: [
            { time: 0, value: -40, curve: 'linear' },
            { time: 1, value: 0, curve: 'linear' },
          ],
        },
      ],
    });
    const m = moving.wav?.left as Float64Array;
    expect(rmsDb(span(m, 0.7, 0.8)) - rmsDb(span(m, 0.2, 0.3))).toBeCloseTo(20, 0);
  }, 120_000);

  it('groups tracks under one track: its effects and level act on all of them', async () => {
    const r = await render('group', {
      sample_rate: 48000,
      until: 1,
      tracks: [
        tone('a', 57, 0, 1, { output: 'g' }),
        tone('b', 81, 0, 1, { output: 'g' }),
        {
          id: 'g',
          gain_db: -6,
          devices: [
            {
              id: 'g-lp',
              name: 'filter',
              params: { type: 'lowpass', cutoff_hz: 440, slope_db_per_octave: 48 },
            },
          ],
        },
      ],
    });
    const x = span(r.wav?.left as Float64Array, 0.2, 0.9);
    // 220 Hz passes the group's low-pass, at the group's -6 dB; 880 Hz, an octave past 440, is cut 48 dB more.
    expect(toneDb(x, 220)).toBeCloseTo(-6.02 - 12 - 6, 0);
    expect(toneDb(x, 880)).toBeLessThan(-6.02 - 12 - 6 - 40);
  }, 120_000);

  it('plays a sampler at its root note, shifted by pitch, as slices, and as one-shots', async () => {
    const a440 = await makeTone('a440', 'sine=frequency=440:sample_rate=48000', 2);
    const sampler = (
      params: Record<string, unknown>,
      notes: Array<[number, number, number]>,
    ): MusicProjectInput => ({
      sample_rate: 48000,
      until: 3,
      tracks: [
        {
          id: 's',
          devices: [
            { id: 'smp', name: 'sampler', params: { file: a440, root_note: 69, ...params } },
          ],
          notes: notes.map(([start, length, pitch]) => ({ start, length, pitch, velocity: 127 })),
        },
      ],
    });
    const shifted = await render(
      'sampler-pitch',
      sampler({}, [
        [0, 0.9, 69],
        [1, 0.9, 81],
        [2, 0.9, 69.5],
      ]),
    );
    const x = shifted.wav?.left as Float64Array;
    expect(frequency(span(x, 0.1, 0.8))).toBeCloseTo(440, 1);
    expect(frequency(span(x, 1.1, 1.8))).toBeCloseTo(880, 1);
    expect(frequency(span(x, 2.1, 2.8))).toBeCloseTo(440 * 2 ** (0.5 / 12), 1);
    // At its root note it plays the file's own samples (ffmpeg wrote a 0.125-amplitude sine).
    expect(peak(span(x, 0.1, 0.8))).toBeCloseTo(0.125, 3);

    // Slices: a file of three tones, one slice each; a pitch with no slice is silent.
    const steps = await makeTone(
      'steps',
      'aevalsrc=if(lt(t\\,0.5)\\,0.3*sin(2*PI*200*t)\\,if(lt(t\\,1)\\,0.3*sin(2*PI*400*t)\\,0.3*sin(2*PI*800*t))):s=48000',
      1.5,
    );
    const sliced = await render('sampler-slices', {
      sample_rate: 48000,
      until: 2,
      tracks: [
        {
          id: 's',
          devices: [
            {
              id: 'smp',
              name: 'sampler',
              params: {
                file: steps,
                slices: [
                  { note: 36, source_in_seconds: 0, source_out_seconds: 0.5 },
                  { note: 38, source_in_seconds: 0.5, source_out_seconds: 1 },
                  { note: 42, source_in_seconds: 1, source_out_seconds: 1.5 },
                ],
              },
            },
          ],
          notes: [
            { start: 0, length: 0.4, pitch: 42, velocity: 127 },
            { start: 0.5, length: 0.4, pitch: 36, velocity: 127 },
            { start: 1, length: 0.4, pitch: 38, velocity: 127 },
            { start: 1.5, length: 0.4, pitch: 40, velocity: 127 },
          ],
        },
      ],
    });
    const s = sliced.wav?.left as Float64Array;
    expect(frequency(span(s, 0.05, 0.35))).toBeCloseTo(800, 0);
    expect(frequency(span(s, 0.55, 0.85))).toBeCloseTo(200, 0);
    expect(frequency(span(s, 1.05, 1.35))).toBeCloseTo(400, 0);
    expect(peak(span(s, 1.5, 2))).toBe(0);

    // one_shot plays the whole range whatever the note length; otherwise the note's length.
    const held = await render('sampler-held', sampler({ source_out_seconds: 1 }, [[0, 0.2, 69]]));
    expect(peak(span(held.wav?.left as Float64Array, 0.25, 0.9))).toBe(0);
    const shot = await render(
      'sampler-shot',
      sampler({ source_out_seconds: 1, one_shot: true }, [[0, 0.2, 69]]),
    );
    expect(peak(span(shot.wav?.left as Float64Array, 0.25, 0.95))).toBeCloseTo(0.125, 3);
    expect(peak(span(shot.wav?.left as Float64Array, 1.01, 2))).toBe(0);
  }, 120_000);

  it('sounds every instrument on a track for every note', async () => {
    const r = await render('layered', {
      sample_rate: 48000,
      until: 1,
      tracks: [
        {
          id: 'two',
          devices: [sineSynth('low', 0.3), sineSynth('high', 0.2, 1)],
          notes: [{ start: 0, length: 1, pitch: 69, velocity: 127 }],
        },
      ],
    });
    const x = span(r.wav?.left as Float64Array, 0.1, 0.9);
    expect(toneDb(x, 440)).toBeCloseTo(20 * Math.log10(0.3) - 12, 0);
    expect(toneDb(x, 880)).toBeCloseTo(20 * Math.log10(0.2) - 12, 0);
  }, 120_000);

  it('filters at real 12, 24 and 48 dB per octave slopes', async () => {
    const slopes: Record<string, number> = {};
    for (const type of ['lowpass', 'highpass'] as const) {
      for (const slope of [12, 24, 48]) {
        const r = await render(`slope-${type}-${slope}`, {
          sample_rate: 48000,
          until: 6,
          tracks: [
            {
              id: 'noise',
              devices: [
                {
                  id: 'n',
                  name: 'synth',
                  params: { oscillators: [{ wave: 'noise', level: 0.5 }], amp_envelope: {} },
                },
                {
                  id: 'f',
                  name: 'filter',
                  params: {
                    type,
                    cutoff_hz: type === 'lowpass' ? 1000 : 4000,
                    slope_db_per_octave: slope,
                  },
                },
              ],
              notes: [{ start: 0, length: 6, pitch: 60, velocity: 127 }],
            },
          ],
        });
        const p = spectrum(r.wav?.left as Float64Array);
        // One and two octaves into the stopband (2 and 4 kHz past a 1 kHz low-pass; 2 and 1 kHz
        // under a 4 kHz high-pass), where a Butterworth of that order falls 11.8, 24.1 or 48.2 dB.
        const measured =
          type === 'lowpass'
            ? bandDb(p, 2000) - bandDb(p, 4000)
            : bandDb(p, 2000) - bandDb(p, 1000);
        slopes[`${type} ${slope}`] = Math.round(measured * 100) / 100;
        expect(measured).toBeGreaterThan(slope - 1.5);
        expect(measured).toBeLessThan(slope + 1.5);
      }
    }
    console.log(`filter slopes, dB per octave: ${JSON.stringify(slopes)}`);
  }, 300_000);

  it('holds a true-peak ceiling: nothing between samples passes it either', async () => {
    const hot: MusicProjectInput = {
      sample_rate: 48000,
      until: 3,
      tracks: [
        {
          id: 'loud',
          gain_db: 12,
          devices: [
            {
              id: 'loud-synth',
              name: 'synth',
              params: {
                oscillators: [
                  { wave: 'saw', level: 0.8 },
                  { wave: 'square', octave: 1, detune_cents: 3, level: 0.5 },
                ],
                amp_envelope: {},
              },
            },
            { id: 'loud-piano', name: 'grand_piano', params: { gain_db: 12 } },
          ],
          notes: [60, 64, 67, 71, 74].map((p, i) => ({
            start: i * 0.4,
            length: 1.5,
            pitch: p,
            velocity: 127,
          })),
        },
      ],
      master: {
        devices: [{ id: 'lim', name: 'limiter', params: { ceiling_dbtp: -1, release_ms: 50 } }],
      },
    };
    const r = await render('limiter', hot);
    const ceiling = 10 ** (-1 / 20);
    const x = r.wav as { left: Float64Array; right: Float64Array };
    const tp = Math.max(truePeak(x.left), truePeak(x.right));
    console.log(
      `limiter: true peak ${(20 * Math.log10(tp)).toFixed(3)} dBTP under a -1 dBTP ceiling`,
    );
    expect(tp).toBeLessThanOrEqual(ceiling);
    expect(r.loudness.true_peak_dbtp).toBeLessThanOrEqual(-1);
    // It was limiting: without the limiter the same project goes far over.
    const free = await render('limiter-off', { ...hot, master: { devices: [] } });
    expect(free.sample_peak_dbfs).toBeGreaterThan(6);
    expect(free.clipped_samples).toBeGreaterThan(0);
  }, 120_000);

  it('stretches a clip to a new length with its pitch kept', async () => {
    const a440 = await makeTone('a440-clip', 'sine=frequency=440:sample_rate=48000', 2);
    const r = await render('stretch', {
      sample_rate: 48000,
      until: 4,
      tracks: [{ id: 'c', clips: [{ file: a440, at: 0.5, from: 0, until: 2, stretch_to: 3 }] }],
    });
    const x = r.wav?.left as Float64Array;
    expect(frequency(span(x, 1, 3))).toBeCloseTo(440, 0);
    expect(rmsDb(span(x, 0, 0.45))).toBeLessThan(-100);
    expect(rmsDb(span(x, 3.3, 3.4))).toBeGreaterThan(-30);
    expect(rmsDb(span(x, 3.55, 4))).toBeLessThan(-60);
    // Unstretched, the clip plays its own samples at its place, for its own length.
    const plain = await render('clip', {
      sample_rate: 48000,
      until: 3,
      tracks: [{ id: 'c', clips: [{ file: a440, at: 0.5, from: 0.5, until: 1.5, gain_db: -6 }] }],
    });
    const y = plain.wav?.left as Float64Array;
    expect(peak(span(y, 0.6, 1.4))).toBeCloseTo(0.125 * 10 ** (-6 / 20), 3);
    expect(peak(span(y, 1.5, 3))).toBe(0);
  }, 120_000);

  it('lines up sound through latency (a limiter on one track, none on the other)', async () => {
    for (const rate of [48000, 44100] as const) {
      const click = { start: 1, length: 0.01, pitch: 36, velocity: 127 };
      const r = await render(`latency-${rate}`, {
        sample_rate: rate,
        until: 2,
        tracks: [
          {
            id: 'a',
            devices: [
              { id: 'ka', name: 'kit_909' },
              { id: 'la', name: 'limiter', params: { ceiling_dbtp: -0.1 } },
            ],
            notes: [click],
          },
          { id: 'b', pan: 1, devices: [{ id: 'kb', name: 'kit_909' }], notes: [click] },
        ],
      });
      const x = r.wav as { left: Float64Array; right: Float64Array };
      const first = (y: Float64Array) => y.findIndex((v) => Math.abs(v) > 1e-4);
      // The limited track is alone on the left (b is panned right): its click lands with b's.
      expect(first(x.left)).toBe(first(x.right));
      expect(first(x.right) - rate).toBeGreaterThanOrEqual(0);
      expect(first(x.right) - rate).toBeLessThan(48);
    }
  }, 120_000);

  it('renders the same samples and bytes every time', async () => {
    const files = [];
    for (let i = 0; i < 3; i++) files.push((await render(`same-${i}`, song(4))).file);
    const hashes = await Promise.all(files.map(sha));
    expect(new Set(hashes).size).toBe(1);
  }, 120_000);

  it('renders MP3 from the WAV', async () => {
    const r = await render(
      'mp3',
      { sample_rate: 48000, until: 1, tracks: [tone('a', 69, 0, 1)] },
      { format: 'mp3' },
    );
    const { stdout } = await exec(BIN.ffprobe, [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,sample_rate',
      '-of',
      'json',
      r.file,
    ]);
    expect(JSON.parse(stdout).streams[0]).toMatchObject({
      codec_name: 'mp3',
      sample_rate: '48000',
    });
    expect(r.loudness.true_peak_dbtp).toBeCloseTo(-18, 0);
  }, 120_000);

  it('refuses a wrong project with a typed error naming what was wrong, before rendering', async () => {
    const base = (): MusicProjectInput => ({
      sample_rate: 48000,
      until: 1,
      tracks: [tone('a', 69, 0, 1)],
    });
    const cases: Array<[string, MusicProjectInput, string, RegExp]> = [
      ['rate', { ...base(), sample_rate: 22050 as 44100 }, 'bad_request', /sample_rate/],
      [
        'device',
        { ...base(), tracks: [{ id: 'a', devices: [{ id: 'x', name: 'theremin' }] }] },
        'bad_request',
        /unknown device theremin/,
      ],
      [
        'param',
        {
          ...base(),
          tracks: [
            { id: 'a', devices: [{ id: 'x', name: 'reverb', params: { size: 0.5, colour: 1 } }] },
          ],
        },
        'bad_request',
        /tracks\[0\]\.devices\[0\]\.params/,
      ],
      [
        'range',
        {
          ...base(),
          tracks: [
            {
              id: 'a',
              devices: [{ id: 'x', name: 'filter', params: { type: 'lowpass', cutoff_hz: 90000 } }],
            },
          ],
        },
        'bad_request',
        /cutoff_hz/,
      ],
      [
        'velocity',
        {
          ...base(),
          tracks: [
            { ...tone('a', 69, 0, 1), notes: [{ start: 0, length: 1, pitch: 60, velocity: 0 }] },
          ],
        },
        'bad_request',
        /velocity/,
      ],
      [
        'missing file',
        { ...base(), tracks: [{ id: 'a', clips: [{ file: join(dir, 'nothing.wav'), at: 0 }] }] },
        'not_found',
        /nothing\.wav/,
      ],
      [
        'loop',
        {
          ...base(),
          tracks: [
            { id: 'a', output: 'b' },
            { id: 'b', output: 'a' },
          ],
        },
        'bad_request',
        /loops back/,
      ],
      [
        'output',
        { ...base(), tracks: [{ id: 'a', output: 'nowhere' }] },
        'bad_request',
        /no track nowhere/,
      ],
      [
        'order',
        {
          ...base(),
          tracks: [
            {
              id: 'a',
              devices: [{ id: 'g', name: 'gain', params: { gain_db: 0 } }, sineSynth('s')],
              notes: [{ start: 0, length: 1, pitch: 60, velocity: 1 }],
            },
          ],
        },
        'bad_request',
        /instruments come first/,
      ],
      [
        'no instrument',
        {
          ...base(),
          tracks: [{ id: 'a', notes: [{ start: 0, length: 1, pitch: 60, velocity: 100 }] }],
        },
        'bad_request',
        /no instrument/,
      ],
      [
        'automation param',
        {
          ...base(),
          automation: [
            {
              target: { device: 'a-synth', param: 'filter.colour' },
              points: [{ time: 0, value: 1, curve: 'linear' }],
            },
          ],
        },
        'bad_request',
        /no automatable param filter\.colour/,
      ],
      [
        'automation value',
        {
          ...base(),
          automation: [
            {
              target: { track: 'a', param: 'pan' },
              points: [{ time: 0, value: 3, curve: 'linear' }],
            },
          ],
        },
        'bad_request',
        /out of range/,
      ],
      [
        'too long',
        { ...base(), until: MUSIC_LIMITS.renderSeconds + 1 },
        'limit_exceeded',
        /over the limit/,
      ],
    ];
    for (const [name, project, code, message] of cases) {
      const out = join(dir, `bad-${name.replace(/ /g, '-')}.wav`);
      const error = await renderMusic(project, out).then(
        () => null,
        (e: unknown) => e,
      );
      expect(error, name).toBeInstanceOf(CfError);
      expect((error as CfError).code, name).toBe(code);
      expect((error as CfError).message, name).toMatch(message);
      await expect(access(out), name).rejects.toThrow();
    }
  }, 120_000);

  it('never answers a bad project with exit 0 and silence, even unchecked by TypeScript', async () => {
    const good = {
      version: 1,
      sample_rate: 48000,
      from: 0,
      until: 1,
      tracks: [
        {
          id: 'a',
          gain_db: 0,
          pan: 0,
          output: 'master',
          sends: [],
          clips: [],
          devices: [
            {
              id: 's',
              name: 'synth',
              params: {
                oscillators: [{ wave: 'sine', octave: 0, detune_cents: 0, level: 0.5 }],
                amp_envelope: { attack_ms: 0, decay_ms: 0, sustain: 1, release_ms: 0 },
                glide_ms: 0,
                gain_db: 0,
              },
            },
          ],
          notes: [{ start: 0, length: 1, pitch: 69, velocity: 127 }],
        },
      ],
    };
    // Each takes the good project apart as plain JSON.
    type Json = Record<string, unknown>;
    const track = (p: Json) => (p.tracks as Json[])[0] as Json;
    const synth = (p: Json) => (track(p).devices as Json[])[0] as Json;
    const params = (p: Json) => synth(p).params as Json;
    const bad: Record<string, (p: Json) => void> = {
      'missing file': (p) => {
        track(p).clips = [{ file: join(dir, 'gone.wav'), at: 0, from: 0, gain_db: 0 }];
      },
      'unknown device': (p) => {
        synth(p).name = 'synthesiser';
      },
      'unknown param': (p) => {
        params(p).warmth = 1;
      },
      'missing param': (p) => {
        delete params(p).glide_ms;
      },
      'out of range': (p) => {
        ((params(p).oscillators as Json[])[0] as Json).level = 2;
      },
      'wrong type': (p) => {
        ((track(p).notes as Json[])[0] as Json).pitch = 'A4';
      },
      'unknown field': (p) => {
        p.tempo = 120;
      },
    };
    const ok = join(dir, 'raw-ok.wav');
    await writeFile(join(dir, 'raw-ok.json'), JSON.stringify(good));
    await exec(BIN.music, ['render', join(dir, 'raw-ok.json'), ok, '--content', MUSIC_CONTENT]);
    expect(peak((await readWav(ok)).left)).toBeGreaterThan(0.1);
    for (const [name, change] of Object.entries(bad)) {
      const p = structuredClone(good) as unknown as Json;
      change(p);
      const json = join(dir, `raw-${name.replace(/ /g, '-')}.json`);
      const out = join(dir, `raw-${name.replace(/ /g, '-')}.wav`);
      await writeFile(json, JSON.stringify(p));
      const result = await exec(BIN.music, ['render', json, out, '--content', MUSIC_CONTENT]).then(
        () => ({ code: 0, stdout: '' }),
        (e: { code: number; stdout: string }) => e,
      );
      expect(result.code, name).toBe(2);
      const error = JSON.parse(result.stdout.trim().split('\n').at(-1) ?? '{}').error;
      expect(error.code, name).toMatch(/bad_request|not_found/);
      expect(error.message.length, name).toBeGreaterThan(10);
      await expect(access(out), name).rejects.toThrow();
    }
  }, 120_000);

  it('keeps the synth 12 dB under full scale, the level the recorded instruments peak at', async () => {
    const r = await render('synth-headroom', {
      sample_rate: 48000,
      until: 1,
      tracks: [tone('a', 57, 0, 1, { devices: [sineSynth('a-synth', 1)] })],
    });
    expect(musicContent().peak_db).toBe(-12);
    expect(r.sample_peak_dbfs).toBeCloseTo(-12, 2);
    expect(r.clipped_samples).toBe(0);
  }, 120_000);

  it('plays every device of a long chain: more than four on the master, sixteen on a track', async () => {
    const gains = (prefix: string, n: number, each: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `${prefix}${i}`,
        name: 'gain',
        params: { gain_db: each },
      }));
    const r = await render('long-chains', {
      sample_rate: 48000,
      until: 1,
      tracks: [
        // 15 effects after the synth, and a send: the track holds more than 16 plugins.
        tone('a', 57, 0, 1, {
          devices: [sineSynth('a-synth', 1), ...gains('t', 15, -1)],
          sends: [{ id: 'a-b', to: 'b', level_db: -120 }],
        }),
        { id: 'b', devices: [{ id: 'b-gain', name: 'gain', params: { gain_db: 0 } }] },
      ],
      // Eight on the master, the last a limiter that must hold its ceiling.
      master: {
        devices: [
          ...gains('m', 7, 4),
          { id: 'lim', name: 'limiter', params: { ceiling_dbtp: -3 } },
        ],
      },
    });
    // -12 dBFS, 15 dB down on the track, 28 dB up on the master: +1 dBFS into the limiter.
    expect(r.loudness.true_peak_dbtp).toBeLessThanOrEqual(-3);
    expect(r.sample_peak_dbfs).toBeGreaterThan(-3.5);
  }, 120_000);

  it('keys a compressor from another part (sidechain), on a part and on the master', async () => {
    const kicks = [0.5, 1.5].map((start) => ({ start, length: 0.1, pitch: 36, velocity: 127 }));
    const comp = (id: string) => ({
      id,
      name: 'compressor',
      params: { threshold_db: -40, ratio: 10, attack_ms: 1, release_ms: 80 },
    });
    const project = (keyed: boolean, onMaster: boolean): MusicProjectInput => ({
      sample_rate: 48000,
      until: 2,
      tracks: [
        tone('bass', 45, 0, 2, {
          devices: [sineSynth('bass-synth', 1), ...(onMaster ? [] : [comp('duck')])],
        }),
        {
          id: 'kick',
          // Silent itself: only its key (taken before its gain) reaches the compressor.
          gain_db: -120,
          devices: [{ id: 'kit', name: 'kit_808' }],
          notes: kicks,
          sends: keyed ? [{ id: 'key', to: 'duck', level_db: 0, before_gain: true }] : [],
        },
      ],
      master: { devices: onMaster ? [comp('duck')] : [] },
    });
    for (const onMaster of [false, true]) {
      const where = onMaster ? 'master' : 'part';
      const keyed = (await render(`key-${where}`, project(true, onMaster))).wav as Wav;
      const level = (a: number, b: number) => rmsDb(span(keyed.left, a, b));
      // Between kicks the bass passes untouched (the key is silent there); under a kick it ducks.
      expect(level(0.2, 0.45), where).toBeCloseTo(-12 - 3.01, 1);
      expect(level(0.52, 0.6), where).toBeLessThan(level(0.2, 0.45) - 10);
      expect(level(1.52, 1.6), where).toBeLessThan(level(1.2, 1.45) - 10);
    }
    // Unkeyed, the same compressor hears the bass itself and holds it down all the time.
    const own = (await render('key-none', project(false, false))).wav as Wav;
    expect(rmsDb(span(own.left, 0.2, 0.45))).toBeLessThan(-12 - 3.01 - 10);
    // A key goes only to a compressor.
    await expect(
      render('key-wrong', {
        ...project(true, false),
        tracks: [
          tone('bass', 45, 0, 2, {
            devices: [
              sineSynth('bass-synth', 1),
              { id: 'duck', name: 'gain', params: { gain_db: 0 } },
            ],
          }),
          ...(project(true, false).tracks?.slice(1) ?? []),
        ],
      }),
    ).rejects.toThrow(/no key input/);
  }, 180_000);

  it('compresses in parallel (mix), with a soft knee and an RMS detector', async () => {
    // A 220 Hz sine peaking at -12.04 dBFS (RMS -15.05): attack 1 ms, release 500 ms, so the
    // gain settles at the reduction for the detector's level.
    const run = async (name: string, params: Record<string, unknown>) => {
      const r = await render(`comp-${name}`, {
        sample_rate: 48000,
        until: 1.5,
        tracks: [
          tone('a', 57, 0, 1.5, {
            devices: [
              sineSynth('a-synth', 1),
              {
                id: 'c',
                name: 'compressor',
                params: { ratio: 4, attack_ms: 1, release_ms: 500, ...params },
              },
            ],
          }),
        ],
      });
      return rmsDb(span((r.wav as Wav).left, 0.8, 1.4));
    };
    // Within 0.3 dB of the static curve: the gain recovers a little between peaks.
    const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThan(0.3);
    const dry = -12.04 - 3.01;
    // Peak detector, hard knee: 8.04 dB over a -20 dB threshold at 4:1 takes 6.03 dB off.
    near(await run('peak', { threshold_db: -20 }), dry - 6.03);
    // RMS detector: 5.05 dB over takes 3.79 dB off.
    near(await run('rms', { threshold_db: -20, detector: 'rms', rms_ms: 50 }), dry - 3.79);
    // Half wet: 0.5 + 0.5 x 0.501 = -2.49 dB.
    near(await run('mix', { threshold_db: -20, mix: 0.5 }), dry - 2.49);
    expect(await run('dry', { threshold_db: -20, mix: 0 })).toBeCloseTo(dry, 1);
    // 6.04 dB under a -6 dB threshold: a hard knee does nothing, a 20 dB knee already 0.29 dB.
    const hard = await run('hard', { threshold_db: -6 });
    expect(hard).toBeCloseTo(dry, 1);
    expect(hard - (await run('soft', { threshold_db: -6, knee_db: 20 }))).toBeCloseTo(0.29, 1);
  }, 180_000);

  it('shapes transients: attack lifts or softens onsets, sustain lifts tails', async () => {
    const plucks = [0, 0.5, 1, 1.5].map((start) => ({
      start,
      length: 0.45,
      pitch: 57,
      velocity: 127,
    }));
    const run = async (name: string, params?: Record<string, number>) => {
      const r = await render(`transient-${name}`, {
        sample_rate: 48000,
        until: 2,
        tracks: [
          {
            id: 'p',
            devices: [
              {
                id: 'p-synth',
                name: 'synth',
                params: {
                  oscillators: [{ wave: 'saw', level: 1 }],
                  amp_envelope: { attack_ms: 0, decay_ms: 250, sustain: 0.1, release_ms: 20 },
                },
              },
              ...(params ? [{ id: 't', name: 'transient', params }] : []),
            ],
            notes: plucks,
          },
        ],
      });
      const x = (r.wav as Wav).left;
      return {
        onset: 20 * Math.log10(peak(span(x, 0.5, 0.505))),
        tail: rmsDb(span(x, 0.8, 0.95)),
      };
    };
    const plain = await run('none');
    const punch = await run('attack', { attack: 1 });
    const soft = await run('soft', { attack: -1 });
    const long = await run('sustain', { sustain: 1 });
    expect(punch.onset - punch.tail).toBeGreaterThan(plain.onset - plain.tail + 3);
    expect(soft.onset - soft.tail).toBeLessThan(plain.onset - plain.tail - 3);
    expect(long.tail).toBeGreaterThan(plain.tail + 3);
    // Neutral settings change nothing.
    const zero = await run('zero', { attack: 0, sustain: 0 });
    expect(zero.tail).toBeCloseTo(plain.tail, 6);
  }, 180_000);

  it('sets stereo width by mid and side, the lows mono below mono_below_hz', async () => {
    const run = async (name: string, params: Record<string, number>) => {
      const r = await render(`width-${name}`, {
        sample_rate: 48000,
        until: 1,
        tracks: [
          tone('low', 45, 0, 1, { pan: -0.6, output: 'bus' }),
          tone('high', 84, 0, 1, { pan: 0.6, output: 'bus' }),
          { id: 'bus', devices: [{ id: 'w', name: 'width', params }] },
        ],
      });
      const { left, right } = r.wav as Wav;
      const mid = left.map((l, i) => (l + (right[i] as number)) / 2).subarray(9600, 43200);
      const side = left.map((l, i) => (l - (right[i] as number)) / 2).subarray(9600, 43200);
      return { mid, side };
    };
    const same = await run('one', { width: 1 });
    const mono = await run('zero', { width: 0 });
    const wide = await run('two', { width: 2 });
    const lows = await run('lows', { width: 2, mono_below_hz: 300 });
    expect(rmsDb(mono.side)).toBeLessThan(-140);
    expect(rmsDb(wide.side) - rmsDb(same.side)).toBeCloseTo(6.02, 1);
    expect(rmsDb(wide.mid)).toBeCloseTo(rmsDb(same.mid), 3);
    // 110 Hz: its side is gone; 1047 Hz: twice as wide.
    expect(toneDb(lows.side, 110)).toBeLessThan(toneDb(same.side, 110) - 25);
    expect(toneDb(lows.side, 1046.5) - toneDb(same.side, 1046.5)).toBeCloseTo(6.02, 0);
  }, 180_000);

  it('plays each recorded space by convolution, with no latency and unit energy', async () => {
    const built = JSON.parse(await readFile(join(MUSIC_CONTENT, 'irs.json'), 'utf8')) as {
      irs: Record<string, { decay_seconds: number }>;
    };
    const catalog = musicImpulses().irs;
    expect(Object.keys(built.irs).sort()).toEqual(Object.keys(catalog).sort());
    const click = await makeTone('click', "aevalsrc='if(lt(t,1/48000),0.5,0)':s=48000", 0.1);
    for (const [name, spec] of Object.entries(catalog)) {
      expect(built.irs[name]?.decay_seconds, name).toBeCloseTo(spec.decay_seconds, 0);
      const r = await render(`ir-${name}`, {
        sample_rate: 48000,
        until: 0.5 + spec.decay_seconds * 2,
        tracks: [
          {
            id: 'c',
            clips: [{ file: click, at: 0.5 }],
            devices: [{ id: 'cv', name: 'convolution', params: { ir: name, wet: 1, dry: 0 } }],
          },
        ],
      });
      const { left, right } = r.wav as Wav;
      // Nothing before the click; the space answers at once.
      expect(rmsDb(span(left, 0.3, 0.4995)), name).toBeLessThan(-140);
      expect(peak(span(left, 0.5, 0.52)), name).toBeGreaterThan(1e-3);
      // Unit energy: the response passes the click's energy (0.25), within 1 dB.
      let e = 0;
      for (const ch of [left, right]) for (const v of ch) e += (v * v) / 2;
      expect(10 * Math.log10(e / 0.25), name).toBeCloseTo(0, 0);
      // It rings on: 30 dB down by about the stated decay's half.
      const start = rmsDb(span(left, 0.5, 0.55));
      const later = rmsDb(span(left, 0.5 + spec.decay_seconds, 0.55 + spec.decay_seconds));
      expect(start - later, name).toBeGreaterThan(30);
    }
  }, 300_000);

  it('has the same devices, params and ranges in the TypeScript catalog as in the engine', async () => {
    const { stdout } = await exec(BIN.music, ['catalog', '--content', MUSIC_CONTENT], {
      maxBuffer: 1 << 24,
    });
    const engine = JSON.parse(stdout) as Record<
      string,
      { instrument: boolean; params: Record<string, EngineSpec> }
    >;
    interface EngineSpec {
      kind: string;
      min?: number;
      max?: number;
      automatable?: boolean;
      choices?: string[];
      fields?: Record<string, EngineSpec>;
      optional: boolean;
      min_items?: number;
      max_items?: number;
    }
    const devices = musicDevices();
    expect([...devices.keys()].sort()).toEqual(Object.keys(engine).sort());
    const compare = (
      path: string,
      ts: Record<string, ParamDef>,
      cpp: Record<string, EngineSpec>,
    ) => {
      expect(Object.keys(ts).sort(), path).toEqual(Object.keys(cpp).sort());
      for (const [key, def] of Object.entries(ts)) {
        const e = cpp[key] as EngineSpec;
        const at = `${path}.${key}`;
        const kind = { file: 'string' }[def.kind as string] ?? def.kind;
        expect(e.kind, at).toBe(kind);
        if (def.kind === 'number' || def.kind === 'integer') {
          expect([e.min, e.max], at).toEqual([def.min, def.max]);
          expect(e.optional, at).toBe(def.kind === 'number' && def.optional === true);
        }
        if (def.kind === 'number') expect(e.automatable, at).toBe(def.automatable);
        if (def.kind === 'choice') expect(e.choices, at).toEqual(def.choices.map(String));
        if (def.kind === 'object' || def.kind === 'list') {
          expect(e.optional, at).toBe(def.optional);
          compare(at, def.fields, e.fields as Record<string, EngineSpec>);
        }
        if (def.kind === 'list')
          expect([e.min_items, e.max_items], at).toEqual([def.min_items, def.max_items]);
      }
    };
    for (const [name, def] of devices) {
      expect(def.kind === 'instrument', name).toBe(engine[name]?.instrument);
      compare(name, def.params, engine[name]?.params as Record<string, EngineSpec>);
    }
    // Kits list what each pitch plays.
    expect(devices.get('kit_808')?.pitches).toContainEqual({ pitch: 36, name: 'kick' });
    expect(devices.get('kit_909')?.pitches?.map((p) => p.pitch)).toContain(42);
  }, 60_000);

  it('plays every named instrument and kit', async () => {
    const devices = [...musicDevices().values()].filter(
      (d) => d.kind === 'instrument' && d.name !== 'sampler' && d.name !== 'synth',
    );
    const r = await render('every-instrument', {
      sample_rate: 48000,
      until: devices.length,
      tracks: devices.map((d, i) => ({
        id: d.name,
        devices: [{ id: `${d.name}-dev`, name: d.name }],
        notes: (d.pitches ? d.pitches.map((p) => p.pitch) : [48, 60, 72]).map((pitch, k, all) => ({
          start: i + (k * 0.9) / all.length,
          length: 0.9 / all.length,
          pitch,
          velocity: 100,
        })),
      })),
    });
    const x = r.wav?.left as Float64Array;
    // Sounding, not level: recorded instruments keep their own balance across the range (a
    // flute's low C peaks some 19 dB under its top notes and takes a third of a second to speak).
    for (const [i, d] of devices.entries())
      expect(rmsDb(span(x, i, i + 0.9)), d.name).toBeGreaterThan(-60);
  }, 120_000);

  it('plays a band’s takes in turn: repeated hits at one velocity differ, the cycle comes round', async () => {
    // kit_studio's snare has no recorded round robins: its layers either side are its takes
    // (3 at velocity 100); hollowbody_guitar's notes have 4 recorded round robins.
    const at = [0, 2, 4, 6, 8];
    const hit = (track: string, name: string, pitch: number) => ({
      id: track,
      devices: [{ id: `${track}-dev`, name }],
      notes: at.map((start) => ({ start, length: 0.3, pitch, velocity: 100 })),
    });
    const a = await render('takes-snare', {
      sample_rate: 48000,
      until: 10,
      tracks: [hit('snare', 'kit_studio', 38)],
    });
    const b = await render('takes-guitar', {
      sample_rate: 48000,
      until: 10,
      tracks: [hit('guitar', 'hollowbody_guitar', 57)],
    });
    // The residual of one hit against another, dB under the first (its first 100 ms).
    const nullOf = (x: Float64Array, i: number, j: number) => {
      const n = 0.1 * SR;
      let d = 0;
      let e = 0;
      for (let k = 0; k < n; k++) {
        const p = x[(at[i] as number) * SR + k] as number;
        const q = x[(at[j] as number) * SR + k] as number;
        d += (p - q) ** 2;
        e += p ** 2;
      }
      return 10 * Math.log10(d / e);
    };
    const snare = a.wav?.left as Float64Array;
    const guitar = b.wav?.left as Float64Array;
    const report = {
      snare: [1, 2, 3, 4].map((j) => +nullOf(snare, 0, j).toFixed(1)),
      guitar: [1, 2, 3, 4].map((j) => +nullOf(guitar, 0, j).toFixed(1)),
    };
    console.log('takes: null of each hit against the first, dB', JSON.stringify(report));
    // Snare: takes 2 and 3 differ from take 1; the 4th hit is take 1 again.
    expect(report.snare[0]).toBeGreaterThan(-20);
    expect(report.snare[1]).toBeGreaterThan(-20);
    expect(report.snare[2]).toBeLessThan(-60);
    // Guitar: four takes, then the first again.
    for (const k of [0, 1, 2]) expect(report.guitar[k]).toBeGreaterThan(-20);
    expect(report.guitar[3]).toBeLessThan(-60);
  }, 120_000);

  it('slides a note’s pitch along its glide: on the synth and on a sampler', async () => {
    // A3 (220 Hz) sliding to A4 (440 Hz) from 0.5 s in, over 1 s: halfway (E♭4) at 1 s.
    const glide = { pitch: 69, start: 0.5, length: 1 };
    const synth = await render('glide-synth', {
      sample_rate: 48000,
      until: 2.2,
      tracks: [
        {
          id: 'a',
          devices: [sineSynth('a-synth')],
          notes: [{ start: 0, length: 2.2, pitch: 57, velocity: 127, glide }],
        },
      ],
    });
    const sine = await makeTone('glide-sine', 'sine=f=440:r=48000', 3);
    const sampled = await render('glide-sampler', {
      sample_rate: 48000,
      until: 2.2,
      tracks: [
        {
          id: 's',
          devices: [
            {
              id: 'smp',
              name: 'sampler',
              params: { file: sine, source_in_seconds: 0, root_note: 69, one_shot: false },
            },
          ],
          notes: [{ start: 0, length: 2.2, pitch: 57, velocity: 127, glide }],
        },
      ],
    });
    for (const r of [synth, sampled]) {
      const x = r.wav?.left as Float64Array;
      expect(frequency(span(x, 0.05, 0.45))).toBeCloseTo(220, 0);
      expect(frequency(span(x, 0.98, 1.02))).toBeCloseTo(220 * 2 ** (6 / 12), -1);
      expect(frequency(span(x, 1.6, 2.1))).toBeCloseTo(440, 0);
    }
  }, 120_000);

  it('plays an instrument’s release zones when its notes end (key-off noise, damper)', async () => {
    // Each note's own sound has faded by release_ms after its end; what follows is the
    // release zone the note played at its end.
    const r = await render('release-zones', {
      sample_rate: 48000,
      until: 6,
      tracks: [
        {
          id: 'piano',
          devices: [{ id: 'p', name: 'concert_grand', params: { release_ms: 100 } }],
          notes: [{ start: 0, length: 1, pitch: 60, velocity: 100 }],
        },
        {
          id: 'guitar',
          devices: [{ id: 'g', name: 'hollowbody_guitar', params: { release_ms: 100 } }],
          notes: [{ start: 3, length: 1, pitch: 57, velocity: 120 }],
        },
      ],
    });
    const x = r.wav?.left as Float64Array;
    const piano = rmsDb(span(x, 1.15, 2));
    const guitar = rmsDb(span(x, 4.15, 5));
    console.log('release zones after the notes end, dBFS', JSON.stringify({ piano, guitar }));
    expect(piano).toBeGreaterThan(-90);
    expect(guitar).toBeGreaterThan(-110);
  }, 120_000);

  it('renders 10 s and 60 s of a song fast enough (numbers in the log)', async () => {
    const times: Record<string, number> = {};
    for (const seconds of [10, 60]) {
      const started = performance.now();
      const r = await render(`speed-${seconds}`, song(seconds));
      times[`${seconds}s_wall_ms`] = Math.round(performance.now() - started);
      times[`${seconds}s_engine_ms`] = Math.round(r.render_ms);
      expect(r.length_seconds).toBe(seconds);
    }
    console.log(
      `music render speed (${cpus()[0]?.model ?? 'cpu'}, ${availableParallelism()} CPUs, ${process.arch}): ${JSON.stringify(times)}`,
    );
    // Far faster than real time: a minute of music in under 30 s, however slow the runner.
    expect(times['60s_wall_ms']).toBeLessThan(30_000);
  }, 300_000);
});

describe('music project checks', () => {
  it('fills in defaults from the catalog and keeps exactly what was given', () => {
    const p = checkMusicProject({
      sample_rate: 44100,
      until: 2,
      tracks: [
        {
          id: 'a',
          devices: [{ id: 'f', name: 'filter', params: { type: 'highpass', cutoff_hz: 120 } }],
        },
      ],
    });
    expect(p.from).toBe(0);
    expect(p.tracks[0]).toMatchObject({
      gain_db: 0,
      pan: 0,
      output: 'master',
      sends: [],
      notes: [],
      clips: [],
    });
    expect(p.tracks[0]?.devices[0]?.params).toEqual({
      type: 'highpass',
      cutoff_hz: 120,
      resonance: Math.SQRT1_2,
      slope_db_per_octave: 12,
    });
    expect(p.tracks[0]?.devices[0]?.enabled).toBe(true);
  });

  it('refuses a wrong param with the device’s params, ranges and defaults in the hint', () => {
    try {
      checkMusicProject({
        sample_rate: 48000,
        until: 1,
        tracks: [{ id: 'a', devices: [{ id: 'd', name: 'delay', params: { time_ms: 0 } }] }],
      });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(CfError);
      expect((e as CfError).message).toMatch(/tracks\[0\]\.devices\[0\]\.params\.time_ms/);
      expect((e as CfError).hint).toMatch(
        /time_ms \(0\.1 to 10000 ms, required\); feedback \(0 to 0\.99, default 0\)/,
      );
    }
  });
});
