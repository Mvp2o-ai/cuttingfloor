import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Records } from '@cuttingfloor/core';
import {
  type Candidate,
  POOL_CANDIDATES,
  POOL_LANES,
  POOL_NODES,
  POOL_RELEASE,
} from '@cuttingfloor/jobs';
import * as z from 'zod/v4';
import { tokenHash } from './scaler.ts';

// Registering capacity (plans/render-pool/CAPACITY.md), for an admin's key only: what the
// `cuttingfloor pool` commands call, so no record store credentials leave the server.
//   GET  /pool/admin/candidates           every candidate and every node not gone
//   PUT  /pool/admin/candidates/{name}    writes a candidate (a person confirmed it)
//   POST /pool/admin/nodes/{name}         a registered box's node: booting, its address, and a
//                                         one-time token for /pool/env, answered once
//   POST /pool/admin/nodes/{name}/drain   it takes nothing new and finishes what it runs
//   POST /pool/admin/nodes/{name}/gone    its worker is stopped: the record is done
// A server the scaler made is the scaler's: these never touch one.

const name = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);

const candidateSchema = z
  .object({
    kind: z.enum(['api', 'borrowed', 'rented']),
    priority: z.number().int(),
    enabled: z.boolean(),
    takes: z.object({
      lanes: z.array(z.enum(POOL_LANES)).min(1),
      sizes: z.array(z.enum(['short', 'long'])).min(1),
    }),
    caps: z
      .object({
        cpus: z.number().positive().optional(),
        memoryGb: z.number().positive().optional(),
        slots: z.number().int().min(0),
      })
      .optional(),
    headroom: z.object({ cpus: z.number().min(0), memoryGb: z.number().min(0) }).optional(),
    zone: z.string().max(64).optional(),
    owner: z.string().max(200).optional(),
    consent: z
      .object({
        by: z.string().min(1).max(200),
        at: z.string(),
        note: z.string().max(500).optional(),
      })
      .optional(),
    trusted_with_prod_keys: z.object({ by: z.string().min(1).max(200), at: z.string() }).optional(),
    probe: z.object({ at: z.string(), facts: z.record(z.string(), z.unknown()) }).optional(),
  })
  .strict();

/**
 * A borrowed box's name: neutral (`box-…`), so /healthz/pool, which anyone may read, names no
 * one's server.
 */
const BOX_NAME = /^box-[a-z0-9-]{1,58}$/;

/** Why a candidate may not be written as it is, or undefined. */
export function candidateProblem(c: Candidate): string | undefined {
  if (c.headroom && (c.caps?.cpus === undefined || c.caps.memoryGb === undefined))
    return 'A candidate that keeps headroom needs caps.cpus and caps.memoryGb: the rule adds them up';
  // The sandbox's containers are the launcher's, outside the worker's caps: on a box that keeps
  // room for its owner they would eat into it.
  if (c.headroom && c.takes.lanes.includes('sandbox'))
    return "A candidate that keeps headroom can't take the sandbox lane: its containers run outside the worker's caps";
  if (c.kind === 'borrowed' && !c.consent)
    return "A borrowed box needs its owner's consent (consent.by, consent.at)";
  // Its worker holds the worker keys (its records user and bucket key) until it is stopped.
  if (c.kind === 'borrowed' && !c.trusted_with_prod_keys)
    return "A borrowed box's node holds the worker keys, which reach every account's media, jobs and files: a person must say it may (trusted_with_prod_keys.by, .at)";
  return undefined;
}

