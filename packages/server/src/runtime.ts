import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { availableParallelism, hostname } from 'node:os';
import { extname, isAbsolute, join } from 'node:path';
import {
  type BlobKey,
  defineCollection,
  MongoRecords,
  mongoUri,
  ownerKey,
  PublicBucket,
  type PublicFiles,
  type S3Settings,
  ScoreStore,
  s3SettingsFromEnv,
  TimelineStore,
  Workspace,
} from '@cuttingfloor/core';
import {
  CLAP_MODEL,
  clapSounds,
  clapTexts,
  MEDIA_TTL_MS,
  MediaLibrary,
  renderLoad,
  setRenderLimit,
  watchRenderQueue,
} from '@cuttingfloor/engine';
import { FileJobStore, hostSampler, type Job, type JobResult, JobRunner } from '@cuttingfloor/jobs';
import { CfError, KEEP, type LibrarySound, type SoundShareInput } from '@cuttingfloor/schema';
import { CALLS, CALLS_TTL_MS, type CallEntry, jobEnd, recordCall } from './calls.ts';
import { DEMO_CLIP_URLS } from './demo-clips.ts';
import { Drain } from './drain.ts';
import { exportText } from './export-text.ts';
import {
  DownloadGate,
  type GateHooks,
  KAZI_REVIEW_COPIES,
  type KaziPay,
  RELEASES,
} from './gate.ts';
import { METER, METER_TTL_MS, type MeterEntry, meterJob, meterJudgments } from './meter.ts';
import { attachment, outputMime } from './mime.ts';
import { Outputs } from './outputs.ts';
import { LEAD, leadWith } from './result.ts';
import { LIVE_LIMITS, LIVE_LINKS } from './score-live.ts';
import { type AgentRuns, SKILL_ROUNDS } from './skill-review/review.ts';
import {
  MongoSoundLibrary,
  RemoteSoundLibrary,
  SOUND_FILES,
  type SoundLibrary,
} from './sound-library.ts';
import { SoundSharing } from './sound-share.ts';
import { Uploads } from './uploads.ts';
import { SERVER_VERSION } from './version.ts';

/**
 * A signed output link as signOutput writes it, on any origin (the public URL may have moved):
 * /outputs/ or /watch/, owner key, id, file name, exp and sig.
 */
const SIGNED_LINK =
  /https?:\/\/[^/\s"\\]+\/(outputs|watch)\/([A-Za-z0-9_-]{1,64}\/(?:j|f|m)_[0-9a-z]{26}\/[^/?\s"\\]+)\?exp=(\d+)&sig=([A-Za-z0-9_-]+)/g;

/**
 * The signature a render node puts on the links it writes: it holds no signing key, so the link
 * opens nothing until an API node signs it again for the file's own owner (freshLinks, handOut).
 */
export const UNSIGNED = 'unsigned';

/**
 * The `_meta` key of a result's short-lived link that plays a watermarked file it names, for a
 * view or an app (the model never reads `_meta`); PLAY_URLS holds one per file id.
 */
export const PLAY_URL = 'cuttingfloor/play_url';
export const PLAY_URLS = 'cuttingfloor/play_urls';
/** How long a play link works: a view or app reads the result again for a fresh one. */
export const PLAY_URL_TTL_MS = 60 * 60_000;
/** The `_meta` key of the link the owner's view posts a share to, by release id. */
export const SHARE_URLS = 'cuttingfloor/share_urls';
/** `_meta` key: a watermarked file's way to download through Kazi, by release id (gate.kaziPage). */
export const KAZI_URLS = 'cuttingfloor/kazi_urls';
const SHARE_URL_TTL_MS = 60 * 60_000;

/** What handOut takes and gives: a tool's result, or the stored result of a job. */
export interface HandedOut {
  structuredContent?: Record<string, unknown> | undefined;
  content?: Array<{ type: string; text?: string; uri?: string } & Record<string, unknown>>;
  _meta?: Record<string, unknown> | undefined;
}

/** Usage counts an older build kept per owner; nothing writes them now, and what is left goes. */
const LEGACY_USAGE = defineCollection<unknown>({
  name: 'usage',
  scope: 'owner',
  fs: { dir: 'usage' },
});

const FUNNEL_TTL_MS = 400 * 24 * 3_600_000;

/** Hosted sign-in steps, grouped by day (apps/hosted funnel.ts writes them). */
export const FUNNEL_DAYS = defineCollection<unknown>({
  name: 'funnel',
  scope: 'global',
  fs: { dir: (day) => `funnel/${day}` },
  // A day goes whole, by its newest step: its oldest is up to a day older.
  db: { ttlMs: FUNNEL_TTL_MS + 24 * 3_600_000 },
});

/**
 * Hosted: an owner's downloads, one record per file and UTC day (`{file_id}.{yyyy-mm-dd}`;
 * apps/hosted downloads.ts writes them). Kept as long as sign-in steps.
 */
export const DOWNLOADS = defineCollection<DownloadDay>({
  name: 'downloads',
  scope: 'owner',
  fs: { dir: 'downloads' },
  db: { ttlMs: FUNNEL_TTL_MS },
});

export interface DownloadDay {
  /** The signed link's id: an export job (`j_`), kept frames (`f_`) or a media item (`m_`). */
  file_id: string;
  name: string;
  /** The UTC day, yyyy-mm-dd. */
  day: string;
  first_at: string;
  last_at: string;
  /** Fetches to save the file (the raw link, the page's Download), not counting a player's later ranges. */
  downloads: number;
  /** Fetches to play or show it (the watch page's player, an inline fetch). */
  plays: number;
  /** Watch pages opened. */
  page_views: number;
  /** Of the saves, those from a chat view's Download button (its link carries via=view). */
  from_view?: number;
  /** Of the watch pages, those opened while the account had too few credits to remove the mark. */
  short_views?: number;
  /** Presses of Remove the watermark (the page's button or the final link) that got the clean copy. */
  released?: number;
  /** Presses refused for too few credits (the page saying how many are needed). */
  refused_short?: number;
  /** Of those refusals, the times Get credits was followed to the account page. */
  get_credits?: number;
  /** Shares for discussion sent from the owner's view (its page on Kazi). */
  shares?: number;
  /** People those shares were sent to, counted once per share. */
  share_recipients?: number;
  /** Files attached to those shares. */
  share_attachments?: number;
  /** Shares that did not go out (refused by Kazi, a limit, or Kazi unreachable). */
  share_failed?: number;
  /** The client of the day's first request, from its User-Agent (`Mozilla`, `openai-mcp`). */
  agent: string;
}

