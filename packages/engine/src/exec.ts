import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type ChildProcess,
  type ChildProcessWithoutNullStreams,
  type StdioOptions,
  spawn,
} from 'node:child_process';
import { availableParallelism } from 'node:os';
import { CfError, serverBusy } from '@cuttingfloor/schema';

/** Engine binaries. The image pins them; env vars override for development. */
export const BIN = {
  ffmpeg: process.env.CUTTINGFLOOR_FFMPEG ?? 'ffmpeg',
  ffprobe: process.env.CUTTINGFLOOR_FFPROBE ?? 'ffprobe',
  melt: process.env.CUTTINGFLOOR_MELT ?? 'melt',
  fcScan: 'fc-scan',
  whisper: process.env.CUTTINGFLOOR_WHISPER ?? 'whisper-cli',
  vision: process.env.CUTTINGFLOOR_VISION ?? 'cf-vision',
  segment: process.env.CUTTINGFLOOR_SEGMENT ?? 'cf-segment',
  music: process.env.CUTTINGFLOOR_MUSIC ?? 'cf-music',
  zip: 'zip',
  mkfifo: 'mkfifo',
  tts: process.env.CUTTINGFLOOR_TTS ?? 'sherpa-onnx-offline-tts',
  diarize: process.env.CUTTINGFLOOR_DIARIZE ?? 'sherpa-onnx-offline-speaker-diarization',
  tar: 'tar',
  fcList: 'fc-list',
  fcMatch: 'fc-match',
};

export interface RunOptions {
  /**
   * A render (melt, an encode, a model): it waits for one of the render slots this process
   * shares, so a busy server queues work instead of running out of memory. The timeout counts
   * from when it starts, not while it waits.
   */
  heavy?: boolean;
  /** While a heavy run waits: how many runs are ahead of it (called again as that changes). */
  onQueue?: (ahead: number) => void;
  signal?: AbortSignal;
  /** Called with each stderr line as it arrives (progress parsing). */
  onLine?: (line: string) => void;
  timeoutMs?: number;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

/** Renders that may run at once in this process: CUTTINGFLOOR_MAX_RENDERS, else half the CPUs. */
let renderLimit = Math.max(
  1,
  Number(process.env.CUTTINGFLOOR_MAX_RENDERS) ||
    Math.max(2, Math.floor(availableParallelism() / 2)),
);
let rendering = 0;
const renderQueue: Array<{ grant: () => void; onQueue?: ((ahead: number) => void) | undefined }> =
  [];

/** Sets how many heavy runs may go at once (the server sets it from its config). */
export function setRenderLimit(limit: number): void {
  renderLimit = Math.max(1, Math.floor(limit));
  while (rendering < renderLimit && renderQueue.length) next();
}

/**
 * Threads one heavy run may use: its share of the CPUs, so the runs allowed at once never ask
 * for more cores than there are. `most` caps it for tools that gain nothing past a few.
 */
export function heavyThreads(most = Number.POSITIVE_INFINITY): number {
  return Math.max(1, Math.min(most, Math.floor(availableParallelism() / renderLimit)));
}

/** Heavy runs going now, the limit, and how many wait. */
export function renderLoad(): { running: number; limit: number; waiting: number } {
  return { running: rendering, limit: renderLimit, waiting: renderQueue.length };
}

function next(): void {
  const first = renderQueue.shift();
  if (!first) return;
  rendering += 1;
  first.grant();
  tellQueue();
}

/** Tells each waiting run how many are ahead of it now. */
function tellQueue(): void {
  for (const [i, w] of renderQueue.entries()) w.onQueue?.(i);
}

/** Waits for a render slot; resolves with its release. */
function renderSlot(
  signal: AbortSignal | undefined,
  onQueue: ((ahead: number) => void) | undefined,
): Promise<() => void> {
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    rendering -= 1;
    while (rendering < renderLimit && renderQueue.length) next();
  };
  if (rendering < renderLimit && !renderQueue.length) {
    rendering += 1;
    return Promise.resolve(release);
  }
  return new Promise((resolve, reject) => {
    const entry = { grant: () => resolve(release), onQueue };
    renderQueue.push(entry);
    onQueue?.(renderQueue.length - 1);
    signal?.addEventListener(
      'abort',
      () => {
        const at = renderQueue.indexOf(entry);
        if (at < 0) return;
        renderQueue.splice(at, 1);
        tellQueue();
        reject(new CfError('cancelled', 'Cancelled'));
      },
      { once: true },
    );
  });
}

/** Who hears about heavy runs waiting for a slot, for work deep inside a job. */
const queueWatch = new AsyncLocalStorage<{
  queued: (ahead: number) => void;
  started: () => void;
}>();

/**
 * Runs `work` so that any heavy run inside it that has to wait reports where it stands
 * (`queued`) and when it gets its slot (`started`): a job's status says it waits for a render.
 */
export function watchRenderQueue<T>(
  watch: { queued: (ahead: number) => void; started: () => void },
  work: () => Promise<T>,
): Promise<T> {
  return queueWatch.run(watch, work);
}

