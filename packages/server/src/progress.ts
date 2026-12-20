import { randomBytes } from 'node:crypto';
import { defineCollection } from '@cuttingfloor/core';
import {
  CfError,
  PROGRESS_LIMITS,
  type ProgressFeed,
  type ProgressResult,
  type ProgressSetInput,
  type ProgressStartInput,
  type ProgressStartResult,
} from '@cuttingfloor/schema';
import type { Runtime } from './runtime.ts';

// progress.start and progress.set: a meter the agent moves while it builds something over many
// calls. The id is the credential its feed answers to, like a live link's token; only its owner
// moves it.

export interface ProgressMeter {
  owner: string;
  title?: string;
  message: string;
  percent: number;
  /** Grows by one each update: the feed's ETag. */
  revision: number;
  started_at: string;
  updated_at: string;
  expires_at: string;
}

/** Meters by progress_id. */
export const PROGRESS_METERS = defineCollection<ProgressMeter>({
  name: 'progress_meters',
  scope: 'global',
  fs: { dir: 'progress-meters' },
  db: { ttlMs: PROGRESS_LIMITS.keepMs },
});

const ID = /^pg_[A-Za-z0-9_-]{32}$/;

const meters = (rt: Runtime) => rt.ws.records.collection(PROGRESS_METERS);

function view(id: string, m: ProgressMeter): ProgressResult {
  return {
    progress_id: id,
    ...(m.title ? { title: m.title } : {}),
    message: m.message,
    percent: m.percent,
    done: m.percent >= 100,
    updated_at: m.updated_at,
  };
}

export async function startProgress(
  rt: Runtime,
  owner: string,
  args: ProgressStartInput,
): Promise<ProgressStartResult> {
  const id = `pg_${randomBytes(24).toString('base64url')}`;
  const now = new Date();
  const meter: ProgressMeter = {
    owner,
    ...(args.title ? { title: args.title } : {}),
    message: args.message,
    percent: args.percent,
    revision: 1,
    started_at: now.toISOString(),
    updated_at: now.toISOString(),
    expires_at: new Date(now.getTime() + PROGRESS_LIMITS.keepMs).toISOString(),
  };
  await meters(rt).put(id, meter);
  return {
    ...view(id, meter),
    feed: { url: `${rt.config.publicUrl}/v1/progress.feed/${id}`, expires_at: meter.expires_at },
  };
}

async function meterOf(rt: Runtime, id: string): Promise<ProgressMeter> {
  const meter = ID.test(id) ? await meters(rt).get(id) : undefined;
  if (!meter || Date.parse(meter.expires_at) <= Date.now()) {
    throw new CfError('not_found', `No meter ${id}`, {
      hint: `A meter is kept ${PROGRESS_LIMITS.keepMs / 3_600_000} h after it starts; progress.start opens a new one`,
    });
  }
  return meter;
}

export async function setProgress(
  rt: Runtime,
  owner: string,
  args: ProgressSetInput,
): Promise<ProgressResult> {
  const meter = await meterOf(rt, args.progress_id);
  // Someone else's meter is answered as missing, so an id says nothing about whose it is.
  if (meter.owner !== owner) throw new CfError('not_found', `No meter ${args.progress_id}`);
  const next = {
    ...meter,
    message: args.message,
    percent: args.percent,
    revision: meter.revision + 1,
    updated_at: new Date().toISOString(),
  };
  await meters(rt).put(args.progress_id, next);
  return view(args.progress_id, next);
}

export type ProgressFeedAnswer =
  | { status: 200; etag: string; body: ProgressFeed }
  | { status: 304; etag: string };

/** The feed of a meter. `etag` is its revision; the same one again answers 304. */
export async function progressFeed(
  rt: Runtime,
  id: string,
  ifNoneMatch?: string,
): Promise<ProgressFeedAnswer> {
  const meter = await meterOf(rt, id);
  const etag = `"${meter.revision}"`;
  if (ifNoneMatch?.split(',').some((t) => t.trim() === etag)) return { status: 304, etag };
  return {
    status: 200,
    etag,
    body: {
      version: 1,
      ...view(id, meter),
      started_at: meter.started_at,
      expires_at: meter.expires_at,
    },
  };
}