export interface RuntimeConfig {
  /** Data root: timelines, media, jobs, outputs and caches, all with TTLs. */
  dataDir: string;
  /**
   * The account Kazi's demo guests use, where demo clips are kept imported and analysed: another
   * account's import of a demo clip shares that copy's files and analyses (never anything else).
   */
  demoOwner?: string;
  /** The demo clips' urls (default: DEMO_CLIP_URLS), the only media demoOwner shares. */
  demoUrls?: string[];
  /** `local`: one user, path imports from media roots, exports copied to `exportsDir`. */
  mode: 'local' | 'hosted';
  /** Base URL clients reach this server on, for signed output links. */
  publicUrl: string;
  mediaRoots: string[];
  exportsDir: string | null;
  maxJobs: number;
  /** Cut-outs at once, apart from maxJobs. */
  heavyJobs?: number;
  /**
   * The least time a running job may go without any progress before it is ended as stalled and
   * its slot freed; jobs over long media get more. Default 300.
   */
  stallSeconds?: number;
  /** Job slots, beyond maxJobs, that only short jobs take. Default 1. */
  shortJobs?: number;
  /** Jobs reading at most this many seconds of media count as short. Default 60. */
  shortJobSeconds?: number;
  /**
   * This server's part in a render pool (CUTTINGFLOOR_POOL_ROLE): `api` takes calls and leaves
   * long work to render nodes; `node` is a render node, running `slots` pool jobs at once.
   * `release` is the release it runs (CUTTINGFLOOR_RELEASE). Absent: every job runs here.
   */
  pool?: { role: 'api' | 'node'; release: string; slots: number };
  /**
   * Renders (melt, encodes, transcription) that may run at once, jobs and inline previews
   * together; the rest wait their turn. Default: half the CPUs, at least 2.
   */
  maxRenders?: number;
  outputUrlTtlMs: number;
  maxDownloadBytes: number;
  allowPrivateUrls: boolean;
  /** Largest output `resources/read` returns inline; bigger ones answer with the signed URL. */
  inlineMaxBytes: number;
  /** Where downloaded models (transcription) live. Default: `models` under the data root. */
  modelsDir?: string;
  /** The motion sandbox (cuttingfloor motion-worker) for create.motion and create.still. */
  motionUrl: string | null;
  /** This server's name in job records, so servers sharing a data root know whose jobs are whose. */
  node?: string;
  /** TypeSafe's API, for judge.ask and media.analyze look. Default: api.typesafe.ai. */
  typesafeUrl?: string;
  /** sync. labs' API, for create.lipsync. Default: api.sync.so. */
  syncUrl?: string;
  /** Google's Gemini API, for media.hear. Default: generativelanguage.googleapis.com. */
  geminiUrl?: string;
  /** Hosted: the account page where users save their own provider keys (named in errors). */
  keysUrl?: string;
  /** Hosted: the account page's file drop, where users send files (named in hints). */
  uploadPage?: string;
  /** Local mode: the folder on the user's machine compose mounts at /media/videos. */
  mediaHostPath?: string;
  /**
   * The key that signs download, watch and upload links (CUTTINGFLOOR_URL_SECRET): at least 32
   * bytes, base64 or base64url. Set, every server given it signs and checks the same links and
   * `secret.key` under the data root is never made or read. Unset, the key is that file.
   */
  urlSecret?: string;
  /**
   * Records in MongoDB instead of JSON files under the data root (CUTTINGFLOOR_RECORDS=mongo),
   * for a deployment of more than one server. Files stay under the data root. `uri` is a secret:
   * it is never logged.
   */
  records?: { store: 'mongo'; uri: string; db: string };
  /**
   * Files in an S3 bucket instead of under the data root (CUTTINGFLOOR_BLOBS=s3). The data root
   * then holds this server's caches only. Its keys are secrets: never logged.
   */
  s3?: S3Settings;
  /**
   * Files in a bucket with records still in JSON files under the data root: for development and
   * tests only (CUTTINGFLOOR_S3_FILE_RECORDS=1). Files in a bucket are for more than one server,
   * which only share records in MongoDB, so without this a server refuses to start that way.
   */
  s3FileRecords?: boolean;
  /**
   * A server beside the one in production, on a copy of its data (CUTTINGFLOOR_STANDBY=1): it
   * answers requests, and does nothing to the data by itself. No sweep at start or by the hour,
   * no recovery of jobs, at start or by the minute.
   */
  standby?: boolean;
  /**
   * Takes no new work from the start (CUTTINGFLOOR_DRAIN=1); a file named `drain` in the data
   * root does the same with no restart (drain.ts).
   */
  drain?: boolean;
  /**
   * The sound library sounds.list reads (CUTTINGFLOOR_SOUNDS): `mongo`, the one in this
   * server's record database; or the base url of a server that serves GET /sounds. Default: the
   * record database when records are in MongoDB, else the hosted library.
   */
  sounds?: string;
  /** Where the sound library's files are (CUTTINGFLOOR_SOUNDS_FILES): views play them from there. */
  soundFiles?: string;
  /**
   * The public bucket shared sounds go to (CUTTINGFLOOR_SOUNDS_BUCKET, default
   * cuttingfloor-sounds, with the CUTTINGFLOOR_S3_* address and keys), where the library is this
   * server's own. Tests give the files instead.
   */
  soundsBucket?: string;
  soundShareFiles?: PublicFiles;
}

/** The hosted server, whose sound library every other server reads by default. */
export const HOSTED_SOUNDS = 'https://api.cuttingfloor.ai';

/** How long a link to a file in the bucket works: minted per request behind our own links. */
const BUCKET_LINK_TTL_MS = 3_600_000;

/** Nothing the orphan sweep judges is newer than this: it may be mid-write. */
const ORPHAN_GRACE_MS = 24 * 3_600_000;

/** A signed output link's target: a blob, or a local file where the user's own file is in place. */
export interface OutputTarget {
  /** The name it downloads as. */
  name: string;
  blob?: BlobKey;
  file?: string;
}

/**
 * The server's part in a render pool: CUTTINGFLOOR_POOL_ROLE `api` or `node`, the release it runs
 * (CUTTINGFLOOR_RELEASE, the image it came from; else this build's version), and a node's slots
 * (CUTTINGFLOOR_POOL_SLOTS; default a quarter of its CPUs). A pool shares one record store.
 */
function poolFromEnv(env: NodeJS.ProcessEnv): Pick<RuntimeConfig, 'pool'> {
  const role = env.CUTTINGFLOOR_POOL_ROLE?.trim();
  if (!role) return {};
  if (role !== 'api' && role !== 'node')
    throw new Error('CUTTINGFLOOR_POOL_ROLE must be api or node');
  if (env.CUTTINGFLOOR_RECORDS !== 'mongo')
    throw new Error(
      'CUTTINGFLOOR_POOL_ROLE needs CUTTINGFLOOR_RECORDS=mongo: a pool shares its records',
    );
  const slots = Number(env.CUTTINGFLOOR_POOL_SLOTS ?? Math.floor(availableParallelism() / 4));
  return {
    pool: {
      role,
      release: env.CUTTINGFLOOR_RELEASE?.trim() || SERVER_VERSION,
      slots: Math.max(1, Number.isFinite(slots) ? Math.floor(slots) : 1),
    },
  };
}

/**
 * Where records are kept, from CUTTINGFLOOR_RECORDS: the filesystem unless it says `mongo`, which
 * needs the database's address as one connection string or as its parts.
 */
function recordsFromEnv(env: NodeJS.ProcessEnv): Pick<RuntimeConfig, 'records'> {
  // Trimmed: a value read from a secrets file ends in a newline, which would fail the sign-in.
  const value = (name: string) => env[name]?.trim() ?? '';
  const store = value('CUTTINGFLOOR_RECORDS').toLowerCase();
  if (!store || store === 'fs' || store === 'filesystem') return {};
  // Never what it holds: a connection string pasted here by mistake carries a password.
  if (store !== 'mongo') throw new Error('CUTTINGFLOOR_RECORDS must be fs or mongo');
  const host = value('CUTTINGFLOOR_MONGODB_HOST');
  const user = value('CUTTINGFLOOR_MONGODB_USER');
  const password = value('CUTTINGFLOOR_MONGODB_PASSWORD');
  let uri = value('CUTTINGFLOOR_MONGODB_URI');
  if (uri) {
    if (!/^mongodb(\+srv)?:\/\/./.test(uri)) {
      throw new Error('CUTTINGFLOOR_MONGODB_URI must start with mongodb:// or mongodb+srv://');
    }
  } else {
    if (!host) {
      throw new Error(
        'CUTTINGFLOOR_RECORDS=mongo needs CUTTINGFLOOR_MONGODB_URI, or CUTTINGFLOOR_MONGODB_HOST with CUTTINGFLOOR_MONGODB_USER and CUTTINGFLOOR_MONGODB_PASSWORD',
      );
    }
    if (password && !user) {
      throw new Error('CUTTINGFLOOR_MONGODB_PASSWORD is set without CUTTINGFLOOR_MONGODB_USER');
    }
    uri = mongoUri({ host, ...(user ? { user, password } : {}) });
  }
  return {
    records: { store: 'mongo', uri, db: value('CUTTINGFLOOR_MONGODB_DB') || 'cuttingfloor' },
  };
}