/** Process groups of engines running now, killed if this process exits first. */
const live = new Set<ChildProcess>();
let exitHook = false;

/**
 * Spawns an engine in a process group of its own, so killing it kills anything it started too
 * (a helper process holding its pipes open would otherwise keep it "running" after a kill).
 */
export function spawnEngine(
  bin: string,
  args: string[],
  options: { cwd?: string | undefined; env?: NodeJS.ProcessEnv | undefined; stdio: StdioOptions },
): ChildProcessWithoutNullStreams {
  // The streams a caller asked for as pipes are there; it reads only those. Only these options
  // pass, so an engine never runs through a shell: its arguments reach it as they are (AGENTS.md).
  const child = spawn(bin, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: options.stdio,
    detached: process.platform !== 'win32',
  }) as ChildProcessWithoutNullStreams;
  live.add(child);
  child.once('exit', () => live.delete(child));
  child.once('error', () => live.delete(child));
  if (!exitHook) {
    exitHook = true;
    process.once('exit', () => {
      for (const c of live) killTree(c);
    });
  }
  return child;
}

/** SIGKILL to a spawned engine and its whole process group. */
export function killTree(child: ChildProcess): void {
  if (child.pid && process.platform !== 'win32') {
    try {
      process.kill(-child.pid, 'SIGKILL');
      return;
    } catch {
      // The group is gone already, or it was never a group leader: kill the process itself.
    }
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // Already gone.
  }
}

/** After a kill, how long to wait for an engine's pipes to close before giving up on them. */
export const KILL_SETTLE_MS = 3000;

/**
 * Waits for a render slot for heavy work that runs its own processes (a pipeline); resolves
 * with its release, which the caller must call.
 */
export async function heavySlot(signal?: AbortSignal): Promise<() => void> {
  const watch = queueWatch.getStore();
  let waited = false;
  const release = await renderSlot(
    signal,
    watch
      ? (ahead) => {
          waited = true;
          watch.queued(ahead);
        }
      : undefined,
  );
  if (waited) watch?.started();
  return release;
}

/**
 * Runs an engine binary with an argument list (never a shell). Rejects with engine_error, or
 * server_busy when the machine has no memory or processes left for it.
 */
export async function run(
  bin: string,
  args: string[],
  options: RunOptions = {},
): Promise<RunResult> {
  if (!options.heavy) return spawnRun(bin, args, options);
  const watch = queueWatch.getStore();
  let waited = false;
  const onQueue =
    options.onQueue || watch
      ? (ahead: number) => {
          waited = true;
          options.onQueue?.(ahead);
          watch?.queued(ahead);
        }
      : undefined;
  const release = await renderSlot(options.signal, onQueue);
  if (waited) watch?.started();
  try {
    return await spawnRun(bin, args, options);
  } finally {
    release();
  }
}

function spawnRun(bin: string, args: string[], options: RunOptions): Promise<RunResult> {
  return new Promise((resolve, rawReject) => {
    if (options.signal?.aborted) {
      rawReject(new CfError('cancelled', 'Cancelled'));
      return;
    }
    let done = false;
    const reject = (error: unknown) => {
      if (done) return;
      done = true;
      rawReject(error);
    };
    const child = spawnEngine(bin, args, {
      cwd: options.cwd,
      // MLT's Qt modules (qtblend) refuse to load without a display variable; Qt itself renders
      // offscreen and never connects to it.
      // MLT keeps every source it has opened decoding until the render ends, each with its own
      // decoder threads: at the default (one per core) a 1080p source holds about 65 MB, so a
      // timeline of 100+ sources ran the server out of memory. A render's share of the cores
      // decodes as fast, at about 40 MB a source (measured with melt 7.30).
      env: {
        DISPLAY: ':0',
        MLT_AVFORMAT_THREADS: String(heavyThreads()),
        ...process.env,
        QT_QPA_PLATFORM: 'offscreen',
        ...options.env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const out = child.stdout;
    const err = child.stderr;
    let stdout = '';
    let stderr = '';
    let pending = '';
    // Settles even if something still holds the pipes open after the kill.
    let settle: ReturnType<typeof setTimeout> | undefined;
    const killer = () => {
      killTree(child);
      settle ??= setTimeout(() => {
        cleanup();
        out.destroy();
        err.destroy();
        reject(
          options.signal?.aborted
            ? new CfError('cancelled', 'Cancelled')
            : new CfError('engine_error', `${bin} did not stop when killed`, {
                hint: 'The engine took too long and was stopped',
              }),
        );
      }, KILL_SETTLE_MS);
      settle.unref();
    };
    options.signal?.addEventListener('abort', killer, { once: true });
    let timedOut = false;
    const timer = options.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          killer();
        }, options.timeoutMs)
      : undefined;
    out.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    err.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
      if (stderr.length > 1_000_000) stderr = stderr.slice(-500_000);
      if (options.onLine) {
        pending += chunk;
        const lines = pending.split(/\r|\n/);
        pending = lines.pop() ?? '';
        for (const line of lines) if (line) options.onLine(line);
      }
    });
    child.on('error', (error) => {
      cleanup();
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOMEM' || code === 'EAGAIN') {
        reject(
          serverBusy(
            `No memory or processes left to start ${bin} (${code})`,
            'raise the Docker memory limit, or lower CUTTINGFLOOR_MAX_RENDERS',
          ),
        );
        return;
      }
      reject(
        new CfError('engine_error', `Could not start ${bin}: ${error.message}`, {
          hint: 'The engines ship in the Docker image; run cuttingfloor there',
        }),
      );
    });
    child.on('close', (code, sig) => {
      cleanup();
      if (options.signal?.aborted) {
        reject(new CfError('cancelled', 'Cancelled'));
      } else if (code === 0) {
        done = true;
        resolve({ stdout, stderr });
      } else {
        const tail = stderr.trim().split('\n').slice(-6).join('\n');
        // A SIGKILL we didn't send is the kernel's out-of-memory killer.
        if (!timedOut && sig === 'SIGKILL') {
          const busy = serverBusy(
            `${bin} was stopped by the system, most likely out of memory`,
            'raise the Docker memory limit, or lower CUTTINGFLOOR_MAX_RENDERS',
          );
          reject(
            new CfError(busy.code, busy.message, {
              ...(busy.hint ? { hint: busy.hint } : {}),
              detail: { ...busy.detail, stderr: tail },
            }),
          );
          return;
        }
        const hint = timedOut ? 'The engine took too long and was stopped' : undefined;
        reject(
          new CfError('engine_error', `${bin} failed (${sig ?? `exit ${code}`})`, {
            detail: { stderr: tail },
            ...(hint ? { hint } : {}),
          }),
        );
      }
    });
    function cleanup() {
      if (timer) clearTimeout(timer);
      if (settle) clearTimeout(settle);
      options.signal?.removeEventListener('abort', killer);
    }
  });
}

