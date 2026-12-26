import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { MOTION_LIMITS } from '@cuttingfloor/schema';
import type { Browser, CDPSession, Page } from 'puppeteer-core';
import { clockScript } from './clock.ts';
import { libraryPath } from './document.ts';

// The renders themselves: a page stepped a frame at a time on a virtual clock (clock.ts), each
// frame captured by Chromium and piped to FFmpeg. These run in a job process the worker starts
// for each request, never in the main server: the page is agent code.
//
// Capturing a frame costs far more than stepping to it, so a motion render opens the page in
// several browsers. Every browser steps through every frame, exactly as one browser would, so
// any page (one that counts frames, draws a trail, draws Math.random each frame) ends up in the
// same state at each frame; each captures only its share, and FFmpeg gets them back in order.

/** Chromium, through a wrapper that keeps its sandbox on and its network off (tools/motion). */
export const CHROMIUM = process.env.CUTTINGFLOOR_CHROMIUM ?? '/usr/local/bin/cf-chromium';

export interface MotionJob {
  kind: 'motion' | 'still';
  width: number;
  height: number;
  fps: number;
  /** Seconds (motion). */
  duration: number;
  transparent: boolean;
  /** Seeds Math.random in the page. */
  seed?: number;
}

export type Report = (fraction: number, message: string) => void;

/**
 * Browsers per motion render: CUTTINGFLOOR_MOTION_WORKERS, else one for every two CPUs this
 * process may use (a browser keeps about two busy), up to four. A short render uses fewer, since
 * each browser costs a launch and a page load.
 */
export function motionWorkers(frames: number): number {
  const set = Number(process.env.CUTTINGFLOOR_MOTION_WORKERS);
  const most =
    Number.isInteger(set) && set > 0 ? Math.min(set, 16) : Math.min(4, Math.floor(cpus() / 2));
  return Math.max(1, Math.min(most, Math.floor(frames / FRAMES_PER_WORKER)));
}

/** CPUs this process may use: the cgroup quota (docker --cpus) when there is one. */
function cpus(): number {
  try {
    const [quota, period] = readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(/\s+/);
    if (quota && quota !== 'max' && Number(period) > 0) return Number(quota) / Number(period);
  } catch {}
  return availableParallelism();
}
const FRAMES_PER_WORKER = 15;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
};

const ORIGIN = 'http://page.invalid/';

/** A page URL as the page names it: assets/logo.png, not the origin it is served from. */
const pageUrl = (url: string) => (url.startsWith(ORIGIN) ? url.slice(ORIGIN.length) : url);
const firstLine = (text: string) => text.split('\n', 1)[0] ?? '';

/**
 * What went wrong in a page while it rendered, for the result's warnings: each problem once, in
 * the order first seen, with how often it happened. Facts, not verdicts: the render goes on.
 */
export class PageProblems {
  #seen = new Map<string, number>();
  #unlisted = 0;