/** Where files are kept, from CUTTINGFLOOR_BLOBS: the filesystem unless it says `s3`. */
function blobsFromEnv(env: NodeJS.ProcessEnv): Pick<RuntimeConfig, 's3'> {
  const s3 = s3SettingsFromEnv(env);
  return s3 ? { s3 } : {};
}

/** The link-signing key from CUTTINGFLOOR_URL_SECRET. The value never appears in the error. */
export function urlSecretKey(value: string): Buffer {
  const text = value.trim();
  const key = /^[A-Za-z0-9+/_-]+={0,2}$/.test(text) ? Buffer.from(text, 'base64') : null;
  if (!key || key.length < 32) {
    throw new Error(
      `CUTTINGFLOOR_URL_SECRET must be at least 32 bytes, base64 or base64url (${key ? `it decodes to ${key.length}` : 'it is not base64'}). Make one with: openssl rand -base64 32. To keep links already handed out working, use the "key" value in secret.key under the data root.`,
    );
  }
  return key;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const mode = env.CUTTINGFLOOR_MODE === 'hosted' ? 'hosted' : 'local';
  const port = env.PORT ?? '8787';
  const list = (v: string | undefined) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const account = (env.CUTTINGFLOOR_ACCOUNT_URL ?? 'https://cuttingfloor.ai/account').replace(
    /\/$/,
    '',
  );
  // The look-only name from before judge.ask still sets the shared budget.
  return {
    dataDir: env.CUTTINGFLOOR_DATA ?? '/data',
    ...(env.CUTTINGFLOOR_DEMO_OWNER ? { demoOwner: env.CUTTINGFLOOR_DEMO_OWNER } : {}),
    mode,
    publicUrl: (env.CUTTINGFLOOR_PUBLIC_URL ?? `http://127.0.0.1:${port}`).replace(/\/$/, ''),
    mediaRoots:
      mode === 'local'
        ? list(env.CUTTINGFLOOR_MEDIA_ROOTS ?? '/media,/samples')
        : list(env.CUTTINGFLOOR_MEDIA_ROOTS),
    exportsDir: mode === 'local' ? (env.CUTTINGFLOOR_EXPORTS ?? '/exports') : null,
    maxJobs: Number(
      env.CUTTINGFLOOR_MAX_JOBS ?? Math.max(1, Math.floor(availableParallelism() / 4)),
    ),
    ...(env.CUTTINGFLOOR_HEAVY_JOBS ? { heavyJobs: Number(env.CUTTINGFLOOR_HEAVY_JOBS) } : {}),
    ...(env.CUTTINGFLOOR_STALL_SECONDS
      ? { stallSeconds: Number(env.CUTTINGFLOOR_STALL_SECONDS) }
      : {}),
    ...(env.CUTTINGFLOOR_SHORT_JOBS ? { shortJobs: Number(env.CUTTINGFLOOR_SHORT_JOBS) } : {}),
    ...(env.CUTTINGFLOOR_SHORT_JOB_SECONDS
      ? { shortJobSeconds: Number(env.CUTTINGFLOOR_SHORT_JOB_SECONDS) }
      : {}),
    ...(env.CUTTINGFLOOR_MAX_RENDERS ? { maxRenders: Number(env.CUTTINGFLOOR_MAX_RENDERS) } : {}),
    ...poolFromEnv(env),
    outputUrlTtlMs: env.CUTTINGFLOOR_OUTPUT_URL_TTL_HOURS
      ? Number(env.CUTTINGFLOOR_OUTPUT_URL_TTL_HOURS) * 3_600_000
      : KEEP,
    maxDownloadBytes: Number(env.CUTTINGFLOOR_MAX_DOWNLOAD_BYTES ?? 10 * 1024 ** 3),
    allowPrivateUrls: env.CUTTINGFLOOR_ALLOW_PRIVATE_URLS === '1',
    inlineMaxBytes: Number(env.CUTTINGFLOOR_INLINE_MAX_BYTES ?? 32 * 1024 ** 2),
    ...(env.CUTTINGFLOOR_MODELS ? { modelsDir: env.CUTTINGFLOOR_MODELS } : {}),
    motionUrl: env.CUTTINGFLOOR_MOTION_URL?.replace(/\/$/, '') || null,
    node: env.CUTTINGFLOOR_NODE ?? (mode === 'local' ? 'local' : hostname()),
    ...(env.CUTTINGFLOOR_TYPESAFE_URL
      ? { typesafeUrl: env.CUTTINGFLOOR_TYPESAFE_URL.replace(/\/$/, '') }
      : {}),
    ...(env.CUTTINGFLOOR_SYNC_URL ? { syncUrl: env.CUTTINGFLOOR_SYNC_URL.replace(/\/$/, '') } : {}),
    ...(env.CUTTINGFLOOR_GEMINI_URL
      ? { geminiUrl: env.CUTTINGFLOOR_GEMINI_URL.replace(/\/$/, '') }
      : {}),
    ...(mode === 'hosted' && env.CUTTINGFLOOR_KEY_SECRET ? { keysUrl: `${account}#keys` } : {}),
    // The site's upload page: files only (the account page also sells credits).
    ...(mode === 'hosted' ? { uploadPage: new URL('/upload', account).href } : {}),
    ...(mode === 'local' && env.CUTTINGFLOOR_MEDIA_HOST_PATH
      ? { mediaHostPath: env.CUTTINGFLOOR_MEDIA_HOST_PATH }
      : {}),
    ...(env.CUTTINGFLOOR_URL_SECRET ? { urlSecret: env.CUTTINGFLOOR_URL_SECRET } : {}),
    ...recordsFromEnv(env),
    ...blobsFromEnv(env),
    ...(env.CUTTINGFLOOR_S3_FILE_RECORDS === '1' ? { s3FileRecords: true } : {}),
    ...(env.CUTTINGFLOOR_STANDBY === '1' ? { standby: true } : {}),
    ...(env.CUTTINGFLOOR_DRAIN === '1' ? { drain: true } : {}),
    ...(env.CUTTINGFLOOR_SOUNDS?.trim() ? { sounds: env.CUTTINGFLOOR_SOUNDS.trim() } : {}),
    ...(env.CUTTINGFLOOR_SOUNDS_BUCKET?.trim()
      ? { soundsBucket: env.CUTTINGFLOOR_SOUNDS_BUCKET.trim() }
      : {}),
    ...(env.CUTTINGFLOOR_SOUNDS_FILES?.trim()
      ? { soundFiles: env.CUTTINGFLOOR_SOUNDS_FILES.trim() }
      : {}),
  };
}

