import { execFile } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { burnMark, REVIEW_CARDS } from '@cuttingfloor/engine';
import jsQRModule from 'jsqr';
import { describe, expect, it } from 'vitest';

// The cuttingfloor mark burnt into a finished file: it is there to see, in the top right corner,
// and the file is otherwise what it was (size, frame rate, length, sound, codec family, alpha);
// a review copy of a video ends on the end plate, with the file's QR code over its last second.

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
if (!ffmpeg && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but ffmpeg is missing');
}

const dir = ffmpeg ? await mkdtemp(join(tmpdir(), 'cf-mark-')) : '';

async function make(name: string, args: string[]): Promise<string> {
  const path = join(dir, name);
  await exec('ffmpeg', ['-v', 'error', '-y', ...args, path]);
  return path;
}

interface Facts {
  format: string;
  codec: string;
  profile?: string;
  width: number;
  height: number;
  pix_fmt: string;
  rate: string;
  frames: number;
  duration: number;
  audio: string | null;
}

async function facts(path: string): Promise<Facts> {
  const { stdout } = await exec('ffprobe', [
    '-v',
    'error',
    '-count_frames',
    '-show_format',
    '-show_streams',
    '-of',
    'json',
    path,
  ]);
  const json = JSON.parse(stdout) as {
    format: { format_name: string; duration?: string };
    streams: Array<Record<string, string | number>>;
  };
  const v = json.streams.find((s) => s.codec_type === 'video') ?? {};
  const a = json.streams.find((s) => s.codec_type === 'audio');
  return {
    format: json.format.format_name,
    codec: String(v.codec_name),
    ...(v.profile ? { profile: String(v.profile) } : {}),
    width: Number(v.width),
    height: Number(v.height),
    pix_fmt: String(v.pix_fmt),
    rate: String(v.r_frame_rate),
    frames: Number(v.nb_read_frames),
    duration: Number(json.format.duration ?? 0),
    audio: a ? String(a.codec_name) : null,
  };
}

/** The frame at `t` seconds, as RGBA bytes (alpha kept, for decoders that keep it). */
async function frame(path: string, t: number, codec?: string): Promise<Buffer> {
  const { stdout } = await exec(
    'ffmpeg',
    [
      '-v',
      'error',
      ...(codec ? ['-c:v', codec] : []),
      '-i',
      path,
      '-ss',
      String(t),
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-',
    ],
    { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout;
}

/** Share of pixels that differ by more than a little in any channel. */
function changed(a: Buffer, b: Buffer): number {
  expect(a.length).toBe(b.length);
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(
      Math.abs((a[i] ?? 0) - (b[i] ?? 0)),
      Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0)),
      Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0)),
      Math.abs((a[i + 3] ?? 0) - (b[i + 3] ?? 0)),
    );
    if (d > 12) n += 1;
  }
  return n / (a.length / 4);
}

