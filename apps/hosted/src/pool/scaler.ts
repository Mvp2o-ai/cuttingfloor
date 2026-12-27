import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineCollection, type Records } from '@cuttingfloor/core';
import {
  type Candidate,
  POOL_CANDIDATES,
  POOL_LANES,
  POOL_NODES,
  POOL_RELEASE,
  POOL_START_FAILURE,
  type PoolNode,
  poolDemand,
  readPoolView,
  toStart,
} from '@cuttingfloor/jobs';
import { type PoolProvider, PoolProviderError, type PoolServer } from './provider.ts';

// The render pool's scaler: one loop on the API nodes (the one holding the `pool-scaler` lease)
// that starts render nodes when long work waits and deletes them when it is done. Rules
// (plans/render-pool/CONTRACT.md and CAPACITY.md, Ken 2026-12-27):
//   start  the placement policy's count (toStart): jobs waiting that no candidate has room for
//          and no slot frees for within the boot time, less booting nodes' slots, in caps;
//   stop   a node with nothing running in the last 5 minutes of its billed hour (Hetzner bills
//          every started hour, and bills a stopped server too, so nodes are deleted, never
//          stopped); a node that stops claiming (another release, the day's hours used) once
//          it is idle;
//   caps   3 nodes at once and 36 node-hours a UTC day, each started hour counted. At 36 the
//          nodes stop claiming and finish what they run, so a day ends at 36 + 3 at worst: a
//          node is deleted, running or not, rather than start an hour past that;
//   fail   a start the provider refuses or fails is tried again after a wait (an hour after the
//          account's limits, else 15 minutes); meanwhile API nodes take long work too;
//   loss   a node silent for 5 minutes, or not ready 15 minutes after it was made, is deleted
//          (its jobs go back to the queue); a server of the pool with no record, after 10.

export const POOL_MAX_NODES = 3;
export const POOL_DAY_HOURS = 36;
export const POOL_TICK_MS = 15_000;
/** The types tried in order: another is tried when the provider has none of one just now. */
export const POOL_TYPES: readonly { name: string; vcpus: number }[] = [
  { name: 'cpx62', vcpus: 16 },
  { name: 'ccx33', vcpus: 8 },
  { name: 'cpx52', vcpus: 12 },
];

/**
 * The candidate the servers it makes work under, written at its first start if it is not there
 * (an edit to it stays): every lane and size, last.
 */
export const RENTED_CANDIDATE: { name: string; seed: Candidate } = {
  name: 'rented',
  seed: {
    kind: 'rented',
    priority: 100,
    enabled: true,
    takes: { lanes: [...POOL_LANES], sizes: ['short', 'long'] },
  },
};

const HOUR = 3_600_000;
const MINUTE = 60_000;
/** The end of a billed hour in which an idle node is deleted. */
const STOP_WINDOW = 5 * MINUTE;
/** Measured 2026-12-27: about 2.6 minutes from create to a running worker. */
export const BOOT_MS = 156_000;
const BOOT_TIMEOUT = 15 * MINUTE;
const SILENT = 5 * MINUTE;
const ORPHAN = 10 * MINUTE;
/** After the account's limits refuse a server: no start is tried for this long. */
const LIMIT_BACKOFF = HOUR;
/** After any other failed start (no address, no server type, the provider's API): this long. */
const START_BACKOFF = 15 * MINUTE;
/** Deleted nodes' records stay this long: the day's hours are counted from them. */
const GONE_KEPT = 48 * HOUR;
/** The environment token is good this long after the node was made. */
export const ENV_TOKEN_MS = 15 * MINUTE;

/** A job slot per 4 vCPU, at least one (the worker reports the same). */
export function slotsFor(vcpus: number): number {
  return Math.max(1, Math.floor(vcpus / 4));
}

/** An alert the scaler sent (or would have, with no mailer): one per key, so once a day. */
export interface PoolAlert {
  at: string;
  subject: string;
  lines: string[];
}

export const POOL_ALERTS = defineCollection<PoolAlert>({
  name: 'pool_alerts',
  scope: 'global',
  fs: { dir: 'pool-alerts' },
  db: { ttlMs: 7 * 24 * HOUR },
});

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * The started hours of each node that count on the UTC day `now` falls in: hour k of a server
 * starts k hours after it was made, and counts on the day it starts.
 */