export function poolAdminRoutes(options: {
  records: Records;
  /** Whether the request carries an admin's key. */
  isAdmin: (req: IncomingMessage) => Promise<boolean>;
  now?: () => number;
}): (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<boolean> {
  const now = options.now ?? Date.now;
  const candidates = options.records.collection(POOL_CANDIDATES);
  const nodes = options.records.collection(POOL_NODES);
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res
      .writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify(body));
    return true;
  };
  const fail = (res: ServerResponse, status: number, code: string, message: string) =>
    json(res, status, { error: { code, message } });

  return async (req, res, url) => {
    const path = url.pathname;
    if (!path.startsWith('/pool/admin/')) return false;
    if (!(await options.isAdmin(req)))
      return fail(res, 401, 'unauthorized', 'Send an admin key as Authorization: Bearer cfa_…');

    if (path === '/pool/admin/candidates' && req.method === 'GET') {
      const [all, live] = await Promise.all([candidates.find(), nodes.find()]);
      return json(res, 200, {
        candidates: all.map(({ id, value }) => ({ name: id, ...value })),
        nodes: live
          .filter((n) => n.value.state !== 'gone')
          .map(({ id, value }) => ({
            name: id,
            candidate: value.candidate ?? null,
            state: value.state ?? null,
            provider: value.provider ?? null,
            release: value.release ?? null,
            slots: value.slots ?? null,
            running: value.running ?? 0,
            seen_at: value.seen_at ?? null,
            host: value.host ?? null,
          })),
      });
    }

    const candidateName = /^\/pool\/admin\/candidates\/([^/]+)$/.exec(path)?.[1];
    if (candidateName && req.method === 'PUT') {
      if (!name.safeParse(candidateName).success)
        return fail(res, 400, 'bad_request', 'A name is lowercase letters, digits and dashes');
      const parsed = candidateSchema.safeParse(await body(req));
      if (!parsed.success) return fail(res, 400, 'bad_request', z.prettifyError(parsed.error));
      const candidate = parsed.data as Candidate;
      const problem =
        candidateProblem(candidate) ??
        (candidate.kind === 'borrowed' && !BOX_NAME.test(candidateName)
          ? 'A borrowed box is named box-…: /healthz/pool shows node names to anyone'
          : undefined);
      if (problem) return fail(res, 400, 'bad_request', problem);
      await candidates.put(candidateName, candidate);
      return json(res, 200, { name: candidateName, ...candidate });
    }

    const node = /^\/pool\/admin\/nodes\/([^/]+)(?:\/(drain|gone))?$/.exec(path);
    if (node?.[1] && req.method === 'POST') {
      const id = node[1];
      const existing = await nodes.get(id);
      if (existing?.provider !== undefined)
        return fail(res, 409, 'conflict', `${id} is a server the scaler made: it is the scaler's`);
      if (node[2]) {
        if (!existing || existing.state === 'gone')
          return fail(res, 404, 'not_found', `No registered node ${id}`);
        const set =
          node[2] === 'drain'
            ? { state: 'draining' as const }
            : {
                state: 'gone' as const,
                deleted_at: new Date(now()).toISOString(),
                env_token_hash: '',
              };
        await nodes.update(id, { set });
        return json(res, 200, { name: id, ...set });
      }
      if (!name.safeParse(id).success)
        return fail(res, 400, 'bad_request', 'A name is lowercase letters, digits and dashes');
      if (existing && existing.state !== 'gone' && existing.state !== 'booting')
        return fail(res, 409, 'conflict', `${id} is registered and ${existing.state}`);
      const parsed = z
        .object({ candidate: name, ip: z.union([z.ipv4(), z.ipv6()]) })
        .strict()
        .safeParse(await body(req));
      if (!parsed.success) return fail(res, 400, 'bad_request', z.prettifyError(parsed.error));
      const candidate = await candidates.get(parsed.data.candidate);
      if (!candidate || candidate.kind === 'rented')
        return fail(res, 400, 'bad_request', `No registered candidate ${parsed.data.candidate}`);
      // A borrowed box's node is its candidate, by name: only box-… names reach /healthz/pool.
      if (candidate.kind === 'borrowed' && id !== parsed.data.candidate)
        return fail(res, 400, 'bad_request', `A borrowed box's node is named as its candidate`);
      const release = (await options.records.collection(POOL_RELEASE).get('current'))?.release;
      if (!release) return fail(res, 503, 'unavailable', 'No release is written yet');
      const token = randomBytes(32).toString('base64url');
      await nodes.put(id, {
        candidate: parsed.data.candidate,
        state: 'booting',
        ip: parsed.data.ip,
        created_at: new Date(now()).toISOString(),
        env_token_hash: tokenHash(token),
        release,
      });
      // The token is in this answer only; the record keeps its hash.
      return json(res, 200, { name: id, release, token });
    }
    return fail(res, 404, 'not_found', `No pool admin path ${req.method} ${path}`);
  };
}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 64 * 1024) return undefined;
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return undefined;
  }
}