  add(problem: string): void {
    const key = problem.slice(0, 300);
    const n = this.#seen.get(key);
    if (n !== undefined) this.#seen.set(key, n + 1);
    else if (this.#seen.size < MOTION_LIMITS.maxWarnings) this.#seen.set(key, 1);
    else this.#unlisted += 1;
  }

  list(): string[] {
    const out = [...this.#seen].map(([p, n]) => (n > 1 ? `${p} (${n} times)` : p));
    if (this.#unlisted) out.push(`…and ${this.#unlisted} more page problems not listed`);
    return out;
  }
}

/** Where an error happened in the page (index.html:5:15), from its stack or its location. */
function where(
  stack: string | undefined,
  location?: { url?: string | undefined; lineNumber: number; columnNumber: number },
): string {
  for (const line of (stack ?? '').split('\n', 12).slice(1)) {
    const at = line.lastIndexOf(ORIGIN);
    if (at !== -1) return ` (${line.slice(at + ORIGIN.length).replace(/\)\s*$/, '')})`;
  }
  return location?.url?.startsWith(ORIGIN)
    ? ` (${pageUrl(location.url)}:${location.lineNumber + 1}:${location.columnNumber + 1})`
    : '';
}

/** Collects the page's uncaught errors, console errors and failed loads into `problems`. */
async function watchPage(cdp: CDPSession, problems: PageProblems): Promise<void> {
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => {
    const e = d.exception;
    const text = e?.description ?? (e && 'value' in e ? String(e.value) : d.text);
    // A syntax error has no stack, only where it was found.
    const frame = d.stackTrace?.callFrames[0] ?? d;
    problems.add(
      `Uncaught ${firstLine(text).replace(/^Uncaught /, '')}${where(e?.description, frame)}`,
    );
  });
  cdp.on('Runtime.consoleAPICalled', ({ type, args, stackTrace }) => {
    if (type !== 'error' && type !== 'assert') return;
    const text = args
      .map((a) => a.description ?? ('value' in a ? String(a.value) : a.type))
      .join(' ');
    problems.add(
      `console.${type}: ${firstLine(text)}${where(undefined, stackTrace?.callFrames[0])}`,
    );
  });
  cdp.on('Log.entryAdded', ({ entry }) => {
    if (entry.level !== 'error' && entry.level !== 'warning') return;
    if (!['network', 'worker', 'other', 'rendering', 'security', 'xml'].includes(entry.source))
      return;
    const url = entry.url ?? '';
    // Headless Chromium asks for a favicon no page named.
    if (url === `${ORIGIN}favicon.ico`) return;
    const failed = /^Failed to load resource: (.*)$/.exec(entry.text);
    if (!failed) return problems.add(entry.text);
    const why = /ERR_BLOCKED_BY_CLIENT/.test(failed[1] ?? '')
      ? 'blocked, the page has no network'
      : /status of 404/.test(failed[1] ?? '')
        ? 'not found'
        : (failed[1] ?? '');
    problems.add(`Could not load ${pageUrl(url)}: ${why}`);
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
}

/**
 * Work that fails as soon as the page crashes. Not a race against one promise that never settles
 * while the page is well: each race adds a reaction to it that keeps the work's result, so every
 * frame captured would stay in memory until the render ends.
 */
export class CrashWatch {
  #error: Error | undefined;
  readonly #waiting = new Set<(error: Error) => void>();

  crash(error: Error): void {
    this.#error ??= error;
    for (const fail of this.#waiting) fail(this.#error);
    this.#waiting.clear();
  }

  guard<T>(work: Promise<T>): Promise<T> {
    if (this.#error) {
      work.catch(() => undefined);
      return Promise.reject(this.#error);
    }
    return new Promise<T>((resolve, reject) => {
      this.#waiting.add(reject);
      work.then(resolve, reject).finally(() => this.#waiting.delete(reject));
    });
  }
}

/** Loads root/entry in a fresh browser, with only root's files and lib/ answering requests. */
async function openPage(
  root: string,
  entry: string,
  job: MotionJob,
  profile: string,
  /** Where the page's problems go; none for a browser whose problems another one reports. */
  problems: PageProblems | undefined,
): Promise<{
  browser: Browser;
  page: Page;
  cdp: CDPSession;
  guard: <T>(work: Promise<T>) => Promise<T>;
}> {
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({
    executablePath: CHROMIUM,
    headless: true,
    // Talk over a pipe, not a loopback port: the browser needs no network at all.
    pipe: true,
    userDataDir: profile,
    args: [
      // Headless Chromium stops answering repeated screenshots of a window under about 80 px
      // tall; the viewport and capture clip stay at the job size.
      `--window-size=${Math.max(job.width, 256)},${Math.max(job.height, 256)}`,
      '--force-device-scale-factor=1',
      '--force-color-profile=srgb',
      '--font-render-hinting=none',
      '--disable-dev-shm-usage',
      // No GPU here: WebGL (three.js, canvas pages) comes from SwiftShader, Chromium's software
      // renderer, which recent Chromium only uses when asked.
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--hide-scrollbars',
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: job.width, height: job.height, deviceScaleFactor: 1 });
    await page.evaluateOnNewDocument(clockScript(job.seed ?? 1));
    const cdp = await page.createCDPSession();
    if (problems) await watchPage(cdp, problems);
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith('data:') || url.startsWith('blob:')) return void req.continue();
      if (!url.startsWith(ORIGIN)) return void req.abort('blockedbyclient');
      const rel = normalize(decodeURIComponent(new URL(url).pathname)).replace(/^\/+/, '');
      if (rel.startsWith('..')) return void req.abort('accessdenied');
      const file = (rel.startsWith('lib/') && libraryPath(rel.slice(4))) || join(root, rel);
      readFile(file).then(
        (body) =>
          req.respond({
            status: 200,
            contentType: TYPES[extname(rel).toLowerCase()] ?? 'application/octet-stream',
            headers: { 'access-control-allow-origin': '*' },
            body,
          }),
        () => req.respond({ status: 404, body: '' }),
      );
    });
    // A page that crashes (out of memory, too many workers) fails now rather than at the timeout.
    const watch = new CrashWatch();
    page.on('error', (e) => watch.crash(new Error(`The page crashed: ${e.message}`)));
    const guard = <T>(work: Promise<T>) => watch.guard(work);
    await guard(page.goto(`${ORIGIN}${entry}`, { waitUntil: 'load', timeout: 30_000 }));
    // First frame, then web fonts and window.__ready (a promise the page may set for work it
    // finishes after load), for up to ten real seconds.
    await guard(page.evaluate('window.__cf.seek(0)'));
    await guard(
      Promise.race([
        page.evaluate('Promise.all([document.fonts.ready, window.__ready]).then(() => undefined)'),
        new Promise((r) => setTimeout(r, 10_000)),
      ]),
    );
    if (job.transparent) {
      await cdp.send('Emulation.setDefaultBackgroundColorOverride', {
        color: { r: 0, g: 0, b: 0, a: 0 },
      });
    }
    return { browser, page, cdp, guard };
  } catch (error) {
    await browser.close().catch(() => undefined);
    throw error;
  }
}

async function capture(cdp: CDPSession, job: MotionJob): Promise<Buffer> {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
    captureBeyondViewport: false,
    clip: { x: 0, y: 0, width: job.width, height: job.height, scale: 1 },
  });
  return Buffer.from(data, 'base64');
}

const withLogs = (e: unknown, problems: PageProblems) =>
  Object.assign(e instanceof Error ? e : new Error(String(e)), { console: problems.list() });

/** A render's file, and what went wrong in the page while it rendered. */
export interface Rendered {
  file: string;
  warnings: string[];
}

export interface RenderOptions {
  /** Page to load, relative to the folder. Default index.html. */
  entry?: string;
  /** Output file. Default out.mov (transparent), out.mp4 or out.png in the folder. */
  out?: string;
  /** Browser profile folder. Default profile/ in the folder. Each browser gets a folder in it. */
  profile?: string;
  /** Browsers to capture with. Default motionWorkers(frames). */
  workers?: number;
}

/**
 * Renders dir/index.html frame by frame: ProRes 4444 with alpha (transparent) or H.264, at the
 * job's size, rate and length.
 */
export async function renderMotion(
  dir: string,
  job: MotionJob,
  report: Report,
  options: RenderOptions = {},
): Promise<Rendered> {
  const out = options.out ?? join(dir, job.transparent ? 'out.mov' : 'out.mp4');
  const total = Math.max(1, Math.round(job.duration * job.fps));
  const workers = Math.max(1, Math.min(options.workers ?? motionWorkers(total), total));
  const profile = options.profile ?? join(dir, 'profile');
  report(0, workers > 1 ? `loading ${workers} browsers` : 'loading');
  // Every browser runs the same page, so only the first one's problems are kept.
  const problems = new PageProblems();
  const opened = await Promise.allSettled(
    Array.from({ length: workers }, (_, w) =>
      openPage(
        dir,
        options.entry ?? 'index.html',
        job,
        join(profile, `w${w}`),
        w === 0 ? problems : undefined,
      ),
    ),
  );
  const pages = opened.flatMap((o) => (o.status === 'fulfilled' ? [o.value] : []));
  const closeAll = () => Promise.all(pages.map((p) => p.browser.close().catch(() => undefined)));
  const failed = opened.find((o) => o.status === 'rejected');
  if (failed) {
    await closeAll();
    throw withLogs(failed.reason, problems);
  }
  const codec = job.transparent
    ? ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0']
    : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p'];
  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      String(job.fps),
      '-c:v',
      'png',
      '-i',
      '-',
      '-vf',
      `scale=out_color_matrix=bt709:out_range=tv,format=${job.transparent ? 'yuva444p10le' : 'yuv420p'}`,
      ...codec,
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-r',
      String(job.fps),
      ...(out.endsWith('.mp4') ? ['-movflags', '+faststart'] : []),
      out,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let ffmpegErr = '';
  ffmpeg.stderr.on('data', (d: Buffer) => {
    ffmpegErr = (ffmpegErr + d.toString()).slice(-2000);
  });
  const finished = new Promise<void>((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`FFmpeg failed: ${ffmpegErr.trim()}`)),
    );
  });
  finished.catch(() => undefined);

  // Frames captured but not yet written, by index. A browser may run at most `ahead` frames
  // past the writer, so memory stays at a few frames however long the render.
  const ready = new Map<number, Buffer>();
  const ahead = workers * 2;
  let written = 0;
  let stopped: unknown;
  let wake: () => void = () => undefined;
  let changed = new Promise<void>((r) => {
    wake = r;
  });
  const signal = () => {
    const w = wake;
    changed = new Promise<void>((r) => {
      wake = r;
    });
    w();
  };
  const step = async (w: number) => {
    const { page, cdp, guard } = pages[w] as (typeof pages)[number];
    for (let i = 0; i < total; i++) {
      if (stopped) return;
      await guard(page.evaluate(`window.__cf.seek(${i / job.fps})`));
      if (i % workers !== w) continue;
      while (i - written >= ahead && !stopped) await changed;
      if (stopped) return;
      ready.set(i, await guard(capture(cdp, job)));
      signal();
    }
  };
  const write = async () => {
    while (written < total) {
      const png = ready.get(written);
      if (!png) {
        if (stopped) return;
        await changed;
        continue;
      }
      ready.delete(written);
      if (!ffmpeg.stdin.write(png)) {
        await new Promise<void>((resolve, reject) => {
          ffmpeg.stdin.once('drain', resolve);
          finished.catch(reject);
        });
      }
      if (written % 5 === 0) report(written / total, `frame ${written + 1} of ${total}`);
      written += 1;
      signal();
    }
  };
  const stop = (e: unknown) => {
    stopped ??= e;
    signal();
    throw e;
  };
  try {
    await Promise.all([...pages.map((_, w) => step(w).catch(stop)), write().catch(stop)]);
    if (stopped) throw stopped;
    ffmpeg.stdin.end();
    await finished;
    report(1, 'encoded');
    return { file: out, warnings: problems.list() };
  } catch (e) {
    throw withLogs(stopped ?? e, problems);
  } finally {
    if (!ffmpeg.stdin.writableEnded) ffmpeg.stdin.destroy();
    if (ffmpeg.exitCode === null) ffmpeg.kill('SIGKILL');
    await closeAll();
  }
}

/** Screenshots dir/index.html at the job size to dir/out.png, transparent where nothing paints. */
export async function renderStill(
  dir: string,
  job: MotionJob,
  report: Report,
  options: RenderOptions = {},
): Promise<Rendered> {
  report(0.2, 'loading');
  const problems = new PageProblems();
  const { browser, cdp, guard } = await openPage(
    dir,
    options.entry ?? 'index.html',
    job,
    options.profile ?? join(dir, 'profile'),
    problems,
  ).catch((e) => {
    throw withLogs(e, problems);
  });
  try {
    report(0.7, 'capturing');
    const out = options.out ?? join(dir, 'out.png');
    await writeFile(out, await guard(capture(cdp, job)));
    return { file: out, warnings: problems.list() };
  } catch (e) {
    throw withLogs(e, problems);
  } finally {
    await browser.close().catch(() => undefined);
  }
}
