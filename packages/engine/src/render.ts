import { mkdir, mkdtemp, readdir, readFile, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CfError, serverBusy, type TimelineDoc } from '@cuttingfloor/schema';
import { BIN, run } from './exec.ts';
import { lengthFrames, type MltSource, scaledSize, writeMltProject } from './mlt.ts';
import { ffmpegArgs, meltArgs, type Overrides, type PresetName, resolvePreset } from './presets.ts';

export type ImageFormat = 'webp' | 'png' | 'jpeg';

export interface ImageOptions {
  longEdge: number;
  format: ImageFormat;
  /** WebP and JPEG, 1–100. Default 82 (WebP) and 85 (JPEG). */
  quality?: number;
  /** Contact sheet of all frames, or one image per frame. */
  layout: 'single' | 'grid';
  signal?: AbortSignal;
  /** Lay the picture over a checkerboard, so what is transparent shows as transparent. */
  checker?: boolean;
}

/**
 * The picture (RGBA) over a light grey checkerboard of 16 px squares: transparency shows as the
 * checks, and a background baked into the picture (an opaque black square) shows as itself.
 */
export const CHECKERBOARD =
  "format=rgba,split[cf_fg][cf_bg];[cf_bg]geq=r='if(mod(floor(X/16)+floor(Y/16),2),255,204)':g='if(mod(floor(X/16)+floor(Y/16),2),255,204)':b='if(mod(floor(X/16)+floor(Y/16),2),255,204)':a=255[cf_ck];[cf_ck][cf_fg]overlay=format=auto,format=rgb24";

const MELT_FRAME_TIMEOUT_MS = 120_000;

/**
 * Renders timeline frames with melt: one process renders every requested frame (a playlist of
 * single-frame entries), then FFmpeg encodes WebP/PNG, tiling them for a grid.
 */
