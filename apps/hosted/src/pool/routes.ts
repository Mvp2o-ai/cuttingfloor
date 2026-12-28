import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Records } from '@cuttingfloor/core';
import {
  JOB_QUEUE,
  NODE_SEEN_MS,
  POOL_CANDIDATES,
  POOL_NODES,
  POOL_RELEASE,
  poolDemand,
  qualifies,
  WORKER_ENV,
  WORKER_KEYS,
} from '@cuttingfloor/jobs';
import {
  ENV_TOKEN_MS,
  hoursToday,
  POOL_ALERTS,
  POOL_DAY_HOURS,
  POOL_MAX_NODES,
  POOL_TYPES,
  slotsFor,
  tokenHash,
} from './scaler.ts';

// The pool's two routes on an API node:
//   GET  /healthz/pool  the render nodes, today's node-hours and the queue: counts and states
//                       only (no addresses, no owners);
//   POST /pool/env      a booting node's environment (WORKER_ENV, with the worker's own keys,
//                       and its own name, release and slots), once, for the token in its user
//                       data, from its own address, within 15 minutes of being made.

/** The worker keys this server lacks: with any missing, no node is given an environment. */
export function missingWorkerKeys(env: NodeJS.ProcessEnv): string[] {
  return WORKER_KEYS.filter((name) => !env[name]);
}

export function poolRoutes(options: {
  records: Records;
  env: NodeJS.ProcessEnv;
  now?: () => number;
}): (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean> {
  const now = options.now ?? Date.now;
  const json = (res: ServerResponse, status: number, body: unknown) =>
    void res
      .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify(body));

  return async (req, res, url) => {
    if (url.pathname === '/healthz/pool') {
      json(res, 200, await health(options.records, now()));
      return true;
    }
    if (url.pathname !== '/pool/env') return false;
    if (req.method !== 'POST') {
      json(res, 405, { code: 'method_not_allowed', message: 'POST only' });
      return true;
    }
    // Never this server's own keys in their place: without the worker's, no node starts.
    const missing = missingWorkerKeys(options.env);
    if (missing.length) {
      json(res, 503, {
        code: 'service_unavailable',
        message: `This server has no worker keys (${missing.join(', ')}): no node is given an environment`,
      });
      return true;
    }
    const token = /^Bearer (\S{20,})$/.exec(req.headers.authorization ?? '')?.[1];
    const refused = () => {
      json(res, 403, { code: 'forbidden', message: 'No environment for this token' });
      return true;
    };
    if (!token) return refused();
    const hash = tokenHash(token);
    const nodes = options.records.collection(POOL_NODES);
    const [found] = await nodes.find({ env_token_hash: hash });
    const node = found?.value;
    const made = Date.parse(node?.created_at ?? '');
    if (
      !found ||
      !node ||
      node.state !== 'booting' ||
      !(now() - made < ENV_TOKEN_MS) ||
      !node.ip ||
      clientAddress(req) !== node.ip
    )
      return refused();
    // One answer: of two requests with the token, only the one that clears it gets the env.
    if (!(await nodes.compareAndSet(found.id, { env_token_hash: hash }, { env_token_hash: '' })))
      return refused();
    // A registered box works under its candidate's caps; a server the scaler made, its type's.
    const caps = node.candidate
      ? (await options.records.collection(POOL_CANDIDATES).get(node.candidate))?.caps
      : undefined;
    const vcpus = POOL_TYPES.find((t) => t.name === node.type)?.vcpus ?? 4;
    const values: Record<string, string> = {};
    for (const [name, from] of Object.entries(WORKER_ENV)) {
      const value = options.env[from];
      if (value) values[name] = value;
    }
    // The release it was made for, which the API node wrote as pool_release (its own
    // CUTTINGFLOOR_RELEASE): the same string, so the worker's release check matches.
    const slots = String(caps?.slots ?? slotsFor(vcpus));
    values.CUTTINGFLOOR_POOL_ROLE = 'node';
    values.CUTTINGFLOOR_NODE = found.id;
    values.CUTTINGFLOOR_RELEASE = node.release ?? '';
    values.CUTTINGFLOOR_POOL_SLOTS = slots;
    values.CUTTINGFLOOR_MAX_JOBS = slots;
    // The worker container's limits (pool compose.yaml), where its candidate sets them.
    if (caps?.cpus !== undefined) values.CUTTINGFLOOR_POOL_CPUS = String(caps.cpus);
    if (caps?.memoryGb !== undefined) values.CUTTINGFLOOR_POOL_MEMORY = `${caps.memoryGb}g`;
    const lines = Object.entries(values).map(([name, value]) => {
      // An env file holds one line per variable, unquoted (compose's env_file).
      if (/[\r\n]/.test(value)) throw new Error(`${name} spans lines; it can't go in an env file`);
      return `${name}=${value}`;
    });
    res
      .writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      .end(`${lines.join('\n')}\n`);
    return true;
  };
}