/** Engine versions for the health resource. Missing engines report null. */
export async function engineVersions(): Promise<Record<string, string | null>> {
  const first = async (bin: string, args: string[]) => {
    try {
      const { stdout, stderr } = await run(bin, args, { timeoutMs: 10_000 });
      return (stdout || stderr).split('\n')[0]?.trim() ?? null;
    } catch {
      return null;
    }
  };
  const [ffmpeg, melt] = await Promise.all([
    first(BIN.ffmpeg, ['-version']),
    first(BIN.melt, ['--version']),
  ]);
  return { ffmpeg, melt };
}

let fonts: Promise<string[]> | undefined;

/** Font families installed in the image (what text styles can name), from fontconfig. */
export function installedFonts(): Promise<string[]> {
  fonts ??= run(BIN.fcList, [':', 'family'], { timeoutMs: 30_000 })
    .then(({ stdout }) =>
      [...new Set(stdout.split('\n').flatMap((l) => l.split(',')[0]?.trim() || []))].sort(),
    )
    .catch(() => []);
  return fonts;
}

/**
 * Installed font families that have every character of `text` beyond plain ASCII (which every
 * family has), from fontconfig's own coverage; [] when the text is all ASCII or nothing covers it.
 */
export async function fontsCovering(text: string): Promise<string[]> {
  return familiesCovering(beyondAscii(text).slice(0, 256), '');
}

/**
 * Characters of `text` that no installed outline font has. Text (libass) is drawn in one colour,
 * so a character only a colour font has (an emoji in Noto Color Emoji) shows as an empty box.
 * [] when fontconfig can't answer.
 */
export async function charactersWithoutOutline(text: string): Promise<string[]> {
  // Joiners and variation selectors are invisible: they shape their neighbours.
  const points = beyondAscii(text)
    .filter((p) => p !== 0x200d && (p < 0xfe00 || p > 0xfe0f))
    .slice(0, 64);
  if (!points.length) return [];
  if ((await familiesCovering(points, ':color=false', true)).length) return [];
  const each = await Promise.all(
    points.map(async (p) =>
      (await familiesCovering([p], ':color=false', true)).length ? [] : [p],
    ),
  );
  return each.flat().map((p) => String.fromCodePoint(p));
}

function beyondAscii(text: string): number[] {
  return [...new Set(Array.from(text, (c) => c.codePointAt(0) ?? 0))].filter(
    (p) => p > 0x7e && !/\s/u.test(String.fromCodePoint(p)),
  );
}

async function familiesCovering(points: number[], pattern: string, failOpen = false) {
  if (!points.length) return [];
  return run(
    BIN.fcList,
    [`:charset=${points.map((p) => p.toString(16)).join(' ')}${pattern}`, 'family'],
    {
      timeoutMs: 30_000,
    },
  )
    .then(({ stdout }) =>
      [...new Set(stdout.split('\n').flatMap((l) => l.split(',')[0]?.trim() || []))]
        // fontconfig's hidden last-resort family has a box for everything.
        .filter((f) => !f.startsWith('.'))
        .sort(),
    )
    .catch(() => (failOpen ? ['?'] : []));
}