export async function renderTimelineFrames(
  doc: TimelineDoc,
  frames: number[],
  sources: Map<string, MltSource>,
  options: ImageOptions,
): Promise<Buffer[]> {
  const length = lengthFrames(doc);
  const bad = frames.find((f) => f >= Math.max(1, length));
  if (bad !== undefined) {
    throw new CfError('bad_request', `Frame ${bad} is past the end of the timeline`, {
      hint: length
        ? `The timeline has ${length} frames (0 to ${length - 1})`
        : 'The timeline is empty; add a clip first',
    });
  }
  const size = scaledSize(doc.sequence.width, doc.sequence.height, options.longEdge);
  const dir = await mkdtemp(join(tmpdir(), 'cf-frames-'));
  try {
    const project = await writeMltProject(dir, doc, { ...size, sources, frames });
    const melt = () =>
      run(
        BIN.melt,
        [
          '-silent',
          ...project,
          '-consumer',
          'avformat:f_%04d.png',
          'vcodec=png',
          'real_time=0',
          'progressive=1',
          'audio_off=1',
          `width=${size.width}`,
          `height=${size.height}`,
        ],
        {
          cwd: dir,
          heavy: true,
          timeoutMs: MELT_FRAME_TIMEOUT_MS,
          ...(options.signal ? { signal: options.signal } : {}),
        },
      );
    const written = async () => (await readdir(dir)).filter((f) => /^f_\d{4}\.png$/.test(f)).sort();
    let { stderr } = await melt();
    let rendered = await written();
    // melt ending cleanly with frames missing was MLT's avformat consumer starting its thread
    // before marking itself running (fixed in the image: tools/mlt/consumer-start-race.patch).
    // Should anything else drop a frame that way, one more run costs little.
    if (rendered.length < frames.length) {
      for (const f of rendered) await rm(join(dir, f), { force: true });
      ({ stderr } = await melt());
      rendered = await written();
    }
    if (rendered.length < frames.length) {
      const said = meltSaid(stderr);
      throw new CfError(
        'render_failed',
        `melt rendered ${rendered.length} of ${frames.length} frames${said ? `: ${said}` : ' and gave no reason'}`,
        {
          hint: said
            ? 'Check the media and effects it names; render.frames of the same frames tries again'
            : 'render.frames of the same frames tries again',
          detail: { stderr: stderr.trim().split('\n').slice(-6).join('\n') },
        },
      );
    }
    return await encodeImages(dir, rendered.slice(0, frames.length), options);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The last lines melt logged that say what went wrong, if any. */
function meltSaid(stderr: string): string {
  return stderr
    .split(/\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l && /fail|error|unable|cannot|could not|invalid|no such/i.test(l))
    .slice(-2)
    .join('; ')
    .slice(0, 300);
}

/** Renders frames of one media file (at its own rate) with FFmpeg. */
export async function renderMediaFrames(
  file: string,
  fps: { num: number; den: number },
  frames: number[],
  options: ImageOptions,
): Promise<Buffer[]> {
  const dir = await mkdtemp(join(tmpdir(), 'cf-mframes-'));
  try {
    const names: string[] = [];
    for (const [i, f] of frames.entries()) {
      const name = `f_${String(i + 1).padStart(4, '0')}.png`;
      const t = (f * fps.den) / fps.num;
      await run(
        BIN.ffmpeg,
        [
          '-hide_banner',
          '-nostdin',
          '-protocol_whitelist',
          'file',
          '-ss',
          t.toFixed(6),
          '-i',
          `file:${file}`,
          '-frames:v',
          '1',
          '-vf',
          `scale='if(gte(iw,ih),${options.longEdge},-2)':'if(gte(iw,ih),-2,${options.longEdge})'${options.checker ? `,${CHECKERBOARD}` : ''}`,
          '-y',
          name,
        ],
        { cwd: dir, timeoutMs: 60_000, ...(options.signal ? { signal: options.signal } : {}) },
      );
      try {
        await stat(join(dir, name));
      } catch {
        throw new CfError('bad_request', `Frame ${f} is past the end of the media`);
      }
      names.push(name);
    }
    return await encodeImages(dir, names, options);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Stills of one media file as baseline JPEGs at exact times, sized for a judgment model: the long
 * edge `longEdge`, raised so the short edge is at least `minEdge`. Runs a few FFmpeg seeks at once.
 */
export async function mediaStills(
  file: string,
  size: { width: number; height: number },
  times: number[],
  options: {
    longEdge: number;
    minEdge: number;
    signal?: AbortSignal;
    onFrame?: (done: number) => void;
    /** Lay the picture over a checkerboard, so what is transparent shows as transparent. */
    checker?: boolean;
    /** Where the picture ends when the sound runs on: a time from here on is a black still. */
    pictureSeconds?: number;
  },
): Promise<Buffer[]> {
  const long = Math.max(size.width, size.height);
  const short = Math.max(1, Math.min(size.width, size.height));
  const scale = Math.max(options.longEdge / long, options.minEdge / short);
  const w = Math.round(size.width * scale);
  const h = Math.round(size.height * scale);
  const dir = await mkdtemp(join(tmpdir(), 'cf-stills-'));
  try {
    const out: Buffer[] = new Array(times.length);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < times.length) {
        const i = next++;
        const name = join(dir, `s_${i}.jpg`);
        const t = times[i] as number;
        const vf = `scale=${w}:${h}:flags=area,${options.checker ? `${CHECKERBOARD},` : ''}format=yuvj420p`;
        const still = (input: string[], output: string[], select = '') =>
          run(
            BIN.ffmpeg,
            [
              '-hide_banner',
              '-nostdin',
              '-v',
              'error',
              ...input,
              '-vf',
              select + vf,
              ...output,
              '-q:v',
              '3',
              '-y',
              name,
            ],
            { timeoutMs: 60_000, ...(options.signal ? { signal: options.signal } : {}) },
          );
        const source = ['-protocol_whitelist', 'file', '-ss', t.toFixed(6), '-i', `file:${file}`];
        if (options.pictureSeconds !== undefined && t >= options.pictureSeconds) {
          await still(['-f', 'lavfi', '-i', `color=c=black:s=${w}x${h}`], ['-frames:v', '1']);
        } else {
          await still(source, ['-frames:v', '1']);
        }
        let data = await readFile(name).catch(() => null);
        // Inside the last frame no frame starts at or after t: keep the last one starting by t,
        // decoding from the keyframe before it.
        if (!data?.length) {
          await still(
            ['-noaccurate_seek', '-copyts', ...source],
            ['-update', '1'],
            `select='lte(t,${t.toFixed(6)})',`,
          );
          data = await readFile(name).catch(() => null);
        }
        if (!data?.length) {
          throw new CfError('bad_request', `No picture at ${times[i]} s`, {
            hint: 'Sample times inside the picture: media.get gives its picture_seconds',
          });
        }
        out[i] = data;
        options.onFrame?.(++done);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, times.length) }, worker));
    return out;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** FFmpeg's encoder arguments for an image format at a quality (1–100). */
function imageCodec(options: ImageOptions): string[] {
  if (options.format === 'webp')
    return ['-c:v', 'libwebp', '-quality', String(options.quality ?? 82)];
  if (options.format === 'jpeg') {
    // mjpeg's scale runs 2 (best) to 31; full-range 4:2:0, which every viewer reads.
    const q = Math.round(2 + ((100 - (options.quality ?? 85)) * 29) / 99);
    return ['-c:v', 'mjpeg', '-q:v', String(q), '-pix_fmt', 'yuvj420p'];
  }
  return ['-c:v', 'png'];
}

/** The file extension for an image format. */
export const imageExtension = (format: ImageFormat): string => (format === 'jpeg' ? 'jpg' : format);

async function encodeImages(dir: string, pngs: string[], options: ImageOptions): Promise<Buffer[]> {
  const codec = imageCodec(options);
  if (options.layout === 'grid' && pngs.length > 1) {
    const cols = Math.ceil(Math.sqrt(pngs.length));
    const rows = Math.ceil(pngs.length / cols);
    const list = pngs.map((p) => `file '${p}'`).join('\n');
    await writeFile(join(dir, 'list.txt'), `${list}\n`);
    const out = `grid.${imageExtension(options.format)}`;
    await run(
      BIN.ffmpeg,
      [
        '-hide_banner',
        '-nostdin',
        '-f',
        'concat',
        '-safe',
        '0',
        '-protocol_whitelist',
        'file',
        '-i',
        'list.txt',
        '-vf',
        `tile=${cols}x${rows}:padding=4:color=black`,
        '-frames:v',
        '1',
        ...codec,
        '-y',
        out,
      ],
      { cwd: dir, timeoutMs: 60_000 },
    );
    return [await readFile(join(dir, out))];
  }
  const out: Buffer[] = [];
  for (const p of pngs) {
    if (options.format === 'png') {
      out.push(await readFile(join(dir, p)));
      continue;
    }
    const name = p.replace(/\.png$/, `.${imageExtension(options.format)}`);
    await run(BIN.ffmpeg, ['-hide_banner', '-nostdin', '-i', p, ...codec, '-y', name], {
      cwd: dir,
      timeoutMs: 60_000,
    });
    out.push(await readFile(join(dir, name)));
  }
  return out;
}

/** Exports a timeline (or a frame range) with melt, plus an FFmpeg pass for GIFs and rate changes. */
export async function exportTimeline(
  doc: TimelineDoc,
  preset: PresetName,
  sources: Map<string, MltSource>,
  dest: string,
  options: {
    range?: { start: number; end: number };
    overrides?: Overrides;
    signal?: AbortSignal;
    onProgress?: (fraction: number) => void;
  },
): Promise<{ frames: number; width: number | null; height: number | null }> {
  const { spec, settings, width, height } = resolvePreset(preset, doc.sequence, options.overrides);
  const length = lengthFrames(doc);
  if (length === 0)
    throw new CfError('bad_request', 'The timeline is empty', {
      hint: 'Add clips with clip.add first',
    });
  const range = options.range ?? { start: 0, end: length };
  if (range.end <= range.start || range.end > length) {
    throw new CfError(
      'bad_request',
      `Range ${range.start}-${range.end} is not inside the timeline (0-${length})`,
    );
  }
  const fps = spec.gif ? (options.overrides?.fps ?? spec.gif.fps) : options.overrides?.fps;
  // A second pass: melt streams a lossless picture through a pipe and FFmpeg makes the output as
  // it comes. Nothing lossless lands on disk (an hour at 1080p60 would be about 80 GB).
  const twoPass = Boolean(spec.gif || fps);
  await mkdir(join(dest, '..'), { recursive: true });
  const disk = await diskGuard(join(dest, '..'), options.signal);
  const dir = await mkdtemp(join(tmpdir(), 'cf-export-'));
  try {
    const project = await writeMltProject(dir, doc, {
      width,
      height,
      sources,
      range,
      ...(spec.audioOnly ? { soundOnly: true } : {}),
    });
    const total = range.end - range.start;
    const first = twoPass ? join(dir, 'master.fifo') : dest;
    if (twoPass) await run(BIN.mkfifo, [first]);
    const consumer = twoPass
      ? meltArgs({
          vcodec: 'ffv1',
          pix_fmt: 'yuv444p',
          ...(spec.gif ? { an: '1' } : { acodec: 'pcm_s24le' }),
          f: 'matroska',
        })
      : meltArgs({ ...settings, ...(spec.audioOnly ? { vn: '1' } : {}) });
    // Either side failing stops the other, so neither waits on the pipe for ever.
    const both = new AbortController();
    if (disk.signal.aborted) both.abort();
    disk.signal.addEventListener('abort', () => both.abort(), { once: true });
    const stop = (error: unknown): never => {
      both.abort();
      throw error;
    };
    const melt = run(
      BIN.melt,
      [
        // Not -silent: it suppresses -progress too, and the job then shows no progress at all.
        '-progress',
        ...project,
        '-consumer',
        `avformat:${first}`,
        ...consumer,
        `width=${width}`,
        `height=${height}`,
        `frequency=${spec.audioOnly && preset === 'wav' ? 48000 : doc.sequence.audio_rate}`,
        `channels=${doc.sequence.channels}`,
        'real_time=-1',
        'progressive=1',
        'threads=0',
      ],
      {
        cwd: dir,
        heavy: true,
        signal: both.signal,
        // FFmpeg reads as melt writes, so melt's frames are the export's progress either way.
        onLine: (line) => {
          const m = /Current Frame:\s+(\d+)/.exec(line);
          if (m && options.onProgress) options.onProgress(Math.min(1, Number(m[1]) / total));
        },
      },
    ).catch(stop);
    if (!twoPass) {
      await melt;
      return {
        frames: spec.audioOnly ? 0 : await countFrames(dest),
        width: spec.audioOnly ? null : width,
        height: spec.audioOnly ? null : height,
      };
    }
    const rate = fps as number;
    const vf = spec.gif
      ? `fps=${rate},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`
      : `fps=${rate}`;
    // Not heavy: it runs in melt's render slot. Waiting for a slot of its own while melt holds
    // one and waits for a reader would never end.
    const encode = run(
      BIN.ffmpeg,
      [
        '-hide_banner',
        '-nostdin',
        '-v',
        'error',
        '-y',
        '-i',
        first,
        ...(spec.gif
          ? ['-filter_complex', vf, '-loop', '0', '-f', 'gif']
          : ['-vf', vf, ...ffmpegArgs(settings)]),
        dest,
      ],
      { signal: both.signal },
    ).catch(stop);
    await Promise.all([melt, encode]);
    options.onProgress?.(1);
    return { frames: await countFrames(dest), width, height };
  } catch (error) {
    if (!disk.short) throw error;
    await rm(dest, { force: true });
    throw disk.short;
  } finally {
    disk.stop();
    await rm(dir, { recursive: true, force: true });
  }
}

/** Disk space an export leaves free where it writes: CUTTINGFLOOR_DISK_RESERVE_GB, else 10. */
const diskReserve = () => (Number(process.env.CUTTINGFLOOR_DISK_RESERVE_GB) || 10) * 1e9;

/**
 * Watches the free space where an export writes, so one export can't fill the server's disk: it
 * refuses to start below the reserve, and stops the render (its signal aborts, `short` says why)
 * once the file eats into it.
 */
async function diskGuard(
  dir: string,
  signal: AbortSignal | undefined,
): Promise<{ signal: AbortSignal; short: CfError | undefined; stop: () => void }> {
  const reserve = diskReserve();
  const free = async () => {
    const s = await statfs(dir);
    return s.bavail * s.bsize;
  };
  const gb = (n: number) => `${(n / 1e9).toFixed(1)} GB`;
  const before = await free();
  if (before < reserve) {
    throw serverBusy(
      `The server's disk is nearly full (${gb(before)} free), so it can't take an export now`,
      'free disk space on the data root, or lower CUTTINGFLOOR_DISK_RESERVE_GB',
    );
  }
  const stopper = new AbortController();
  if (signal?.aborted) stopper.abort();
  else signal?.addEventListener('abort', () => stopper.abort(), { once: true });
  const timer = setInterval(() => {
    free().then(
      (left) => {
        if (left >= reserve || guard.short) return;
        guard.short = new CfError(
          'limit_exceeded',
          `The export was stopped before it filled the server's disk (${gb(before - left)} written, ${gb(left)} left)`,
          {
            hint: 'Export a shorter range (start_seconds, end_seconds), or a preset that makes smaller files (mp4_h264)',
          },
        );
        stopper.abort();
      },
      () => undefined,
    );
  }, 5000);
  timer.unref();
  const guard = {
    signal: stopper.signal,
    short: undefined as CfError | undefined,
    stop: () => clearInterval(timer),
  };
  return guard;
}

/** The video frames a rendered file holds, counted (packets, not the container's claim). */
export async function countFrames(file: string): Promise<number> {
  const { stdout } = await run(BIN.ffprobe, [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-count_packets',
    '-show_entries',
    'stream=nb_read_packets',
    '-of',
    'csv=p=0',
    file,
  ]);
  return Number(stdout.trim());
}
