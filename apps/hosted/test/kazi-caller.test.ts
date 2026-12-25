import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { RELEASES, Runtime } from '@cuttingfloor/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod/v4';
import type { AccessCheck } from '../src/access.ts';
import { createHttpServer } from '../src/http.ts';
import { KaziAuth } from '../src/kazi-auth.ts';
import { Lifecycle } from '../src/lifecycle.ts';
import { testLedger } from './test-ledger.ts';

// Kazi as a first-party caller (contract v1.2), as Kazi meets it over /mcp: its signed assertion
// acts as the cuttingfloor account with the person's verified email (found, or made), and a
// release through Kazi spends nothing here and says its price in the result's _meta, which Kazi
// charges in its own credits. Kazi's keys are a local key pair; WorkOS is a stand-in.

const KAZI = 'https://kazi.example';
const ACCOUNT = 'user_01ABCDEFGHJKMNPQRSTVWXYZ01';
const MARK = '\n[cuttingfloor watermark]';
let base: string;
let server: Server;
let runtime: Runtime;
let signingKey: CryptoKey;
let otherKey: CryptoKey;
let jwk: JWK;

const users = new Map<string, { id: string; email: string; metadata: Record<string, string> }>();
let listed = 0;
let workosDown = false;
let made = 0;
const spends: Array<{ owner: string; ref: string; credits: number }> = [];
const balances = new Map<string, number>();
/** Accounts on a given plan (lifetime, staff), which never carry the mark for direct callers. */
const exemptOwners = new Set<string>();

const realFetch = globalThis.fetch;
async function workos(url: URL, init?: RequestInit): Promise<Response> {
  if (workosDown) return new Response('{}', { status: 500 });
  const reply = (body: unknown, status = 200) => Response.json(body, { status });
  const now = new Date().toISOString();
  if (url.pathname === '/user_management/users' && init?.method === 'POST') {
    const body = JSON.parse(String(init.body)) as {
      email: string;
      metadata: Record<string, string>;
    };
    const id = `user_01NEW${String(++made).padStart(21, '0')}`;
    users.set(id, { id, email: body.email, metadata: body.metadata });
    return reply({ id, email: body.email, metadata: body.metadata, created_at: now });
  }
  if (url.pathname === '/user_management/users') {
    listed += 1;
    const email = url.searchParams.get('email');
    const data = [...users.values()].filter((u) => !email || u.email === email);
    return reply({ data: data.map((u) => ({ ...u, created_at: now })), list_metadata: {} });
  }
  const user = users.get(decodeURIComponent(url.pathname.split('/').pop() ?? ''));
  return user ? reply({ ...user, created_at: now }) : reply({}, 404);
}

beforeAll(async () => {
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    return url.hostname === 'api.workos.com' ? workos(url, init) : realFetch(input, init);
  });
  users.set(ACCOUNT, { id: ACCOUNT, email: 'made-in-chatgpt@example.com', metadata: {} });
  const pair = await generateKeyPair('RS256');
  signingKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };

  const dir = await mkdtemp(join(tmpdir(), 'cf-kazi-caller-'));
  runtime = new Runtime({
    dataDir: join(dir, 'data'),
    mode: 'hosted',
    publicUrl: 'http://127.0.0.1:0',
    mediaRoots: [],
    exportsDir: null,
    maxJobs: 1,
    outputUrlTtlMs: 600_000,
    maxDownloadBytes: 1024,
    allowPrivateUrls: false,
    inlineMaxBytes: 1024,
    motionUrl: null,
  });
  await runtime.start({ sweep: false });
  runtime.useGate(
    {
      exempt: async (owner) => exemptOwners.has(owner),
      balance: async (owner) => balances.get(owner) ?? 3,
      spend: async (owner, ref, credits) => {
        spends.push({ owner, ref, credits });
        balances.set(owner, (balances.get(owner) ?? 3) - credits);
        return { balance: balances.get(owner) ?? 0 };
      },
      mark: async (input, output) => {
        await writeFile(output, `${await readFile(input, 'utf8')}${MARK}`);
      },
    },
    { from: '2000-01-01T00:00:00Z' },
  );
  const lifecycle = new Lifecycle({
    runtime,
    access: { forget: () => undefined } as unknown as AccessCheck,
    ledger: testLedger(),
    workosKey: 'sk_test_none',
    stripeKey: 'sk_test_none',
    accountUrl: 'https://cuttingfloor.ai/account',
  });
  server = createHttpServer({
    runtime,
    credentials: new LocalCredentialStore({}, false),
    access: async () => undefined,
    kazi: {
      auth: new KaziAuth(
        { [KAZI]: createLocalJWKSet({ keys: [jwk] }) },
        { mcp: 'https://cf.example/mcp', rest: 'https://cf.example/v1' },
      ),
      account: (sub, email) => lifecycle.kaziAccount(sub, email),
    },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  (runtime.config as { publicUrl: string }).publicUrl = base;
});

afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});

/** An assertion as Kazi signs one; `claims` and `options` change what a test needs changed. */
async function assertion(
  claims: Record<string, unknown> = {},
  options: { key?: CryptoKey; lifetime?: number; aud?: string } = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    act: 'kazi',
    attended: true,
    email: 'made-in-chatgpt@example.com',
    email_verified: true,
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(KAZI)
    .setAudience(options.aud ?? 'https://cf.example/mcp')
    .setSubject(String(claims.sub ?? 'kazi-user-1'))
    .setIssuedAt(now)
    .setExpirationTime(now + (options.lifetime ?? 300))
    .sign(options.key ?? signingKey);
}

/** A client as Kazi's: one connection on the 2026-07-28 protocol. */
async function connect(token: string) {
  const client = new Client({ name: 'kazi', version: '0' }, {
    versionNegotiation: { mode: { pin: '2026-07-28' } },
  } as never);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

type Out = {
  structuredContent: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
};
const call = (c: Client, name: string, args: Record<string, unknown>) =>
  c.callTool({ name, arguments: args }) as Promise<Out>;

/** A finished export of `seconds` for `owner`, as export.video leaves one (`kazi`: Kazi's caller asked). */
async function exported(owner: string, seconds: number, kazi = false, preset = 'mp4_h264') {
  const store = runtime.jobs.store;
  const job = await store.create({
    owner,
    tool: 'export.video',
    ...(kazi ? { meta: { payer: 'kazi' } } : {}),
  });
  await runtime.outputs.write(owner, job.id, 'cut.mp4', 'clean cut.mp4', 'export');
  const signed = await runtime.signOutput(owner, job.id, 'cut.mp4');
  const result = {
    url: signed.url,
    page_url: signed.pageUrl,
    expires_at: signed.expiresAt,
    uri: `video://jobs/${job.id}/output`,
    bytes: 10,
    frames: Math.round(seconds * 25),
    preset,
    mime_type: 'video/mp4',
    duration_seconds: seconds,
  };
  await store.update(job, {
    status: 'completed',
    progress: 1,
    result: {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
    } as never,
  });
  return { jobId: job.id, url: signed.url };
}

/** One JSON-RPC request on the 2026-07-28 protocol, as `token` (none: anonymous discovery). */
async function modern(method: string, params: Record<string, unknown>, token?: string) {
  const res = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': method,
      ...(method === 'tools/call' ? { 'mcp-name': String(params.name) } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientCapabilities': {},
          'io.modelcontextprotocol/clientInfo': { name: 'kazi', version: '0' },
        },
      },
    }),
  });
  const text = await res.text();
  const body = JSON.parse(text.startsWith('{') ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? ''));
  return body.result as { _meta?: Record<string, { version?: string }> } & Record<string, unknown>;
}