/** Process-wide services shared by every per-request server instance. */
export class Runtime {
  readonly config: RuntimeConfig;
  readonly ws: Workspace;
  readonly timelines: TimelineStore;
  /** Scores: music made in layers, kept as timelines are. */
  readonly scores: ScoreStore;
  readonly media: MediaLibrary;
  readonly jobs: JobRunner;
  readonly uploads: Uploads;
  /** Files jobs and previews leave for download. */
  readonly outputs: Outputs;
  /** Whether the server takes new work now (the storage cutover drains it first). */
  readonly drain: Drain;
  /** Downloaded models, kept across restarts (they are checksummed, not user data). */
  readonly modelsDir: string;
  /** Hosted: the download gate (the mark and clean-copy releases); none locally. */
  gate: DownloadGate | undefined;
  /** Hosted: agents run for this server (skill reviews); none locally, so skills.propose can't review. */
  agentRuns: AgentRuns | undefined;
  /**
   * In a render pool: makes a claimed job's tool call again here, which starts its work (the
   * hosted app sets it, as it builds the tools a call is made with).
   */
  replay: ((job: Job) => Promise<JobResult | undefined>) | undefined;
  /** What sounds.list reads: the library in the record database, or the hosted one. */
  sounds: SoundLibrary;
  /** Sharing sounds into the community pack, where the library is this server's own. */
  sharing: SoundSharing | undefined;
  #secret: Buffer | undefined;
  #sweeper: NodeJS.Timeout | undefined;
  #reaper: NodeJS.Timeout | undefined;
  #calls: Promise<void> = Promise.resolve();
  #onMetered = new Set<(owner: string, entry: MeterEntry, job?: Job) => void>();
  #onToolCall = new Set<(owner: string, entry: CallEntry) => void>();

  constructor(config: RuntimeConfig) {
    if (config.pool?.role === 'node' && config.urlSecret) {
      throw new Error(
        'A render node holds no link-signing key: unset CUTTINGFLOOR_URL_SECRET (its links are signed by the API nodes)',
      );
    }
    if (config.s3 && !config.records && !config.s3FileRecords) {
      throw new Error(
        'CUTTINGFLOOR_BLOBS=s3 needs CUTTINGFLOOR_RECORDS=mongo: a bucket is shared by servers, which share records only in MongoDB (CUTTINGFLOOR_S3_FILE_RECORDS=1 allows files for development and tests)',
      );
    }
    this.config = config;
    // On the filesystem a blob's direct link is the server's own signed link to it, for the
    // outputs it serves; nothing else is downloaded.
    this.ws = new Workspace(config.dataDir, {
      ...(config.records
        ? {
            records: new MongoRecords({
              uri: config.records.uri,
              db: config.records.db,
              ...(config.node ? { node: config.node } : {}),
              // A render node's user may use only its own collections: API nodes make them.
              ...(config.pool?.role === 'node' ? { indexes: false } : {}),
            }),
          }
        : {}),
      ...(config.s3 ? { s3: config.s3 } : {}),
      presign: async (key) => {
        const m = /^owners\/([A-Za-z0-9_-]{1,64})\/outputs\/((?:j|f)_[0-9a-z]{26})\/([^/]+)$/.exec(
          key,
        );
        return m ? (await this.signOutput(m[1] ?? '', m[2] ?? '', m[3] ?? '')).url : undefined;
      },
    });
    this.modelsDir = config.modelsDir ?? join(config.dataDir, 'models');
    this.gate = undefined;
    this.agentRuns = undefined;
    this.replay = undefined;
    const sounds = config.sounds ?? (config.records ? 'mongo' : HOSTED_SOUNDS);
    if (sounds === 'mongo') {
      const records = this.ws.records;
      if (!(records instanceof MongoRecords)) {
        throw new Error('CUTTINGFLOOR_SOUNDS=mongo needs CUTTINGFLOOR_RECORDS=mongo');
      }
      this.sounds = new MongoSoundLibrary({
        db: () => records.database(),
        embed: clapTexts,
        model: CLAP_MODEL,
      });
      const s3 = config.s3;
      const files =
        config.soundShareFiles ??
        (s3
          ? new PublicBucket({
              endpoint: s3.endpoint,
              region: s3.region,
              bucket: config.soundsBucket ?? 'cuttingfloor-sounds',
              accessKeyId: s3.accessKeyId,
              secretAccessKey: s3.secretAccessKey,
              pathStyle: s3.pathStyle,
              files: config.soundFiles ?? SOUND_FILES,
            })
          : undefined);
      // A render node shares nothing: sounds.share runs on API nodes, which already counted a use.
      this.sharing =
        files && config.pool?.role !== 'node'
          ? new SoundSharing({
              db: () => records.database(),
              files,
              embed: (files, signal) => clapSounds(files, { signal }),
              model: CLAP_MODEL,
            })
          : undefined;
    } else {
      if (!/^https?:\/\/./.test(sounds)) {
        throw new Error('CUTTINGFLOOR_SOUNDS must be mongo or an http(s) url');
      }
      this.sounds = new RemoteSoundLibrary(sounds);
      this.sharing = undefined;
    }
    this.timelines = new TimelineStore(this.ws);
    this.scores = new ScoreStore(this.ws);
    this.outputs = new Outputs(this.ws);
    this.media = new MediaLibrary(this.ws, {
      roots: config.mediaRoots,
      maxDownloadBytes: config.maxDownloadBytes,
      downloadTimeoutMs: 30 * 60_000,
      allowPrivateUrls: config.allowPrivateUrls,
      ...(config.mediaHostPath ? { hostFolders: { '/media/videos': config.mediaHostPath } } : {}),
      ...(config.uploadPage ? { uploadPage: config.uploadPage } : {}),
      ...(config.demoOwner
        ? {
            sharedFrom: demoCopy(
              config.demoOwner,
              config.demoUrls ?? DEMO_CLIP_URLS,
              () => this.media,
            ),
            sharedFromUrl: demoCopyAt(
              config.demoOwner,
              config.demoUrls ?? DEMO_CLIP_URLS,
              () => this.media,
            ),
          }
        : {}),
    });
    if (config.maxRenders) setRenderLimit(config.maxRenders);
    this.jobs = new JobRunner(new FileJobStore(this.ws), config.maxJobs, {
      ...(config.node ? { node: config.node } : {}),
      ...(config.heavyJobs ? { heavy: config.heavyJobs } : {}),
      ...(config.stallSeconds ? { stallMs: config.stallSeconds * 1000 } : {}),
      ...(config.shortJobs !== undefined ? { shortSlots: config.shortJobs } : {}),
      ...(config.shortJobSeconds !== undefined ? { shortSeconds: config.shortJobSeconds } : {}),
      ...(config.pool
        ? {
            pool: {
              ...config.pool,
              // The host's use apart from this server, for candidates that keep room for it.
              host: hostSampler(),
              replay: (job: Job) => {
                if (!this.replay) throw new Error('this server cannot make a call again yet');
                return this.replay(job);
              },
              // Draining, its calls are refused: queued work waits for another server.
              paused: () => this.drain.active,
              // Media the first call made for a job that, made again, did not start: failed, so
              // nothing waits on them as importing.
              unstarted: async (job: Job) => {
                for (const made of job.call?.made ?? []) {
                  const record = await this.media.find(job.owner, made.id);
                  if (record?.status === 'importing')
                    await this.media.fail(
                      job.owner,
                      record,
                      new CfError('engine_error', `Job ${job.id}, which was to make it, ended`),
                    );
                }
              },
            },
          }
        : {}),
      onEnd: (job) => {
        this.logCall(job.owner, jobEnd(job));
        void meterJob(this.ws, job).then(
          (entry) => {
            if (entry) for (const listener of this.#onMetered) listener(job.owner, entry, job);
          },
          (error: Error) => process.stderr.write(`meter: ${job.id}: ${error.message}\n`),
        );
      },
      // A job whose render waits for a slot says so, and where it stands.
      // Every local copy a job is handed stays on this node's disk until the job ends.
      around: (ctx, work) =>
        this.ws.scratch.hold(() =>
          watchRenderQueue(
            {
              // Waiting for a render slot is not a stall.
              queued: (ahead) => {
                ctx.waiting(true);
                ctx.status(
                  `waiting for a render slot: ${ahead === 0 ? 'next in line' : `${ahead} ahead`} (${renderLoad().limit} renders run at once on this server)`,
                );
              },
              started: () => {
                ctx.waiting(false);
                ctx.status('rendering');
              },
            },
            work,
          ),
        ),
    });
    // Uploads take files as big as URL imports may download.
    this.drain = new Drain({
      dataDir: this.ws.root,
      forced: Boolean(config.drain),
      node: config.node ?? 'local',
      // A job waiting on a person (score.record's take) runs on no server until they act.
      running: async () =>
        // A render node counts its claims: its records user can't list every owner's jobs.
        config.pool?.role === 'node'
          ? this.jobs.poolRunning
          : (await this.jobs.store.working()).filter(
              (j) =>
                j.meta?.waits_until === undefined &&
                // One queued for the render pool and not claimed yet runs on no server.
                !(j.call && j.node === undefined) &&
                (j.node ?? this.config.node) === this.config.node,
            ).length,
    });
    this.uploads = new Uploads(this.ws, {
      secret: () => this.secret(),
      publicUrl: () => this.config.publicUrl,
      maxBytes: config.maxDownloadBytes,
      ...(config.uploadPage ? { uploadPage: config.uploadPage } : {}),
    });
  }

  /**
   * Loads the signing secret, recovers interrupted jobs and starts the hourly TTL sweep. Cached
   * frames go: a timeline id names the edit, not the renderer, so frames an older build drew
   * would otherwise outlive a fix to how they are drawn.
   */
  async start(options: { sweep?: boolean } = {}): Promise<void> {
    await this.ws.records.ready();
    await this.ws.blobs.ready();
    if (this.config.pool?.role !== 'node') await this.secret();
    // A render node shares the frame cache with the API nodes: it leaves theirs alone.
    if (this.config.pool?.role !== 'node')
      await this.ws.blobs.deletePrefix(this.ws.blobs.keys.cache('frames'));
    this.drain.start();
    if (this.config.standby) return;
    await this.jobs.recover();
    if (options.sweep !== false) {
      await this.#sweepTurn();
      this.#sweeper = setInterval(() => void this.#sweepTurn().catch(() => undefined), 3_600_000);
      this.#sweeper.unref();
      // Jobs whose server died, wherever they ran, end interrupted within a few minutes.
      this.#reaper = setInterval(
        () =>
          void this.ws.records
            .leader('job-reaper')
            .then((mine) => (mine ? this.jobs.recover({ startup: false }) : 0))
            .catch(() => undefined),
        60_000,
      );
      this.#reaper.unref();
    }
  }

