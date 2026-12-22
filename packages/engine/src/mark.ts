import { readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CfError } from '@cuttingfloor/schema';
import { qrSpot, writeCardQr } from './card-qr.ts';
import { BIN, heavyThreads, run } from './exec.ts';

// The cuttingfloor mark: what every exported picture carries until its clean copy is paid for.
// The words "Cutting Floor AI" (scripts/build-mark.ts), warm white and translucent with a soft
// shadow, sit still in the top right corner of every frame: the same pixels on a video, a GIF and
// a still. A review copy of a video also ends on the end plate (scripts/build-end-plate.ts), one
// fixed clip per frame shape with its voice and ping, dissolved in after the video's last frame
// and fitted to the file's size and frame rate; the file's QR code fades in over its last second.

const ASSETS = fileURLToPath(new URL('../assets/mark/', import.meta.url));
/** The mark's PNG and its size. */
const MARK = { file: `${ASSETS}mark.png`, width: 740, height: 160 };
/** The mark's opacity, its width (a share of the short side) and its margin from the corner. */
const MARK_OPACITY = 0.42;
const MARK_WIDTH = 0.4;
const MARK_MARGIN = 0.03;

/** The end plates' timing, written with them. */
const PLATE = JSON.parse(readFileSync(`${ASSETS}end-plate.json`, 'utf8')) as {
  take: string;
  seconds: number;
  qr_in: number;
  qr_fade: number;
};
/** The dissolve from the video's last frame into the end plate, seconds. */
const DISSOLVE = 0.25;

/** Seconds the end plate adds after a review copy's video. */
export const REVIEW_CARDS = { end: PLATE.seconds } as const;
/**
 * Names this look of the mark and end plate, for keys of marked copies: one made with another
 * look is made again. The number moves when the mark or the plates change; the take is in it, so
 * a new voice moves it too.
 */
export const MARK_VERSION = `mark7-${PLATE.take}`;

export interface MarkOptions {
  /** The file's id. The mark is the same on every file, so nothing depends on it. */
  seed: string;
  /** End a video on the end plate (not a still, a GIF or a picture with alpha). */
  cards?: boolean;
  /** With cards: the link the QR code over the plate's last second opens (the file's page). */
  qr?: string;
  signal?: AbortSignal;
}

interface Stream {
  codec_type?: string;
  codec_name?: string;
  codec_tag_string?: string;
  profile?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  color_range?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
  nb_frames?: string;
  duration?: string;
  r_frame_rate?: string;
  sample_aspect_ratio?: string;
  sample_rate?: string;
  channels?: number;
  channel_layout?: string;
  disposition?: { attached_pic?: number };
  side_data_list?: Array<{ rotation?: number }>;
  tags?: Record<string, string>;
}

const STILL_FORMATS = ['png_pipe', 'jpeg_pipe', 'webp_pipe', 'tiff_pipe', 'bmp_pipe', 'image2'];

/**
 * Burns the cuttingfloor mark into a finished picture file: a video (with its sound), an animated
 * GIF or a still. The output keeps the input's container (by `output`'s extension, which should
 * be the input's), codec family, size, frame timing, pixel format and alpha; with `cards`, a video
 * also ends on the end plate, and gains sound if it had none.
 */