describe("Kazi's view of the server version", () => {
  it('names one version for a caller everywhere: initialize, discover and every result', async () => {
    const token = await assertion({ sub: 'kazi-version-1', email: 'version-1@example.com' });
    const versionOf = (r: { _meta?: Record<string, { version?: string }> }) =>
      r._meta?.['io.modelcontextprotocol/serverInfo']?.version;
    const discover = await modern('server/discover', {}, token);
    const discovered = versionOf(discover) ?? '';
    expect(discovered).toMatch(/\+[0-9a-f]{12}$/);
    const list = await modern('tools/list', {}, token);
    expect((list.tools as unknown[]).length).toBeGreaterThan(50);
    expect(versionOf(list)).toBe(discovered);
    const called = await modern('tools/call', { name: 'media.list', arguments: {} }, token);
    expect(versionOf(called)).toBe(discovered);
    // A 2025 client's initialize names the same version.
    const legacy = new Client({ name: 'kazi', version: '0' });
    await legacy.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    expect(legacy.getServerVersion()?.version).toBe(discovered);
    // Stateless, so it never sends a list-changed notification, and says so; a list changes only
    // with the version.
    const never = { tools: { listChanged: false }, resources: { listChanged: false } };
    expect(legacy.getServerCapabilities()).toMatchObject(never);
    expect(discover.capabilities).toMatchObject(never);
    // Listed differently (no Kazi credits text), so another version.
    expect(versionOf(await modern('tools/list', {}))).not.toBe(discovered);
  });
});