export function hoursToday(nodes: readonly PoolNode[], now: number): number {
  const day = new Date(now);
  const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const end = start + 24 * HOUR;
  let hours = 0;
  for (const node of nodes) {
    // A record whose server was never made bills nothing.
    if (!node.provider_id || !node.created_at) continue;
    const made = Date.parse(node.created_at);
    const until = node.deleted_at ? Date.parse(node.deleted_at) : now;
    for (let at = made; at < Math.max(until, made + 1); at += HOUR)
      if (at >= start && at < end) hours++;
  }
  return hours;
}

export interface ScalerOptions {
  records: Records;
  provider: PoolProvider;
  /** Where a node asks for its environment: the API node's public address + /pool/env. */
  envUrl: string;
  /** Tells Ken; the alert is logged and kept in `pool_alerts` whether or not this sends. */
  alert?: (alert: { key: string; subject: string; lines: string[] }) => Promise<void>;
  /** The user data template (deploy/hetzner/pool/cloud-init.yaml) unless a test gives one. */
  userData?: string;
  types?: readonly { name: string; vcpus: number }[];
  now?: () => number;
  log?: (line: string) => void;
}

const TEMPLATE = new URL('../../../../deploy/hetzner/pool/cloud-init.yaml', import.meta.url);

export class Scaler {
  readonly #o: ScalerOptions;
  readonly #types: readonly { name: string; vcpus: number }[];
  readonly #template: string;
  readonly #now: () => number;
  readonly #log: (line: string) => void;
  #backoffUntil = 0;
  #seeded: Promise<void> | undefined;
  #timer: NodeJS.Timeout | undefined;
  #ticking: Promise<void> | undefined;

  constructor(options: ScalerOptions) {
    this.#o = options;
    this.#types = options.types ?? POOL_TYPES;
    this.#template = options.userData ?? readFileSync(TEMPLATE, 'utf8');
    this.#now = options.now ?? Date.now;
    this.#log = options.log ?? ((line) => process.stderr.write(`pool: ${line}\n`));
  }