// jsqr is CommonJS: its default export is the module under Node's resolution, the function in Vitest.
const jsQR = ((jsQRModule as unknown as { default?: unknown }).default ?? jsQRModule) as (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;

const flat = (size: string, rate: number, seconds: number) => [
  '-f',
  'lavfi',
  '-i',
  `color=c=0x3a6ea5:size=${size}:rate=${rate}:duration=${seconds}`,
];
const tone = (seconds: number) => ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`];

/** The end plate shipped for a frame shape. */
const PLATE = (shape: string) =>
  fileURLToPath(new URL(`../assets/mark/end-${shape}.mp4`, import.meta.url));

/** The top right corner the mark sits in, with room for its shadow. */
function corner(width: number, height: number) {
  const short = Math.min(width, height);
  return { x0: width - Math.ceil(short * 0.48), y0: 0, x1: width, y1: Math.ceil(short * 0.16) };
}

/** Shares of pixels that differ inside and outside a box. */
function changedIn(a: Buffer, b: Buffer, width: number, box: ReturnType<typeof corner>) {
  expect(a.length).toBe(b.length);
  let inside = 0;
  let outside = 0;
  let nIn = 0;
  let nOut = 0;
  for (let i = 0; i < a.length; i += 4) {
    const p = i / 4;
    const x = p % width;
    const y = Math.floor(p / width);
    const d = Math.max(
      Math.abs((a[i] ?? 0) - (b[i] ?? 0)),
      Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0)),
      Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0)),
      Math.abs((a[i + 3] ?? 0) - (b[i + 3] ?? 0)),
    );
    const isIn = x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1;
    if (isIn) nIn += 1;
    else nOut += 1;
    if (d > 12) {
      if (isIn) inside += 1;
      else outside += 1;
    }
  }
  return { inside: inside / Math.max(1, nIn), outside: outside / Math.max(1, nOut) };
}

/** Loudness of the sound between two times, dB (mean volume). */
async function loudness(path: string, from: number, to: number): Promise<number> {
  const { stderr } = await exec('ffmpeg', [
    '-nostats',
    '-i',
    path,
    '-af',
    `atrim=${from}:${to},volumedetect`,
    '-vn',
    '-f',
    'null',
    '-',
  ]);
  return Number(/mean_volume: (-?[\d.]+|-inf) dB/.exec(stderr)?.[1] ?? '-inf');
}

describe.skipIf(!ffmpeg)('the cuttingfloor mark', { timeout: 120_000 }, () => {
  it('marks a 16:9 H.264 MP4 in its top right corner, the rest and its timing and sound kept', async () => {
    const input = await make('wide.mp4', [
      ...flat('640x360', 25, 6),
      ...tone(6),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
    ]);
    const output = join(dir, 'wide-marked.mp4');
    await burnMark(input, output, { seed: 'media_wide' });
    const before = await facts(input);
    const after = await facts(output);
    expect(after).toMatchObject({
      codec: 'h264',
      width: 640,
      height: 360,
      pix_fmt: 'yuv420p',
      rate: '25/1',
      frames: before.frames,
      audio: 'aac',
    });
    expect(Math.abs(after.duration - before.duration)).toBeLessThan(0.1);
    // The mark is in the corner on the first frame and the last, in the same pixels; the rest of
    // the picture is the video's.
    const box = corner(640, 360);
    const first = await frame(output, 0);
    const last = await frame(output, 5.9);
    const shares = changedIn(await frame(input, 0), first, 640, box);
    expect(shares.inside).toBeGreaterThan(0.03);
    expect(shares.outside).toBeLessThan(0.001);
    expect(changed(first, last)).toBeLessThan(0.001);
  });

  it('marks a 9:16 clip with no sound, the mark sized to its short side', async () => {
    const input = await make('tall.mp4', [
      ...flat('360x640', 30, 4),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
    ]);
    const output = join(dir, 'tall-marked.mp4');
    await burnMark(input, output, { seed: 'media_tall' });
    expect(await facts(output)).toMatchObject({
      codec: 'h264',
      width: 360,
      height: 640,
      rate: '30/1',
      frames: 120,
      audio: null,
    });
    const shares = changedIn(
      await frame(input, 0.5),
      await frame(output, 0.5),
      360,
      corner(360, 640),
    );
    expect(shares.inside).toBeGreaterThan(0.03);
    expect(shares.outside).toBeLessThan(0.001);
  });

  it('marks an animated GIF as a GIF in the same corner, every frame kept', async () => {
    const input = await make('anim.gif', [
      '-f',
      'lavfi',
      '-i',
      'color=c=0x3a6ea5:size=240x180:rate=10:duration=2',
    ]);
    const output = join(dir, 'anim-marked.gif');
    await burnMark(input, output, { seed: 'media_gif', cards: true });
    const before = await facts(input);
    const after = await facts(output);
    expect(after).toMatchObject({ codec: 'gif', width: 240, height: 180, frames: before.frames });
    const shares = changedIn(await frame(input, 1), await frame(output, 1), 240, corner(240, 180));
    expect(shares.inside).toBeGreaterThan(0.03);
    expect(shares.outside).toBeLessThan(0.002);
  });

  it('marks a PNG and keeps its transparency', async () => {
    // Half see-through: the left half clear, the right half solid.
    const input = await make('cut.png', [
      '-f',
      'lavfi',
      '-i',
      'color=c=0x3a6ea5:size=800x600,format=rgba,geq=r=58:g=110:b=165:a=if(lt(X\\,400)\\,0\\,255)',
      '-frames:v',
      '1',
    ]);
    const output = join(dir, 'cut-marked.png');
    await burnMark(input, output, { seed: 'media_png', cards: true });
    expect(await facts(output)).toMatchObject({
      codec: 'png',
      width: 800,
      height: 600,
      pix_fmt: 'rgba',
      frames: 1,
    });
    const a = await frame(input, 0);
    const b = await frame(output, 0);
    const shares = changedIn(a, b, 800, corner(800, 600));
    expect(shares.inside).toBeGreaterThan(0.03);
    expect(shares.outside).toBe(0);
    // What was clear stays clear.
    expect(b[3]).toBe(0);
  });

  it('keeps the codec family: ProRes stays ProRes HQ, VP9 stays VP9, JPEG stays JPEG', async () => {
    const prores = await make('hq.mov', [
      ...flat('640x360', 24, 2),
      '-c:v',
      'prores_ks',
      '-profile:v',
      '3',
    ]);
    const vp9 = await make('web.webm', [
      ...flat('480x480', 24, 2),
      '-c:v',
      'libvpx-vp9',
      '-deadline',
      'realtime',
    ]);
    const jpeg = await make('still.jpg', [...flat('1024x768', 1, 1), '-frames:v', '1']);
    const cases: Array<[string, string, Partial<Facts>]> = [
      [prores, 'hq-marked.mov', { codec: 'prores', profile: 'HQ', pix_fmt: 'yuv422p10le' }],
      [vp9, 'web-marked.webm', { codec: 'vp9', width: 480, height: 480 }],
      [jpeg, 'still-marked.jpg', { codec: 'mjpeg', width: 1024, height: 768 }],
    ];
    for (const [input, name, expected] of cases) {
      const output = join(dir, name);
      await burnMark(input, output, { seed: `media_${name}` });
      expect(await facts(output)).toMatchObject(expected);
      expect(changed(await frame(input, 0), await frame(output, 0))).toBeGreaterThan(0.005);
    }
  });

  it('ends a video on the end plate, frame-accurate, its sound in sync and the voice after it', async () => {
    // Four seconds of picture, a tone for the first three.
    const input = await make('plated.mp4', [
      ...flat('360x640', 30, 4),
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=3,apad=whole_dur=4',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-t',
      '4',
    ]);
    const output = join(dir, 'plated-marked.mp4');
    await burnMark(input, output, { seed: 'media_plate', cards: true });
    const before = await facts(input);
    const after = await facts(output);
    expect(after).toMatchObject({
      codec: 'h264',
      width: 360,
      height: 640,
      rate: '30/1',
      audio: 'aac',
    });
    expect(after.frames).toBe(before.frames + Math.round(REVIEW_CARDS.end * 30));
    expect(Math.abs(after.duration - before.duration - REVIEW_CARDS.end)).toBeLessThan(0.1);
    // It starts on the video itself, with the mark; the mark is in the same place at the end.
    const box = corner(360, 640);
    const first = await frame(output, 0);
    const shares = changedIn(await frame(input, 0), first, 360, box);
    expect(shares.inside).toBeGreaterThan(0.03);
    expect(shares.outside).toBeLessThan(0.001);
    // At the end it is over the plate, in the same corner: the plate's own frame there,
    // fitted the same way, differs from it there and nowhere else.
    const { stdout: plate } = await exec(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        PLATE('portrait'),
        '-ss',
        String(REVIEW_CARDS.end - 0.1),
        '-vf',
        'scale=360:640:flags=lanczos',
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgba',
        '-',
      ],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
    );
    const end = changedIn(
      plate,
      await frame(output, before.duration + REVIEW_CARDS.end - 0.1),
      360,
      box,
    );
    expect(end.inside).toBeGreaterThan(0.03);
    expect(end.outside).toBeLessThan(0.02);
    // The tone stops where it stopped in the video, the plate's voice follows the video.
    const { stderr } = await exec('ffmpeg', [
      '-nostats',
      '-i',
      output,
      '-af',
      'silencedetect=n=-50dB:d=0.3',
      '-f',
      'null',
      '-',
    ]);
    const starts = [...stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
    expect(starts[0]).toBeCloseTo(3, 1);
    expect(await loudness(output, 0.5, 2.5)).toBeGreaterThan(-30);
    expect(await loudness(output, after.duration - 2.2, after.duration - 0.2)).toBeGreaterThan(-40);
  });

  it('gives a silent video the end plate with sound: silence, then the voice', async () => {
    const quiet = await make('plated-quiet.mp4', [
      ...flat('640x360', 25, 3),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
    ]);
    const out = join(dir, 'plated-quiet-marked.mp4');
    await burnMark(quiet, out, { seed: 'media_q', cards: true });
    const after = await facts(out);
    expect(after).toMatchObject({
      audio: 'aac',
      frames: 75 + Math.round(REVIEW_CARDS.end * 25),
    });
    expect(await loudness(out, 0, 2.9)).toBeLessThan(-80);
    expect(await loudness(out, after.duration - 2.2, after.duration - 0.2)).toBeGreaterThan(-40);
  });

  it('fades in a QR code for the file over the plate’s last second, readable at phone size', async () => {
    const input = await make('coded.mp4', [
      ...flat('720x1280', 30, 2),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
    ]);
    const output = join(dir, 'coded-marked.mp4');
    const link = 'https://app.apifunnel.ai/v/cuttingfloor/j_01KAB3XYZ7Q8RSTUVW12345678';
    await burnMark(input, output, { seed: 'media_coded', cards: true, qr: link });
    const { duration, frames } = await facts(output);
    expect(frames).toBe(60 + Math.round(REVIEW_CARDS.end * 30));
    const read = async (path: string, t: number) =>
      jsQR(new Uint8ClampedArray(await frame(path, t)), 720, 1280)?.data ?? null;
    expect(await read(output, duration - 0.1)).toBe(link);
    // Not before its last second.
    expect(await read(output, 2.5)).toBeNull();
    // Without a link the plate carries no code.
    const plain = join(dir, 'coded-plain.mp4');
    await burnMark(input, plain, { seed: 'media_coded', cards: true });
    expect(await read(plain, duration - 0.1)).toBeNull();
  });

  it("draws the QR for the output's own size, readable on a small landscape export too", async () => {
    const link = 'https://app.apifunnel.ai/v/cuttingfloor/j_01KAB3XYZ7Q8RSTUVW12345678';
    for (const [w, h] of [
      [640, 360],
      [480, 480],
    ] as const) {
      const input = await make(`small-${w}.mp4`, [
        ...flat(`${w}x${h}`, 25, 1),
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
      ]);
      const output = join(dir, `small-${w}-marked.mp4`);
      await burnMark(input, output, { seed: 'media_small', cards: true, qr: link });
      const { duration } = await facts(output);
      const data = new Uint8ClampedArray(await frame(output, duration - 0.1));
      expect(jsQR(data, w, h)?.data ?? null, `${w}x${h}`).toBe(link);
    }
  });

  it('stops when cancelled', async () => {
    const input = await make('cancel.mp4', [
      ...flat('1280x720', 30, 20),
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
    ]);
    const abort = new AbortController();
    const marking = burnMark(input, join(dir, 'cancel-marked.mp4'), {
      seed: 'media_cancel',
      signal: abort.signal,
    });
    setTimeout(() => abort.abort(), 200);
    await expect(marking).rejects.toMatchObject({ code: 'cancelled' });
  });
});