describe('Kazi as a first-party caller', () => {
  it('acts as the account with the verified email, and a release is paid by Kazi, once', async () => {
    // Made in ChatGPT on the same account: a review copy, not yet released.
    const { jobId, url } = await exported(ACCOUNT, 40);
    const kazi = await connect(await assertion());

    // The same account's job, read through Kazi: watermarked with its price, but with neither
    // the final link (it would spend this account's credits) nor this account's credits.
    const read = (await call(kazi, 'job.get', { job_id: jobId })).structuredContent as {
      result: Record<string, unknown>;
    };
    expect(read.result).toMatchObject({ watermarked: true, release_credits: 0.75 });
    expect(read.result.final_url).toBeUndefined();
    expect(read.result.credits_left).toBeUndefined();
    expect(read.result.watermark_note).toContain('export.release removes the watermark');
    expect(await (await fetch(url)).text()).toBe(`clean cut.mp4${MARK}`);

    // Released through Kazi: the price is in _meta for Kazi to charge, nothing is spent here.
    const balance = balances.get(ACCOUNT) ?? 3;
    const released = await call(kazi, 'export.release', { job_id: jobId });
    expect(released.isError).toBeFalsy();
    expect(released._meta?.['ai.apifunnel/credits']).toBe(0.75);
    // Beside the server's own identity, which tells Kazi when the tool list changed.
    expect(released._meta?.['io.modelcontextprotocol/serverInfo']).toMatchObject({
      name: 'cuttingfloor',
      version: expect.any(String),
    });
    expect(released.structuredContent).toMatchObject({ credits: 0.75, price: 0.75, balance: null });
    expect(spends).toEqual([]);
    expect(balances.get(ACCOUNT) ?? 3).toBe(balance);
    const record = await runtime.ws.records.collection(RELEASES, { owner: ACCOUNT }).get(jobId);
    expect(record).toMatchObject({ id: jobId, via: 'kazi', credits: 0.75 });
    // Clean for every way in now, ChatGPT's link included.
    expect(await (await fetch(url)).text()).toBe('clean cut.mp4');

    // Releasing again charges Kazi nothing.
    const again = await call(kazi, 'export.release', { job_id: jobId });
    expect(again._meta?.['ai.apifunnel/credits']).toBe(0);
    expect(spends).toEqual([]);
  });

  it('hands over what Kazi made without the mark, priced once for Kazi to charge', async () => {
    const { jobId, url } = await exported(ACCOUNT, 40, true);
    const kazi = await connect(await assertion({ credits: 5 }));
    const read = await call(kazi, 'job.get', { job_id: jobId });
    const result = (read.structuredContent as { result: Record<string, unknown> }).result;
    expect(result.watermarked).toBe(false);
    expect(result.release_credits).toBeUndefined();
    expect(read._meta?.['ai.apifunnel/credits']).toBe(0.75);
    expect(spends).toEqual([]);
    expect(
      await runtime.ws.records.collection(RELEASES, { owner: ACCOUNT }).get(jobId),
    ).toMatchObject({ via: 'kazi', credits: 0.75 });
    expect(await (await fetch(url)).text()).toBe('clean cut.mp4');
    // Handed over again: nothing more to charge.
    const again = await call(kazi, 'job.get', { job_id: jobId });
    expect(again._meta?.['ai.apifunnel/credits']).toBeUndefined();
  });

  it("states the price on a task result's own _meta when tasks/get hands it over", async () => {
    const { jobId } = await exported(ACCOUNT, 40, true);
    const kazi = await connect(await assertion({ credits: 5 }));
    const task = (await kazi.request(
      { method: 'tasks/get', params: { taskId: jobId } } as never,
      z.object({}).passthrough() as never,
    )) as {
      result?: { structuredContent?: Record<string, unknown>; _meta?: Record<string, unknown> };
    };
    expect(task.result?.structuredContent?.watermarked).toBe(false);
    expect(task.result?._meta?.['ai.apifunnel/credits']).toBe(0.75);
    expect(spends).toEqual([]);
  });

  it('hands over a quick preview Kazi made as the free review copy, charging nothing', async () => {
    const { jobId, url } = await exported(ACCOUNT, 20, true, 'mp4_h264_fast');
    const kazi = await connect(await assertion({ credits: 5 }));
    const read = await call(kazi, 'job.get', { job_id: jobId });
    const result = (read.structuredContent as { result: Record<string, unknown> }).result;
    expect(result).toMatchObject({ watermarked: true });
    expect(read._meta?.['ai.apifunnel/credits']).toBeUndefined();
    expect(
      await runtime.ws.records.collection(RELEASES, { owner: ACCOUNT }).get(jobId),
    ).toBeUndefined();
    expect(await (await fetch(url)).text()).toBe(`clean cut.mp4${MARK}`);
    // Read again: still the review copy, still free.
    const again = await call(kazi, 'job.get', { job_id: jobId });
    expect(again._meta?.['ai.apifunnel/credits']).toBeUndefined();
    expect(spends).toEqual([]);
  });

  it('keeps the review copy when Kazi credits fall short, and refuses the release', async () => {
    const { jobId, url } = await exported(ACCOUNT, 40, true);
    const short = await connect(await assertion({ credits: 0.5 }));
    const read = await call(short, 'job.get', { job_id: jobId });
    const result = (read.structuredContent as { result: Record<string, unknown> }).result;
    expect(result).toMatchObject({ watermarked: true, release_credits: 0.75 });
    expect(String(result.watermark_note)).toContain('the user has 0.5 credits');
    expect(read._meta?.['ai.apifunnel/credits']).toBeUndefined();
    expect(await (await fetch(url)).text()).toBe(`clean cut.mp4${MARK}`);
    const refused = await call(short, 'export.release', { job_id: jobId });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({ code: 'quota_exceeded' });
    // Kazi doesn't meter this person (no claim): released, and the price stated.
    const unmetered = await connect(await assertion());
    const released = await call(unmetered, 'export.release', { job_id: jobId });
    expect(released._meta?.['ai.apifunnel/credits']).toBe(0.75);
    expect(spends).toEqual([]);
  });

  it('keeps a file handed over as the review copy until export.release, credits bought or not', async () => {
    const { jobId, url } = await exported(ACCOUNT, 40, true);
    const short = await connect(await assertion({ credits: 0 }));
    await call(short, 'job.get', { job_id: jobId });
    // The person buys credits; opening the file again charges nothing and keeps the mark.
    const topped = await connect(await assertion({ credits: 5 }));
    const again = await call(topped, 'job.get', { job_id: jobId });
    const result = (again.structuredContent as { result: Record<string, unknown> }).result;
    expect(result).toMatchObject({ watermarked: true, release_credits: 0.75 });
    expect(String(result.watermark_note)).toContain('export.release removes the watermark');
    expect(again._meta?.['ai.apifunnel/credits']).toBeUndefined();
    expect(await (await fetch(url)).text()).toBe(`clean cut.mp4${MARK}`);
    const released = await call(topped, 'export.release', { job_id: jobId });
    expect(released._meta?.['ai.apifunnel/credits']).toBe(0.75);
    const after = await call(topped, 'job.get', { job_id: jobId });
    expect(after.structuredContent).toMatchObject({ result: { watermarked: false } });
    expect(after._meta?.['ai.apifunnel/credits']).toBeUndefined();
  });

  it("states the real price through Kazi whatever this account's plan", async () => {
    exemptOwners.add(ACCOUNT);
    try {
      const { jobId } = await exported(ACCOUNT, 70, true);
      const kazi = await connect(await assertion({ credits: 5 }));
      const read = await call(kazi, 'job.get', { job_id: jobId });
      expect(read._meta?.['ai.apifunnel/credits']).toBe(1.25);
      // A release through Kazi on such an account states its price too.
      const made = await exported(ACCOUNT, 10, true);
      const short = await connect(await assertion({ credits: 0 }));
      expect(
        (
          (await call(short, 'job.get', { job_id: made.jobId })).structuredContent as {
            result: Record<string, unknown>;
          }
        ).result.watermarked,
      ).toBe(true);
      expect(await (await fetch(made.url)).text()).toBe(`clean cut.mp4${MARK}`);
      expect((await call(kazi, 'export.release', { job_id: made.jobId }))._meta).toMatchObject({
        'ai.apifunnel/credits': 0.25,
      });
    } finally {
      exemptOwners.delete(ACCOUNT);
    }
  });

  it('says how to release in its instructions, without our credits', async () => {
    const kazi = await connect(await assertion());
    const text = kazi.getInstructions() ?? '';
    expect(text).toContain("comes without watermark and costs the user's Kazi credits once");
    expect(text).not.toContain('final_url');
  });

  it('makes the account for an email with none, then finds it by its link', async () => {
    const email = 'new-in-kazi@example.com';
    const before = listed;
    const first = await connect(await assertion({ sub: 'kazi-user-2', email }));
    const { jobId } = await exported(
      [...users.values()].find((u) => u.email === email)?.id ?? 'none',
      10,
    );
    const made = [...users.values()].find((u) => u.email === email);
    expect(made?.metadata).toEqual({ plan_reason: 'made by Kazi' });
    expect((await call(first, 'job.get', { job_id: jobId })).isError).toBeFalsy();
    const seen = listed;
    expect(seen).toBeGreaterThan(before);
    // Later calls for the same Kazi user and email go by the link, without asking WorkOS.
    const second = await connect(await assertion({ sub: 'kazi-user-2', email }));
    expect((await call(second, 'job.get', { job_id: jobId })).isError).toBeFalsy();
    expect(listed).toBe(seen);
  });

  it('follows the email when Kazi changes it', async () => {
    const { jobId } = await exported(ACCOUNT, 10);
    const moved = await connect(
      await assertion({ sub: 'kazi-user-2', email: 'made-in-chatgpt@example.com' }),
    );
    expect((await call(moved, 'job.get', { job_id: jobId })).isError).toBeFalsy();
  });

  it('runs nothing for a Kazi user with no verified email', async () => {
    const { jobId } = await exported(ACCOUNT, 10);
    for (const claims of [
      { email_verified: false },
      { email_verified: undefined },
      { email: '' },
    ]) {
      const kazi = await connect(await assertion(claims));
      // The server still answers, so Kazi's turn goes on.
      expect((await kazi.listTools()).tools.length).toBeGreaterThan(0);
      const res = await call(kazi, 'job.get', { job_id: jobId });
      expect(res.isError).toBe(true);
      expect(res.structuredContent).toMatchObject({ code: 'email_unverified' });
    }
  });

  it("works a product's service account as itself: no account, sign-up or free credits", async () => {
    const before = users.size;
    const svc = await connect(
      await assertion({
        sub: 'svc_cuttingfloor',
        account_kind: 'service',
        email: 'cuttingfloor@service.apifunnel.ai',
      }),
    );
    const made = await call(svc, 'timeline.create', {
      sequence: { width: 1080, height: 1920, fps: { num: 30, den: 1 } },
    });
    expect(made.isError).toBeFalsy();
    // No WorkOS user was made or looked up for it, and its work is its own.
    expect(users.size).toBe(before);
    const id = String(made.structuredContent.timeline_id);
    await expect(runtime.timelines.get('kazi-service-svc_cuttingfloor', id)).resolves.toBeTruthy();
  });

  it('answers with a retryable refusal while accounts cannot be read', async () => {
    workosDown = true;
    try {
      const kazi = await connect(await assertion({ sub: 'kazi-user-3', email: 'new@example.com' }));
      expect((await kazi.listTools()).tools.length).toBeGreaterThan(0);
      const res = await call(kazi, 'job.list', {});
      expect(res.isError).toBe(true);
      expect(res.structuredContent).toMatchObject({ code: 'service_unavailable' });
    } finally {
      workosDown = false;
    }
  });

  it('refuses a forged, misaddressed, long-lived or non-Kazi assertion with 401', async () => {
    for (const token of [
      await assertion({}, { key: otherKey }),
      await assertion({}, { aud: 'https://elsewhere.example/mcp' }),
      await assertion({}, { lifetime: 301 }),
      await assertion({ act: 'someone' }),
    ]) {
      const res = await fetch(`${base}/mcp`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      });
      expect(res.status).toBe(401);
    }
  });

  it('takes Kazi tokens for /v1 on REST, with the price in a header', async () => {
    const { jobId, url } = await exported(ACCOUNT, 70);
    const v1 = async (tool: string, token: string, args: unknown) =>
      fetch(`${base}/v1/${tool}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(args),
      });
    const rest = (claims: Record<string, unknown> = {}, options: { key?: CryptoKey } = {}) =>
      assertion(claims, { ...options, aud: 'https://cf.example/v1' });
    // A token for /mcp is not one for /v1, nor the other way round.
    expect((await v1('job.get', await assertion(), { job_id: jobId })).status).toBe(401);
    const toMcp = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await rest()}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(toMcp.status).toBe(401);
    const released = await v1('export.release', await rest(), { job_id: jobId });
    expect(released.status).toBe(200);
    // 70 s is five quarter-minutes; the body is the tool's result as the OpenAPI document says.
    expect(released.headers.get('ai-apifunnel-credits')).toBe('1.25');
    expect(await released.json()).toMatchObject({ credits: 1.25, balance: null });
    expect(spends).toEqual([]);
    expect(
      await runtime.ws.records.collection(RELEASES, { owner: ACCOUNT }).get(jobId),
    ).toMatchObject({ via: 'kazi' });
    expect(await (await fetch(url)).text()).toBe('clean cut.mp4');
    const again = await v1('export.release', await rest(), { job_id: jobId });
    expect(again.headers.get('ai-apifunnel-credits')).toBe('0');
    // What Kazi made is released as /v1 hands it over, its price in the header.
    const made = await exported(ACCOUNT, 70, true);
    const delivered = await v1('job.get', await rest({ credits: 2 }), { job_id: made.jobId });
    expect(delivered.headers.get('ai-apifunnel-credits')).toBe('1.25');
    expect(await (await fetch(made.url)).text()).toBe('clean cut.mp4');
    // A read of a file already clean has no price at all.
    const read = await v1('job.get', await rest(), { job_id: jobId });
    expect(read.status).toBe(200);
    expect(read.headers.get('ai-apifunnel-credits')).toBeNull();

    const unverified = await v1('job.get', await rest({ email_verified: false }), {
      job_id: jobId,
    });
    expect(unverified.status).toBe(403);
    expect(await unverified.json()).toMatchObject({ code: 'email_unverified' });
    const forged = await v1('job.get', await rest({}, { key: otherKey }), { job_id: jobId });
    expect(forged.status).toBe(401);
  });

  it('runs a changed tool for Kazi and says the turn is one release old, not to refresh', async () => {
    const kazi = await connect(await assertion());
    const res = await call(kazi, 'job.list', { contract: 'aaaaaaaaaaaa' });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent).toHaveProperty('jobs');
    const warning = String((res as { content?: Array<{ text?: string }> }).content?.[0]?.text);
    expect(warning).toContain("the user's next message lists the new version");
    expect(warning).not.toMatch(/refresh/);
  });
});