  /** Runs `tick` every 15 s while this server holds the `pool-scaler` lease. */
  start(): void {
    if (this.#timer) return;
    const turn = async () => {
      if (this.#ticking) return;
      this.#ticking = (async () => {
        try {
          if (await this.#o.records.leader('pool-scaler')) await this.tick();
        } catch (error) {
          this.#log(`tick failed: ${(error as Error).message}`);
        }
      })().finally(() => {
        this.#ticking = undefined;
      });
    };
    this.#timer = setInterval(turn, POOL_TICK_MS);
    this.#timer.unref();
    void turn();
  }

  async stop(): Promise<void> {
    clearInterval(this.#timer);
    this.#timer = undefined;
    await this.#ticking;
  }

  /** One look at the queue and the servers, and what follows from it. */
  async tick(): Promise<void> {
    const now = this.#now();
    const { records, provider } = this.#o;
    const nodes = records.collection(POOL_NODES);
    this.#seeded ??= records
      .collection(POOL_CANDIDATES)
      .insertOnce(RENTED_CANDIDATE.name, RENTED_CANDIDATE.seed)
      .then(() => undefined);
    await this.#seeded;
    const release = (await records.collection(POOL_RELEASE).get('current'))?.release;
    const [entries, servers, demand] = await Promise.all([
      nodes.find(),
      provider.list(),
      poolDemand(records),
    ]);
    // Only the nodes it made: an API node's or a registered box's record is never counted,
    // changed or deleted here.
    const records_ = new Map(
      entries.filter((e) => e.value.provider !== undefined).map((e) => [e.id, e.value]),
    );
    const byName = new Map(servers.map((s) => [s.name, s]));

    // Servers of the pool that no live record names: made by a scaler that died before it
    // wrote down the server, or whose delete failed.
    for (const server of servers) {
      const record = records_.get(server.name);
      const age = now - Date.parse(server.createdAt);
      if (record?.state === 'gone' || (!record && age > ORPHAN)) {
        await this.#delete(server, record ? 'its record is gone' : 'no record names it');
      }
    }

    const used = hoursToday([...records_.values()], now);
    const atCap = used >= POOL_DAY_HOURS;
    await this.#alertHours(used, now);

    const live: string[] = [];
    for (const [name, node] of records_) {
      if (node.state === 'gone') {
        if (node.deleted_at && now - Date.parse(node.deleted_at) > GONE_KEPT)
          await nodes.delete(name);
        continue;
      }
      const server = byName.get(name);
      if (!server) {
        // Made and since deleted elsewhere, or never made (the create failed or the scaler died).
        if (node.provider_id || now - Date.parse(node.created_at ?? '') > ORPHAN)
          await this.#gone(name, now);
        else live.push(name);
        continue;
      }
      const state = await this.#review(name, node, server, { now, release, atCap, used, demand });
      if (state !== 'gone') live.push(name);
    }

    if (!release || atCap || now < this.#backoffUntil) return;
    const first = this.#types[0];
    if (!first) return;
    const need = toStart(await readPoolView(records), now, {
      bootMs: BOOT_MS,
      slotsPerNew: slotsFor(first.vcpus),
    });
    if (need <= 0) return;
    const want = Math.min(need, POOL_MAX_NODES - live.length, POOL_DAY_HOURS - used);
    for (let i = 0; i < want; i++) if (!(await this.#start(release, now))) break;
  }

  /** What one live node's record and server say should happen to it; returns its state after. */
  async #review(
    name: string,
    node: PoolNode,
    server: PoolServer,
    at: {
      now: number;
      release: string | undefined;
      atCap: boolean;
      used: number;
      demand: { queued: number; byNode: Record<string, number> };
    },
  ): Promise<PoolNode['state']> {
    const { now, release } = at;
    const nodes = this.#o.records.collection(POOL_NODES);
    const age = now - Date.parse(server.createdAt);
    const seen = Date.parse(node.seen_at ?? '');
    if (!node.ready_at && age > BOOT_TIMEOUT) {
      await this.#alert(`boot-${day(now)}`, 'A render server did not start', [
        `${name} (${server.type}) was not ready ${Math.round(age / MINUTE)} minutes after it was made, so it was deleted.`,
        'Its boot log is in the journal of a new node, if one does the same: ssh with the cuttingfloor-pool key while it boots.',
      ]);
      await this.#delete(server, 'not ready in 15 minutes');
      return this.#gone(name, now);
    }
    if (node.ready_at && !(now - seen < SILENT)) {
      await this.#delete(server, 'silent for 5 minutes');
      return this.#gone(name, now);
    }
    let state = node.state ?? 'booting';
    if (state === 'booting' && node.ready_at) state = 'ready';
    // Stops claiming: another release serves, or the day's hours are used.
    if (state === 'ready' && ((release && node.release !== release) || at.atCap))
      state = 'draining';
    // What it says it runs, or what the queue says it claimed, whichever is more.
    const running = Math.max(node.running ?? 0, at.demand.byNode[name] ?? 0);
    const intoHour = age % HOUR;
    const lastMinutes = intoHour >= HOUR - STOP_WINDOW;
    const idle = running === 0 && node.ready_at !== undefined;
    if (state === 'draining' && idle) {
      await this.#delete(server, 'it takes no more work and runs none');
      return this.#gone(name, now);
    }
    if (lastMinutes && state === 'ready' && idle) {
      // Nothing waits that it could take, or something waits that it has not taken all along
      // (another owner's limit): either way the next hour would be paid for nothing.
      if (at.demand.queued === 0 || intoHour >= HOUR - MINUTE) {
        await this.#delete(server, 'idle at the end of its billed hour');
        return this.#gone(name, now);
      }
    }
    // Past the day's hours and their one hour more per node: no hour is started beyond it.
    if (lastMinutes && at.used + 1 > POOL_DAY_HOURS + POOL_MAX_NODES) {
      if (running > 0)
        await this.#alert(`cut-${name}`, 'A render server was deleted while running jobs', [
          `${name} ran ${running} job(s) when the day's node-hours (${POOL_DAY_HOURS}, and one hour more per server) ran out, so it was deleted.`,
          'Its jobs go back to the queue and start again from the beginning tomorrow (UTC), on a new server; a job already run twice ends interrupted instead.',
        ]);
      await this.#delete(server, "the day's node-hours are used");
      return this.#gone(name, now);
    }
    if (state !== node.state) await nodes.update(name, { set: { state } });
    return state;
  }