/**
 * The address a request came from. Behind Caddy, the last X-Forwarded-For entry is the one Caddy
 * added (an entry the client sent comes before it); without a proxy, the socket's.
 */
function clientAddress(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const last = (Array.isArray(forwarded) ? forwarded.join(',') : (forwarded ?? ''))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .pop();
  return (last ?? req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
}

async function health(records: Records, now: number) {
  const [entries, release, demand, alerts, candidates, queued] = await Promise.all([
    records.collection(POOL_NODES).find(),
    records.collection(POOL_RELEASE).get('current'),
    poolDemand(records),
    records.collection(POOL_ALERTS).find(),
    records.collection(POOL_CANDIDATES).find(),
    records.collection(JOB_QUEUE).find({ state: 'queued' }),
  ]);
  const oldest = queued.reduce((min, e) => Math.min(min, Date.parse(e.value.createdAt)), now);
  const byName = new Map(candidates.map((c) => [c.id, c.value]));
  const today = new Date(now).toISOString().slice(0, 10);
  return {
    release: release?.release ?? null,
    nodes: entries
      // A node no scaler made (an API node of an earlier rollout, a box) goes quiet, not gone.
      .filter(
        (e) =>
          e.value.state !== 'gone' &&
          (e.value.provider !== undefined ||
            Date.parse(e.value.seen_at ?? '') > now - NODE_SEEN_MS),
      )
      .map(({ id, value: n }) => ({
        name: id,
        candidate: n.candidate ?? null,
        takes_work: qualifies(
          n.candidate ? byName.get(n.candidate) : undefined,
          n,
          release?.release,
          now,
        ),
        type: n.type ?? null,
        state: n.state ?? null,
        release: n.release ?? null,
        running: n.running ?? 0,
        slots: n.slots ?? null,
        age_seconds: n.created_at ? Math.round((now - Date.parse(n.created_at)) / 1000) : null,
        seen_seconds_ago: n.seen_at ? Math.round((now - Date.parse(n.seen_at)) / 1000) : null,
        frees_in: n.frees_in ?? null,
      })),
    candidates: candidates
      .sort((a, b) => a.value.priority - b.value.priority)
      .map(({ id, value: c }) => ({
        name: id,
        kind: c.kind,
        priority: c.priority,
        enabled: c.enabled,
        takes: c.takes,
        slots: c.caps?.slots ?? null,
      })),
    hours_today: hoursToday(
      entries.map((e) => e.value),
      now,
    ),
    hours_cap: POOL_DAY_HOURS,
    nodes_cap: POOL_MAX_NODES,
    queue: {
      queued: demand.queued,
      queued_long: demand.queuedLong,
      claimed: demand.claimed,
      // A queue that waits long while some node takes work is a stuck one.
      oldest_queued_seconds: queued.length ? Math.round((now - oldest) / 1000) : null,
    },
    alerts_today: alerts
      .map((a) => a.value)
      .filter((a) => a.at.startsWith(today))
      .map((a) => ({ at: a.at, subject: a.subject })),
  };
}