  /**
   * The hourly sweep, by the one server whose turn it is among those sharing the record store;
   * the others only clear their own cached frames.
   */
  async #sweepTurn(): Promise<void> {
    if (await this.ws.records.leader('sweep')) return this.sweep();
    await this.#sweepCache();
  }

  /** What only this server holds: frames it cached. */
  async #sweepCache(): Promise<void> {
    const { blobs } = this.ws;
    await blobs.expire(blobs.keys.cache('frames'), 24 * 3_600_000);
  }

  /**
   * Tells `listener` about each job this server meters, once its time is recorded, and each
   * call's judgments (no job: judge.ask; or a judging job's, under their own id).
   */
  onMetered(listener: (owner: string, entry: MeterEntry, job?: Job) => void): () => void {
    this.#onMetered.add(listener);
    return () => this.#onMetered.delete(listener);
  }

  /** Records judgments an owner asked of Jev, billed with their jobs. */
  async meterJudgments(owner: string, id: string, tool: string, judgments: number): Promise<void> {
    if (!(judgments > 0)) return;
    const entry = await meterJudgments(this.ws, owner, id, tool, judgments);
    for (const listener of this.#onMetered) listener(owner, entry);
  }

  /** Tells `listener` about each tool call this server answers (not job ends), as it is logged. */
  onToolCall(listener: (owner: string, entry: CallEntry) => void): () => void {
    this.#onToolCall.add(listener);
    return () => this.#onToolCall.delete(listener);
  }

  /** Adds a line to the owner's call log (calls.ts); a failed write never fails the call. */
  logCall(owner: string, entry: CallEntry): void {
    if (entry.ms !== undefined) for (const listener of this.#onToolCall) listener(owner, entry);
    // One write at a time, so lines land in the order the calls ended.
    this.#calls = this.#calls
      .then(() => recordCall(this.ws, this.config.node ?? 'local', owner, entry))
      .catch((error: Error) => void process.stderr.write(`calls: ${error.message}\n`));
  }

  /** Once every call-log line asked for so far is written (or failed): before an owner's records go. */
  callsLogged(): Promise<void> {
    return this.#calls;
  }

  stop(): void {
    this.jobs.stopPool();
    this.drain.stop();
    if (this.#sweeper) clearInterval(this.#sweeper);
    if (this.#reaper) clearInterval(this.#reaper);
  }

  /**
   * Stops, and lets go of the record store's leases and connections. With `withinMs` it answers
   * by then whatever the store does (a database out of reach makes letting go wait), so a
   * shutdown is never held up by it; the leases then run out by themselves.
   */
  async close(withinMs?: number): Promise<void> {
    this.stop();
    const closed = Promise.all([
      this.ws.records.close().catch(() => undefined),
      this.ws.blobs.close().catch(() => undefined),
    ]).then(() => undefined);
    if (withinMs === undefined) return closed;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      closed,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, withinMs);
      }),
    ]);
    clearTimeout(timer);
  }

  async sweep(): Promise<void> {
    await this.timelines.sweep();
    await this.scores.sweep();
    await this.media.sweep(MEDIA_TTL_MS);
    await this.jobs.store.sweep();
    // Frames kept for download (render.frames urls) last as long as their links.
    const { records, blobs } = this.ws;
    for (const owner of await records.owners()) {
      await this.outputs.forget(
        owner,
        await blobs.expire(
          blobs.keys.outputs(owner),
          this.config.outputUrlTtlMs,
          (name) => !name.startsWith('f_'),
        ),
      );
      // And any record whose output went some other way (the job sweep above, an older server).
      await this.outputs.prune(owner);
    }
    await this.uploads.sweep({
      media: async (owner) => new Set((await this.media.holders(owner)).held.keys()),
    });
    for (const owner of await records.owners()) {
      await records.collection(LEGACY_USAGE, { owner }).expire(2 * 24 * 3_600_000);
      await records.expireParents(METER, { owner }, METER_TTL_MS);
      await records.log(CALLS, { owner }).expire(CALLS_TTL_MS);
      await records.collection(DOWNLOADS, { owner }).expire(FUNNEL_TTL_MS);
      // A release outlives its file (made again, it is a new export), kept like the downloads.
      await records.collection(RELEASES, { owner }).expire(FUNNEL_TTL_MS);
      await records.collection(KAZI_REVIEW_COPIES, { owner }).expire(FUNNEL_TTL_MS);
      // A video's skill reviews outlive it, as its release does, so its rounds can't start over.
      await records.collection(SKILL_ROUNDS, { owner }).expire(FUNNEL_TTL_MS);
    }
    await records.collection(LIVE_LINKS).expire(LIVE_LIMITS.linkMs);
    await this.#sweepCache();
    // Hosted sign-in steps (apps/hosted funnel.ts), one folder per day.
    await records.expireParents(FUNNEL_DAYS, {}, FUNNEL_TTL_MS);
    await this.sweepOrphans();
  }

  /**
   * Where files are in an object store, what holds a file is counted apart from the file, and a
   * crash between the two leaves one without the other. Puts that right for every owner: see
   * `BlobStore.orphans`. Nothing to do on the filesystem.
   */
  async sweepOrphans(graceMs = ORPHAN_GRACE_MS): Promise<void> {
    const { records, blobs } = this.ws;
    if (!blobs.orphans) return;
    for (const owner of await records.owners()) {
      try {
        // Uploads before media: an import saves its media, then lets go of its upload, so one
        // between the two reads is seen at least once.
        const holders = async () => {
          const uploads = await this.uploads.held(owner);
          const found = await this.media.holders(owner);
          for (const { key, taken } of uploads) {
            // Claimed by a media that names it: counted once, as that media's.
            if (taken && found.held.has(key)) continue;
            found.held.set(key, (found.held.get(key) ?? 0) + 1);
          }
          return found;
        };
        const report = await blobs.orphans(owner, holders, graceMs);
        if (report.records || report.objects || report.refs || report.marked) {
          process.stderr.write(
            `blobs: orphan sweep for ${owner}: ${report.objects} files and ${report.records} records removed, ${report.refs} holder counts set, ${report.marked ?? 0} files marked to check again\n`,
          );
        }
      } catch (error) {
        // One owner's trouble never stops the sweep.
        process.stderr.write(`blobs: orphan sweep for ${owner}: ${(error as Error).message}\n`);
      }
    }
  }

  async secret(): Promise<Buffer> {
    if (this.#secret) return this.#secret;
    // Not even secret.key: a key made on the node's own disk signs links nothing else opens.
    if (this.config.pool?.role === 'node')
      throw new Error('A render node holds no link-signing key: links are signed on API nodes');
    if (this.config.urlSecret) {
      this.#secret = urlSecretKey(this.config.urlSecret);
      return this.#secret;
    }
    const file = this.ws.path('secret.key');
    await this.ws.writeJson(file, { key: randomBytes(32).toString('base64') }, { exclusive: true });
    const { key } = JSON.parse(await readFile(file, 'utf8')) as { key: string };
    this.#secret = Buffer.from(key, 'base64');
    return this.#secret;
  }

  /** Turns on the download gate with the hosting app's plans and credits. */
  useGate(hooks: GateHooks, options: { from?: string } = {}): DownloadGate {
    this.gate = new DownloadGate(this, hooks, options);
    return this.gate;
  }

  /**
   * A signed, time-limited download URL for a file under `outputs/{id}/`: a job's output (`j_…`),
   * or frames kept for download (`f_…`). A media id (`m_…`) signs the media's own file.
   * `pageUrl` is the same signature on /watch/…, a page that plays the file in a browser.
   */
  async signOutput(
    owner: string,
    jobId: string,
    file: string,
    ttlMs = this.config.outputUrlTtlMs,
  ): Promise<{ url: string; pageUrl: string; expiresAt: string }> {
    const exp = Date.now() + ttlMs;
    const path = `/outputs/${ownerKey(owner)}/${jobId}/${encodeURIComponent(file)}`;
    const sig =
      this.config.pool?.role === 'node'
        ? UNSIGNED
        : createHmac('sha256', await this.secret())
            .update(`${path}\n${exp}`)
            .digest('base64url');
    const query = `?exp=${exp}&sig=${sig}`;
    return {
      url: `${this.config.publicUrl}${path}${query}`,
      pageUrl: `${this.config.publicUrl}/watch${path.slice('/outputs'.length)}${query}`,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  /**
   * The same value with every signed output link in it signed again, from now: a finished job
   * keeps the links it was made with, and those stop working outputUrlTtlMs after the job ends
   * while its file lives on (7 days). Reading the job hands out working links instead. Only
   * links this server signed (the old signature must check out, expired or not) and a render
   * node's unsigned links to the job owner's own files are renewed (signLinks), and each old
   * expiry time in the value moves to the new one.
   */
  async freshLinks<T>(value: T, kazi?: KaziPay, deliver = true): Promise<T> {
    // Each job's links for its own owner: a render node's unsigned ones are signed only for them.
    const fresh = (
      Array.isArray(value)
        ? await Promise.all(value.map((job) => this.signLinks(job, (job as Partial<Job>)?.owner)))
        : await this.signLinks(value, (value as Partial<Job> | undefined)?.owner)
    ) as T;
    const marked = await this.#markState(fresh, kazi, deliver);
    // The file's name, said in the words, before a watermarked file's link is taken out.
    const names = new Map<string, string>();
    if (this.gate && marked !== undefined && marked !== null)
      for (const job of (Array.isArray(marked) ? marked : [marked]) as Array<Partial<Job>>) {
        if (!job?.owner || !job.id || !job.result) continue;
        const result = job.result as HandedOut & { isError?: boolean };
        if (result.isError) continue;
        const url = result.structuredContent?.url;
        if (typeof url === 'string') names.set(job.id, url);
        job.result = (await this.handOut(job.owner, result)) as never;
      }
    return exportsInWords(marked, names);
  }

  /**
   * A finished job (or a list of them) with its file's mark state as it is now: a release after
   * the job ended clears `watermarked` from what reading it gives. To a Kazi caller (`kazi`), a
   * file Kazi made is released as it is handed over (`deliver`; a list only shows), and never
   * with a final link or this account's credits.
   */
  async #markState<T>(value: T, kazi: KaziPay | undefined, deliver: boolean): Promise<T> {
    const gate = this.gate;
    if (!gate || value === undefined || value === null) return value;
    // One balance read per owner for the whole answer, however many jobs it lists.
    const balances = new Map<string, Promise<number | null | undefined>>();
    for (const job of (Array.isArray(value) ? value : [value]) as Array<Partial<Job>>) {
      const out = job?.result?.structuredContent as Record<string, unknown> | undefined;
      if (!job?.id || !job.owner || !out || typeof out.url !== 'string') continue;
      const owner = job.owner;
      const readCredits = () => {
        if (!balances.has(owner)) balances.set(owner, gate.credits(owner));
        return balances.get(owner) as Promise<number | null | undefined>;
      };
      const state = await (kazi
        ? deliver
          ? gate.deliver(owner, job.id, kazi)
          : gate.described(owner, job.id, async () => undefined)
        : gate.described(owner, job.id, readCredits, out.url)
      ).catch(() => undefined);
      if (!state) continue;
      // The stored text block is this same JSON; it changes with it, so a client reading only
      // the text (a Tasks result) sees the same facts.
      const before = JSON.stringify(out);
      out.watermarked = state.watermarked;
      for (const key of [
        'release_credits',
        'final_url',
        'credits_left',
        'watermark_note',
      ] as const) {
        if (state[key] !== undefined) out[key] = state[key];
        else delete out[key];
      }
      leadWith(out, LEAD);
      const content = (job.result as { content?: Array<{ type: string; text?: string }> }).content;
      for (const c of content ?? [])
        if (c.type === 'text' && c.text === before) c.text = JSON.stringify(out);
    }
    return value;
  }

  /**
   * A result as it may leave while files in it have the watermark: no link to such a file. A
   * signed download of it (/outputs/…) becomes null, its /watch/ page the page it is watched and
   * shared on (the gate's watchPage), and a resource_link to it goes. A view still plays it: its
   * short-lived link is in `_meta` (PLAY_URL, and PLAY_URLS by file id), which the model never
   * reads. The file's own words in the text are the caller's (exportsInWords); any other text
   * has the same links swapped. Clean files and a server without the gate: unchanged.
   */
  async handOut<T extends HandedOut>(owner: string, result: T): Promise<T> {
    const gate = this.gate;
    if (!gate || !result) return result;
    const text = JSON.stringify([result.structuredContent ?? null, result.content ?? []]);
    const links = [...text.matchAll(SIGNED_LINK)];
    if (!links.length) return result;
    const key = ownerKey(owner);
    const marked = new Map<string, { release: string; name: string } | null>();
    for (const m of links) {
      const [owned, id, name] = (m[2] ?? '').split('/') as [string, string, string];
      if (owned !== key || marked.has(id)) continue;
      // Only pictures carry the mark; a transcript beside a made video is its own file.
      const picture = /^(?:video|image)\//.test(outputMime(decodeURIComponent(name)));
      // When it can't be told just now, it is taken as watermarked: no link to it leaves.
      const release = picture ? await gate.markedRelease(owner, id).catch(() => id) : undefined;
      marked.set(id, release ? { release, name: decodeURIComponent(name) } : null);
    }
    const gone = [...marked].filter(([, v]) => v) as Array<
      [string, { release: string; name: string }]
    >;
    if (!gone.length) return result;
    const swap = (link: string, kind: string, id: string): string | null => {
      const m = marked.get(id);
      if (!m) return link;
      // A frame set has no page: it is never released or registered.
      return kind === 'watch' && !id.startsWith('f_') ? (gate.watchPage(m.release) ?? null) : null;
    };
    const idOf = (rest: string) => rest.split('/')[1] ?? '';
    const walk = (v: unknown): unknown => {
      if (typeof v === 'string') {
        const whole = new RegExp(`^${SIGNED_LINK.source}$`).exec(v);
        if (whole) return swap(v, whole[1] ?? '', idOf(whole[2] ?? ''));
        return v;
      }
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object')
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
      return v;
    };
    const structured = result.structuredContent;
    const before = structured ? JSON.stringify(structured) : undefined;
    const after = structured ? (walk(structured) as Record<string, unknown>) : undefined;
    const outputOf = /^video:\/\/jobs\/(j_[0-9a-z]{26})\/output$/;
    const content = (result.content ?? [])
      .filter((c) => {
        if (c.type !== 'resource_link') return true;
        const uri = c.uri ?? '';
        const m = new RegExp(`^${SIGNED_LINK.source}$`).exec(uri);
        if (m) return !marked.get(idOf(m[2] ?? ''));
        const job = outputOf.exec(uri)?.[1];
        return !(job && marked.get(job));
      })
      .map((c) => {
        if (c.type !== 'text' || !c.text) return c;
        if (before !== undefined && c.text === before) return { ...c, text: JSON.stringify(after) };
        return {
          ...c,
          text: c.text.replace(SIGNED_LINK, (link, kind: string, rest: string) => {
            const id = idOf(rest);
            const out = swap(link, kind, id);
            if (out !== null) return out;
            const page = id.startsWith('f_')
              ? undefined
              : gate.watchPage(marked.get(id)?.release ?? '');
            return page ?? '(no link)';
          }),
        };
      });
    const play: Record<string, string> = {};
    const share: Record<string, string> = {};
    const kazi: Record<string, string> = {};
    for (const [id, m] of gone) {
      if (id.startsWith('f_')) continue;
      play[id] = (await this.signOutput(owner, id, m.name, PLAY_URL_TTL_MS)).url;
      if (gate.watchPage(m.release)) {
        share[m.release] = await this.signShare(owner, m.release);
        const way = gate.kaziPage(m.release);
        if (way) kazi[m.release] = way;
        gate.watched(owner, m.release, id, m.name);
      }
    }
    const plays = Object.values(play);
    return {
      ...result,
      ...(after ? { structuredContent: after } : {}),
      content,
      ...(plays.length
        ? {
            _meta: {
              ...result._meta,
              ...(plays.length === 1 ? { [PLAY_URL]: plays[0] } : {}),
              [PLAY_URLS]: play,
              ...(Object.keys(share).length ? { [SHARE_URLS]: share } : {}),
              ...(Object.keys(kazi).length ? { [KAZI_URLS]: kazi } : {}),
            },
          }
        : {}),
    };
  }

  /**
   * The value with every output link in it signed again, from now: those this server's key
   * signed, and a render node's unsigned ones to files of `owner` (whoever reads them) only.
   */
  async signLinks<T>(value: T, owner: string | undefined): Promise<T> {
    // A render node signs nothing: what it hands out goes through an API node first.
    if (value === undefined || value === null || this.config.pool?.role === 'node') return value;
    const text = JSON.stringify(value);
    const found = [...text.matchAll(SIGNED_LINK)];
    if (!found.length) return value;
    const secret = await this.secret();
    const exp = Date.now() + this.config.outputUrlTtlMs;
    const renewed = new Map<string, string>();
    const expiries = new Set<string>();
    for (const m of found) {
      const [link, , rest, oldExp, sig] = m as unknown as [string, string, string, string, string];
      if (renewed.has(link)) continue;
      const path = `/outputs/${rest}`;
      if (sig === UNSIGNED) {
        if (owner === undefined || rest.split('/')[0] !== ownerKey(owner)) continue;
      } else {
        const expected = createHmac('sha256', secret).update(`${path}\n${oldExp}`).digest();
        const given = Buffer.from(sig, 'base64url');
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) continue;
      }
      const fresh = createHmac('sha256', secret).update(`${path}\n${exp}`).digest('base64url');
      const page = m[1] === 'watch' ? '/watch' : '/outputs';
      renewed.set(link, `${this.config.publicUrl}${page}/${rest}?exp=${exp}&sig=${fresh}`);
      const at = new Date(Number(oldExp));
      if (!Number.isNaN(at.getTime())) expiries.add(at.toISOString());
    }
    if (!renewed.size) return value;
    const until = new Date(exp).toISOString();
    let out = text.replace(SIGNED_LINK, (link) => renewed.get(link) ?? link);
    for (const old of expiries) out = out.replaceAll(old, until);
    return JSON.parse(out) as T;
  }

  /** A signed download URL for a media item's file; undefined while it has none. */
  async signMedia(
    owner: string,
    record: {
      media_id: string;
      name: string;
      file: string | null;
      probe?: { extension?: string } | null;
    },
  ): Promise<{ url: string; pageUrl: string; expiresAt: string } | undefined> {
    if (!record.file) return undefined;
    // Downloaded under the extension its format takes, whatever the name says (a PNG named .svg).
    const ext = record.probe?.extension ?? extname(record.file);
    const base = record.name.replace(/[^\w.-]+/g, '_').replace(/^[._]+/, '') || record.media_id;
    const own = /^\.[A-Za-z0-9]{1,5}$/.test(extname(base)) ? extname(base) : '';
    const name =
      own.toLowerCase() === ext.toLowerCase()
        ? base
        : `${base.slice(0, base.length - own.length) || base}${ext}`;
    return this.signOutput(owner, record.media_id, name);
  }

  /**
   * Checks a signed output URL. Returns the file on disk and the name to download it as, or
   * undefined when invalid or expired.
   */
  async verifyOutput(
    pathname: string,
    exp: string | null,
    sig: string | null,
  ): Promise<string | undefined> {
    const target = await this.outputTarget(pathname, exp, sig);
    if (!target) return undefined;
    return target.file ?? (target.blob ? this.ws.scratch.materialize(target.blob) : undefined);
  }

  /**
   * Checks a signed output URL and names what it is a link to, without fetching it: the blob,
   * or the local file of a path import. Undefined when invalid or expired.
   */
  /**
   * The link a view posts a share of a watermarked file to (/share/<owner key>/<release id>),
   * signed for SHARE_URL_TTL_MS: the owner's own view gets it in a result's _meta, never the model.
   */
  async signShare(owner: string, release: string): Promise<string> {
    const exp = Date.now() + SHARE_URL_TTL_MS;
    const path = `/share/${ownerKey(owner)}/${release}`;
    const sig = createHmac('sha256', await this.secret())
      .update(`${path}\n${exp}`)
      .digest('base64url');
    return `${this.config.publicUrl}${path}?exp=${exp}&sig=${sig}`;
  }

  /** The owner and release id a signed /share/ link names, or undefined when it doesn't check out. */
  async shareTarget(
    pathname: string,
    exp: string | null,
    sig: string | null,
  ): Promise<{ owner: string; release: string } | undefined> {
    const m = /^\/share\/([A-Za-z0-9_-]{1,64})\/((?:j|m)_[0-9a-z]{26})$/.exec(pathname);
    if (!m || !exp || !sig || !(Number(exp) > Date.now())) return undefined;
    const expected = createHmac('sha256', await this.secret())
      .update(`${pathname}\n${exp}`)
      .digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
    return { owner: m[1] ?? '', release: m[2] ?? '' };
  }

  /**
   * A link to a file's watermarked copy only (/marked/…), for the page host to copy it from: it
   * never serves the clean file, and answers 410 once the file is released. Its own signature, so
   * it can't be turned into the /outputs/ link that serves the clean file after a release.
   */
  async signMarked(owner: string, id: string, file: string): Promise<string> {
    const exp = Date.now() + this.config.outputUrlTtlMs;
    const path = `/marked/${ownerKey(owner)}/${id}/${encodeURIComponent(file)}`;
    const sig = createHmac('sha256', await this.secret())
      .update(`${path}\n${exp}`)
      .digest('base64url');
    return `${this.config.publicUrl}${path}?exp=${exp}&sig=${sig}`;
  }

  async outputTarget(
    pathname: string,
    exp: string | null,
    sig: string | null,
  ): Promise<OutputTarget | undefined> {
    // A /marked/ link is checked under its own path, then names the same file.
    const m =
      /^\/(?:outputs|marked)\/([A-Za-z0-9_-]{1,64})\/((?:j|f|m)_[0-9a-z]{26})\/([^/]+)$/.exec(
        pathname,
      );
    if (!m || !exp || !sig || !(Number(exp) > Date.now())) return undefined;
    const expected = createHmac('sha256', await this.secret())
      .update(`${pathname}\n${exp}`)
      .digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
    const name = decodeURIComponent(m[3] ?? '');
    if (name.includes('/') || name.startsWith('.')) return undefined;
    const key = m[1] ?? '';
    const id = m[2] ?? '';
    if (id.startsWith('m_')) {
      // An owner key is its own key, so the media library finds the owner's media by it.
      const record = await this.media.find(key, id);
      if (!record?.file) return undefined;
      return isAbsolute(record.file) ? { name, file: record.file } : { name, blob: record.file };
    }
    return { name, blob: this.outputs.key(key, id, name) };
  }

  /**
   * Shares one of the owner's files in the community pack: a sent file by its upload_id (also
   * once an import has made it a media), or a media of theirs.
   */
  async shareSound(
    owner: string,
    from: { upload_id: string } | { media_id: string },
    meta: SoundShareInput,
    signal: AbortSignal,
  ): Promise<LibrarySound> {
    if (!this.sharing) {
      throw new CfError('service_unavailable', 'Sounds are shared on cuttingfloor.ai only');
    }
    return this.sharing.share(owner, await this.#shareable(owner, from), meta, signal);
  }

  /**
   * Shares several of the owner's files as `shareSound` does, answering them in order: the
   * sound, or why that one was not shared.
   */
  async shareSounds(
    owner: string,
    items: Array<{
      from: { upload_id: string } | { media_id: string };
      meta: SoundShareInput;
    }>,
    signal: AbortSignal,
    progress?: (done: number) => void,
  ): Promise<Array<LibrarySound | CfError>> {
    if (!this.sharing) {
      throw new CfError('service_unavailable', 'Sounds are shared on cuttingfloor.ai only');
    }
    const out: Array<LibrarySound | CfError | undefined> = items.map(() => undefined);
    const found: Array<{ i: number; file: string; meta: SoundShareInput }> = [];
    for (const [i, { from, meta }] of items.entries()) {
      try {
        found.push({ i, file: await this.#shareable(owner, from), meta });
      } catch (error) {
        if (!(error instanceof CfError)) throw error;
        out[i] = error;
      }
    }
    const missing = items.length - found.length;
    const shared = await this.sharing.shareMany(owner, found, signal, (done) =>
      progress?.(missing + done),
    );
    for (const [n, { i }] of found.entries()) out[i] = shared[n];
    return out.map((o) => o ?? new CfError('engine_error', 'The sound was not shared'));
  }

  async #shareable(
    owner: string,
    from: { upload_id: string } | { media_id: string },
  ): Promise<string> {
    if ('media_id' in from) {
      const record = await this.media.get(owner, from.media_id);
      if (!record.file) throw new CfError('not_found', `Media ${from.media_id} has no file`);
      return this.media.local(record.file);
    }
    try {
      const sent = await this.uploads.take(owner, from.upload_id);
      return sent.file ?? (await this.scratchFile(sent.blob));
    } catch (error) {
      if (!(error instanceof CfError) || error.code !== 'not_found') throw error;
    }
    // Imported since it was sent: the media it became.
    const media = (await this.media.list(owner)).find(
      (m) => 'upload' in m.source && m.source.upload === from.upload_id,
    );
    if (!media?.file) {
      throw new CfError('not_found', `Upload ${from.upload_id} not found`, {
        hint: 'Send the file again',
      });
    }
    return this.media.local(media.file);
  }

  /** A blob as a local file on this server, for an engine (or a hash) to read. */
  scratchFile(blob: BlobKey): Promise<string> {
    return this.ws.scratch.materialize(blob);
  }

  /**
   * A link straight to a blob in the bucket, for a download (`attachment`, under its name) or
   * to play in a page (`inline`). Undefined where files are served by this server itself.
   */
  async bucketLink(
    blob: BlobKey,
    name: string,
    type: string,
    how: 'attachment' | 'inline' = 'attachment',
  ): Promise<string | undefined> {
    if (!this.ws.blobs.remote) return undefined;
    return this.ws.blobs.presignGet(blob, {
      ttlMs: BUCKET_LINK_TTL_MS,
      disposition: how === 'inline' ? 'inline' : attachment(name),
      type,
    });
  }

  /** The origin files in the bucket are fetched from, which pages that play them must allow. */
  get bucketOrigin(): string | undefined {
    return (this.ws.blobs as { origin?: string }).origin;
  }
}

/**
 * A finished export.video job (or a list of jobs) with its result's text in Markdown (exportText),
 * as the facts stand now: the structured result is left as it is.
 */
function exportsInWords<T>(value: T, links = new Map<string, string>()): T {
  if (value === undefined || value === null) return value;
  for (const job of (Array.isArray(value) ? value : [value]) as Array<Partial<Job>>) {
    if (job?.tool !== 'export.video' || job.status !== 'completed' || !job.id) continue;
    const result = job.result as
      | {
          isError?: boolean;
          structuredContent?: Record<string, unknown>;
          content?: Array<{ type: string; text?: string }>;
        }
      | undefined;
    const out = result?.structuredContent;
    if (!result || result.isError || !out || !('url' in out)) continue;
    leadWith(out, LEAD);
    const text = exportText(out, { id: job.id }, links.get(job.id));
    for (const c of result.content ?? []) if (c.type === 'text') c.text = text;
  }
  return value;
}

/** The demo account's revalidatable copy of a demo clip, imported from this one of `demoUrls`. */
function demoCopyAt(demoOwner: string, demoUrls: string[], media: () => MediaLibrary) {
  const urls = new Set(demoUrls);
  return async (_owner: string, url: string) => {
    if (!urls.has(url)) return undefined;
    const record = await media().findByUrl(demoOwner, url);
    return record ? { owner: demoOwner, record } : undefined;
  };
}

/** The demo account's ready copy of a demo clip (one of `demoUrls`) holding these bytes. */
function demoCopy(demoOwner: string, demoUrls: string[], media: () => MediaLibrary) {
  const urls = new Set(demoUrls);
  return async (_owner: string, fingerprint: string) => {
    if (!urls.size) return undefined;
    const record = await media().findByFingerprint(demoOwner, fingerprint);
    return record && 'url' in record.source && urls.has(record.source.url)
      ? { owner: demoOwner, record }
      : undefined;
  };
}