  /** Makes one node on the first type the provider has. False when none could be made. */
  async #start(release: string, now: number): Promise<boolean> {
    const nodes = this.#o.records.collection(POOL_NODES);
    const name = `cf-pool-${randomBytes(4).toString('hex')}`;
    const token = randomBytes(32).toString('base64url');
    // Written before the server is asked for: a scaler that dies in between leaves a record
    // that names the server, never a server nothing names.
    await nodes.put(name, {
      provider: this.#o.provider.name,
      candidate: RENTED_CANDIDATE.name,
      created_at: new Date(now).toISOString(),
      state: 'booting',
      env_token_hash: tokenHash(token),
      release,
    });
    const userData = this.#template
      .replaceAll('{{TOKEN}}', token)
      .replaceAll('{{ENV_URL}}', this.#o.envUrl)
      .replaceAll('{{IMAGE}}', release);
    let code = 'unavailable';
    let message = 'none of its server types is available';
    for (const type of this.#types) {
      try {
        const server = await this.#o.provider.create({ name, type: type.name, userData });
        await nodes.update(name, {
          set: {
            provider_id: server.id,
            type: server.type,
            ip: server.ip,
            created_at: server.createdAt,
          },
        });
        this.#log(`started ${name} (${server.type}, ${server.id}) for ${release}`);
        return true;
      } catch (error) {
        code = error instanceof PoolProviderError ? error.code : 'other';
        message = (error as Error).message;
        this.#log(`could not start ${name} as ${type.name}: ${message}`);
        if (code === 'unavailable') continue;
        break;
      }
    }
    await this.#gone(name, now);
    const limit = code === 'limit';
    this.#backoffUntil = now + (limit ? LIMIT_BACKOFF : START_BACKOFF);
    await this.#o.records.collection(POOL_START_FAILURE).put('current', {
      at: new Date(now).toISOString(),
      code,
      until: new Date(this.#backoffUntil).toISOString(),
    });
    if (limit)
      await this.#alert(
        `limit-${day(now)}`,
        "Hetzner refused a render server: the account's limits",
        [
          message,
          'No render server is started for an hour; the API server runs long jobs meanwhile. The limits are raised in the Hetzner console.',
        ],
      );
    else
      await this.#alert(`start-${code}-${day(now)}`, 'A render server could not be started', [
        `${code}: ${message}`,
        'Another start is tried in 15 minutes; the API server runs long jobs meanwhile.',
      ]);
    return false;
  }

  async #delete(server: PoolServer, why: string): Promise<void> {
    await this.#o.provider.delete(server.id);
    this.#log(`deleted ${server.name} (${server.id}): ${why}`);
  }

  async #gone(name: string, now: number): Promise<'gone'> {
    await this.#o.records.collection(POOL_NODES).update(name, {
      set: { state: 'gone', deleted_at: new Date(now).toISOString(), env_token_hash: '' },
    });
    return 'gone';
  }

  async #alertHours(used: number, now: number): Promise<void> {
    for (const share of [50, 100]) {
      if (used < (POOL_DAY_HOURS * share) / 100) continue;
      await this.#alert(
        `hours-${share}-${day(now)}`,
        `Render servers: ${share}% of today's hours used`,
        [
          `${used} of ${POOL_DAY_HOURS} node-hours are used today (UTC).`,
          share === 100
            ? 'No render server starts until midnight UTC; the running ones finish their jobs. Long jobs wait meanwhile.'
            : `At ${POOL_DAY_HOURS} no render server starts until midnight UTC.`,
        ],
      );
    }
  }

  /** Once per key: kept as a record (shown at /healthz/pool), logged, and sent when it can be. */
  async #alert(key: string, subject: string, lines: string[]): Promise<void> {
    const alerts = this.#o.records.collection(POOL_ALERTS);
    if (
      !(await alerts.insertOnce(key, { at: new Date(this.#now()).toISOString(), subject, lines }))
    )
      return;
    this.#log(`alert: ${subject}: ${lines.join(' ')}`);
    await this.#o.alert?.({ key, subject, lines }).catch((error: Error) => {
      this.#log(`alert not sent: ${error.message}`);
    });
  }
}

function day(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