export async function burnMark(input: string, output: string, opts: MarkOptions): Promise<void> {
  const { signal } = opts;
  const probe = async (extra: string[]): Promise<unknown> => {
    const { stdout } = await run(
      BIN.ffprobe,
      [
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        ...extra,
        '-of',
        'json',
        '-i',
        `file:${input}`,
      ],
      { timeoutMs: 60_000, ...(signal ? { signal } : {}) },
    );
    return JSON.parse(stdout);
  };
  const info = (await probe(['-show_format', '-show_streams'])) as {
    format?: { format_name?: string; duration?: string };
    streams?: Stream[];
  };
  const streams = info.streams ?? [];
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  if (!v?.width || !v.height) {
    throw new CfError('bad_request', 'The file has no picture to mark');
  }
  const formats = (info.format?.format_name ?? '').split(',');
  const codec = v.codec_name ?? '';
  const gif = codec === 'gif';
  const duration = Number(info.format?.duration ?? v.duration ?? Number.NaN);
  const still =
    !gif &&
    (formats.some((f) => STILL_FORMATS.includes(f)) ||
      (['png', 'mjpeg', 'webp', 'tiff', 'bmp'].includes(codec) && Number(v.nb_frames ?? 1) <= 1));
  // Frames come out of the decoder upright, so a phone's rotated clip is marked as it plays.
  const rotation = Math.abs(
    Number(v.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ?? v.tags?.rotate) ||
      0,
  );
  const turned = rotation % 180 === 90;
  const width = turned ? v.height : v.width;
  const height = turned ? v.width : v.height;
  const alphaWebm = codec === 'vp9' || codec === 'vp8' ? v.tags?.alpha_mode === '1' : false;

  const args = ['-v', 'error', '-nostdin', '-y'];
  if (alphaWebm) args.push('-c:v', codec === 'vp9' ? 'libvpx-vp9' : 'libvpx');
  args.push('-i', `file:${input}`);
  // The mark: one picture, which the overlay holds over every frame.
  args.push('-i', `file:${MARK.file}`);
  const short = Math.min(width, height);
  const markW = Math.min(even(short * MARK_WIDTH), even(width * 0.6));
  const markH = even((markW * MARK.height) / MARK.width);
  const margin = Math.round(short * MARK_MARGIN);
  let graph =
    `[1:v]scale=${markW}:${markH}:flags=lanczos,format=rgba,` +
    `colorchannelmixer=aa=${MARK_OPACITY}[mk];`;
  const markOn = (from: string) =>
    `[${from}][mk]overlay=x=W-w-${margin}:y=${margin}${overlayFormat(v.pix_fmt)}`;

  const ext = extname(output).toLowerCase();
  const enc = encoder(codec, v, ext, alphaWebm);
  const audio = streams.find((s) => s.codec_type === 'audio');
  const cards =
    opts.cards &&
    !still &&
    !gif &&
    !alphaWebm &&
    Number.isFinite(duration) &&
    duration > 0 &&
    !/^(yuva|rgba|argb|bgra|abgr|gbrap)/.test(v.pix_fmt ?? '');
  const rate = v.r_frame_rate && !v.r_frame_rate.startsWith('0') ? v.r_frame_rate : '25';
  const qrFile = cards && opts.qr ? `${output}.qr.ppm` : undefined;
  let seconds = Number.isFinite(duration) ? duration : 0;
  if (cards) {
    // The video's own length, to the frame: its frames over its rate.
    const fps = rateOf(rate);
    let frames = Number(v.nb_frames);
    if (!(frames > 0)) {
      const counted = (await probe([
        '-select_streams',
        'v:0',
        '-count_packets',
        '-show_entries',
        'stream=nb_read_packets',
      ])) as { streams?: Array<{ nb_read_packets?: string }> };
      frames = Number(counted.streams?.[0]?.nb_read_packets);
    }
    // A variable frame rate (frames over the nominal rate off the picture stream's own length by
    // more than a frame): that length, so the plate starts where the video ends.
    const counted = frames > 0 ? frames / fps : duration;
    const own = Number(v.duration);
    const length = (
      Number.isFinite(own) && own > 0 && Math.abs(counted - own) > 1 / fps ? own : counted
    ).toFixed(6);
    const plateFrames = Math.round(PLATE.seconds * fps);
    const plateLength = (plateFrames / fps).toFixed(6);
    const shape = shapeOf(width, height);
    // The code is drawn for the output's own size, after the plate is fitted to it.
    const spot = opts.qr ? qrSpot(shape, width, height, opts.qr) : undefined;
    if (qrFile && opts.qr && spot) await writeCardQr(opts.qr, spot.size, qrFile, spot.level);
    const sar = /^[1-9]\d*:[1-9]\d*$/.test(v.sample_aspect_ratio ?? '')
      ? v.sample_aspect_ratio
      : '1';
    args.push('-i', `file:${ASSETS}end-${shape}.mp4`);
    if (qrFile) {
      args.push('-loop', '1', '-framerate', '30', '-t', String(PLATE.seconds + 1));
      args.push('-i', `file:${qrFile}`);
    }
    // The plate fitted to the file's frame and rate, then the QR fading in over it.
    graph +=
      `[2:v]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos,` +
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x0B0806,setsar=${sar},fps=${rate}`;
    graph +=
      qrFile && spot
        ? '[fit];' +
          `[3:v]format=rgba,fade=t=in:st=${PLATE.qr_in}:d=${PLATE.qr_fade}:alpha=1[q];` +
          `[fit][q]overlay=${spot.x}:${spot.y},`
        : ',';
    graph +=
      // fps again after setpts: FFmpeg 7 drops the frame rate there, and xfade needs it.
      `trim=end_frame=${plateFrames},setpts=PTS-STARTPTS,fps=${rate},format=yuv420p[plate];` +
      // The video's last frame is held through the dissolve, so all of the video is seen and the
      // plate starts where it ends.
      `[0:v]setsar=${sar},fps=${rate},format=yuv420p,` +
      `tpad=stop_mode=clone:stop_duration=${DISSOLVE}[main];` +
      `[main][plate]xfade=transition=fade:duration=${DISSOLVE}:offset=${length}[joined];` +
      `${markOn('joined')}${enc.tail ? `,${enc.tail}` : ''}[v];`;
    // The video's sound to its last frame (silence if it has none), then the plate's voice.
    const sr = Number(audio?.sample_rate) || 48_000;
    const layout = audio
      ? (audio.channel_layout ?? (audio.channels === 1 ? 'mono' : 'stereo'))
      : 'stereo';
    const fmt = `aformat=sample_fmts=fltp:sample_rates=${sr}:channel_layouts=${layout}`;
    graph +=
      (audio
        ? `[0:a]${fmt},apad=whole_dur=${length},atrim=duration=${length}[a1];`
        : `anullsrc=r=${sr}:cl=${layout},atrim=duration=${length}[a1];`) +
      `[2:a]${fmt},apad=whole_dur=${plateLength},atrim=duration=${plateLength}[a2];` +
      '[a1][a2]concat=n=2:v=0:a=1[ca]';
    seconds = Number(length) + PLATE.seconds;
  } else {
    graph += `${markOn('0:v')}${enc.tail ? `,${enc.tail}` : ''}[v]`;
  }
  const graphFile = `${output}.graph.txt`;
  await writeFile(graphFile, graph);
  args.push('-/filter_complex', graphFile, '-map', '[v]');
  if (still) {
    args.push('-frames:v', '1', '-update', '1');
  } else if (cards) {
    // The plate's voice joins the sound, so it is encoded again, in the container's own codec.
    args.push('-map', '[ca]', ...audioCodec(audio?.codec_name ?? '', ext));
  } else {
    args.push('-map', '0:a?', '-c:a', 'copy', '-fps_mode', 'passthrough');
  }
  args.push('-map_metadata', '0', ...enc.args, ...colourArgs(v));
  args.push('-threads', String(heavyThreads()));
  if (['.mp4', '.mov', '.m4v'].includes(ext)) {
    args.push('-movflags', '+faststart');
  }
  args.push(`file:${output}`);
  try {
    await run(BIN.ffmpeg, args, {
      heavy: true,
      timeoutMs: 120_000 + seconds * 10_000,
      ...(signal ? { signal } : {}),
    });
  } finally {
    await rm(graphFile, { force: true });
    if (qrFile) await rm(qrFile, { force: true });
  }
}

/** Frames a second, from ffprobe's "num/den". */
function rateOf(rate: string): number {
  const [num, den] = rate.split('/').map(Number);
  const fps = (num ?? 25) / (den || 1);
  return Number.isFinite(fps) && fps > 0 ? fps : 25;
}

/** The plate drawn for this frame: landscape, portrait or square. */
function shapeOf(width: number, height: number): 'landscape' | 'portrait' | 'square' {
  const aspect = width / height;
  return aspect > 1.2 ? 'landscape' : aspect < 1 / 1.2 ? 'portrait' : 'square';
}

/** Sound encoded again (after the plate joins it): PCM stays PCM, else the container's codec. */
function audioCodec(codec: string, ext: string): string[] {
  if (codec.startsWith('pcm_')) return ['-c:a', codec];
  if (ext === '.webm') return ['-c:a', 'libopus', '-b:a', '192k'];
  return ['-c:a', 'aac', '-b:a', '256k'];
}

/** Overlay in the main picture's own family: RGB for RGB, else its YUV layout. */
function overlayFormat(pixFmt: string | undefined): string {
  const p = pixFmt ?? '';
  if (/^(rgb|bgr|argb|abgr|rgba|bgra|gbr|pal8|gray|ya)/.test(p)) return ':format=rgb';
  if (/^yuva?444/.test(p)) return ':format=yuv444';
  if (/^yuva?422/.test(p)) return ':format=yuv422';
  if (/^yuva?420p1\d/.test(p)) return ':format=yuv420p10';
  return ':format=yuv420';
}

interface Encoder {
  args: string[];
  /** Filters after the overlay (a pixel format, a GIF palette). */
  tail?: string;
}

const PRORES_PROFILES: Record<string, string> = {
  Proxy: '0',
  LT: '1',
  Standard: '2',
  HQ: '3',
  '4444': '4',
  '4444 XQ': '5',
};

/** The same codec family as the input, at a quality that keeps the picture. */
function encoder(codec: string, v: Stream, ext: string, alphaWebm: boolean): Encoder {
  const pix = v.pix_fmt ?? '';
  const keep = (allowed: string[], fallback: string) =>
    `format=${allowed.includes(pix) ? pix : fallback}`;
  switch (codec) {
    case 'h264':
      return {
        args: ['-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-tag:v', 'avc1'],
        tail: keep(
          ['yuv420p', 'yuvj420p', 'yuv422p', 'yuv444p', 'yuv420p10le', 'yuv422p10le'],
          'yuv420p',
        ),
      };
    case 'hevc':
      return {
        args: [
          '-c:v',
          'libx265',
          '-preset',
          'fast',
          '-crf',
          '18',
          '-tag:v',
          v.codec_tag_string === 'hev1' ? 'hev1' : 'hvc1',
          '-x265-params',
          'log-level=error',
        ],
        tail: keep(['yuv420p', 'yuv422p', 'yuv444p', 'yuv420p10le', 'yuv422p10le'], 'yuv420p'),
      };
    case 'prores': {
      const profile = PRORES_PROFILES[v.profile ?? ''] ?? '3';
      const alpha = pix.startsWith('yuva');
      return {
        args: ['-c:v', 'prores_ks', '-profile:v', profile, '-vendor', 'apl0'],
        tail: `format=${Number(profile) >= 4 ? (alpha ? 'yuva444p10le' : 'yuv444p10le') : 'yuv422p10le'}`,
      };
    }
    case 'vp9':
      return {
        args: [
          '-c:v',
          'libvpx-vp9',
          '-crf',
          '24',
          '-b:v',
          '0',
          '-deadline',
          'good',
          '-cpu-used',
          '3',
          '-row-mt',
          '1',
          ...(alphaWebm ? ['-auto-alt-ref', '0'] : []),
        ],
        tail: alphaWebm ? 'format=yuva420p' : keep(['yuv420p', 'yuv420p10le'], 'yuv420p'),
      };
    case 'vp8':
      return {
        args: [
          '-c:v',
          'libvpx',
          '-crf',
          '6',
          '-b:v',
          '40M',
          ...(alphaWebm ? ['-auto-alt-ref', '0'] : []),
        ],
        tail: alphaWebm ? 'format=yuva420p' : 'format=yuv420p',
      };
    case 'av1':
      return {
        args: ['-c:v', 'libsvtav1', '-crf', '24', '-preset', '8'],
        tail: keep(['yuv420p', 'yuv420p10le'], 'yuv420p'),
      };
    case 'gif':
      return {
        args: ['-c:v', 'gif', '-loop', '0', '-f', 'gif'],
        tail:
          'split[g1][g2];[g1]palettegen=stats_mode=full:reserve_transparent=1[pal];' +
          '[g2][pal]paletteuse=dither=sierra2_4a:alpha_threshold=128',
      };
    case 'png': {
      const alpha = /a|^pal8/.test(pix.replace(/^(gray|yuv)/, ''));
      const deep = /(48|64|16)/.test(pix);
      return {
        args: ['-c:v', 'png', '-f', 'image2'],
        tail: `format=${alpha ? (deep ? 'rgba64be' : 'rgba') : deep ? 'rgb48be' : 'rgb24'}`,
      };
    }
    case 'mjpeg':
      return {
        args: ['-c:v', 'mjpeg', '-q:v', '2', '-f', ext === '.mov' ? 'mov' : 'image2'],
        tail: keep(['yuvj420p', 'yuvj422p', 'yuvj444p'], 'yuvj420p'),
      };
    case 'webp': {
      const alpha = /a/.test(pix.replace(/^yuv/, 'x'));
      const lossless = /^(argb|bgra|rgba)$/.test(pix);
      return {
        args: [
          '-c:v',
          'libwebp',
          ...(lossless ? ['-lossless', '1'] : ['-quality', '92']),
          '-f',
          'image2',
        ],
        tail: `format=${lossless ? 'bgra' : alpha ? 'yuva420p' : 'yuv420p'}`,
      };
    }
    case 'tiff':
      return { args: ['-c:v', 'tiff', '-f', 'image2'], tail: keep(['rgb24', 'rgba'], 'rgb24') };
    case 'bmp':
      return { args: ['-c:v', 'bmp', '-f', 'image2'], tail: 'format=bgr24' };
    default:
      throw new CfError('bad_request', `A ${codec || 'unknown'} picture cannot be marked`, {
        hint: 'Marking takes H.264, HEVC, ProRes, VP8/VP9, AV1, GIF, PNG, JPEG, WebP, TIFF or BMP',
      });
  }
}

/** The input's colour tags, so the marked file plays with the same colours. */
function colourArgs(v: Stream): string[] {
  const out: string[] = [];
  // RGB pictures (PNG, GIF, TIFF) carry no YUV colour tags.
  if (!(v.pix_fmt ?? '').startsWith('yuv')) return out;
  const tag = (flag: string, value: string | undefined) => {
    if (value && value !== 'unknown' && value !== 'reserved') out.push(flag, value);
  };
  tag('-color_primaries', v.color_primaries);
  tag('-color_trc', v.color_transfer);
  tag('-colorspace', v.color_space);
  tag('-color_range', v.color_range);
  return out;
}

function even(n: number) {
  return Math.max(2, Math.round(n / 2) * 2);
}
