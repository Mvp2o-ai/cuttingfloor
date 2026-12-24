import { createHmac } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { Runtime } from '@cuttingfloor/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessCheck } from '../src/access.ts';
import { createHttpServer } from '../src/http.ts';
import type { FileLedger } from '../src/ledger.ts';
import { Lifecycle } from '../src/lifecycle.ts';
import { verifySignature } from '../src/paddle-credits.ts';
import { testLedger } from './test-ledger.ts';

// Packs paid through Paddle Billing: the site's return (`POST /account/payments` with
// `paddle_transaction`) and Paddle's webhook credit a transaction once, read again from Paddle,
// and an approved refund takes back its share. Paddle itself is answered at the fetch boundary;
// everything of ours runs for real.

const ACCOUNT_KEY = 'account-key-0123456789abcdef';
const OWNER = 'user_01ABCDEFGHJKMNPQRSTVWXYZ12';
const OTHER = 'user_01ZYXWVTSRQPNMKJHGFEDCBA98';
const API_KEY = 'pdl_sdbx_apikey_never_shown';
const SECRET = 'pdl_ntfset_secret';
const PADDLE = 'https://sandbox-api.paddle.com';

// What Paddle holds: transactions and adjustments by id.
const transactions = new Map<string, Record<string, unknown>>();
const adjustments = new Map<string, Record<string, unknown>>();
const asked: Array<{ path: string; auth: string | null }> = [];

const transaction = (
  id: string,
  user: string,
  pack: string,
  subtotal: string,
  status = 'completed',
  currency = 'USD',
) =>
  transactions.set(id, {
    id,
    status,
    currency_code: currency,
    custom_data: { user, pack },
    billed_at: '2026-12-24T12:00:00Z',
    details: { totals: { subtotal, discount: '0', grand_total: subtotal } },
  });

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith(PADDLE)) return realFetch(input, init);
  const path = url.slice(PADDLE.length);
  asked.push({ path, auth: new Headers(init?.headers).get('authorization') });
  const txn = /^\/transactions\/(\w+)$/.exec(path)?.[1];
  if (txn)
    return transactions.has(txn)
      ? Response.json({ data: transactions.get(txn) })
      : new Response('', { status: 404 });
  const adj = /^\/adjustments\?id=(\w+)$/.exec(path)?.[1];
  if (adj) return Response.json({ data: adjustments.has(adj) ? [adjustments.get(adj)] : [] });
  return new Response('', { status: 404 });
}) as typeof fetch;

let base: string;
let server: Server;
let ledger: FileLedger;

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cf-paddle-'));
  const runtime = new Runtime({
    dataDir: join(dir, 'data'),
    mode: 'hosted',
    publicUrl: 'http://127.0.0.1:0',
    mediaRoots: [],
    exportsDir: null,
    maxJobs: 1,
    outputUrlTtlMs: 60_000,
    maxDownloadBytes: 1024,
    allowPrivateUrls: false,
    inlineMaxBytes: 1024,
    motionUrl: null,
  });
  await runtime.start({ sweep: false });
  const options = { workosKey: 'sk_test_none', stripeKey: 'sk_test_none' };
  ledger = testLedger();
  // Both accounts are on the ledger already, so crediting reads nothing from WorkOS.
  for (const owner of [OWNER, OTHER])
    await ledger.open(owner, async () => ({ used_before: 0, entries: [] }));
  const access = new AccessCheck({
    ...options,
    ledger,
    ws: runtime.ws,
    accountUrl: 'https://cuttingfloor.ai/account',
  });
  const lifecycle = new Lifecycle({
    runtime,
    access,
    ledger,
    ...options,
    accountUrl: 'https://cuttingfloor.ai/account',
    accountKey: ACCOUNT_KEY,
    paddle: { apiKey: API_KEY, env: 'sandbox', notificationSecret: SECRET },
  });
  server = createHttpServer({
    runtime,
    credentials: new LocalCredentialStore({}, false),
    apiKeys: new Map([['maintenance-key-0123456789abcdef', 'ops']]),
    route: (req, res, url) => lifecycle.route(req, res, url),
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.close();
  globalThis.fetch = realFetch;
});

const returned = (user: string, paddle_transaction: string) =>
  realFetch(`${base}/account/payments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${ACCOUNT_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ user, paddle_transaction }),
  });

const sign = (body: string, secret = SECRET, ts = Math.floor(Date.now() / 1000)) =>
  `ts=${ts};h1=${createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex')}`;

const webhook = (event_type: string, id: string, signature?: string) => {
  const body = JSON.stringify({ event_id: `evt_${id}`, event_type, data: { id, status: 'x' } });
  return realFetch(`${base}/paddle/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'paddle-signature': signature ?? sign(body) },
    body,
  });
};

const balance = async (owner: string) => (await ledger.get(owner))?.balance;

describe('Paddle packs', () => {
  it("credits the site's return once, from the transaction Paddle holds", async () => {
    transaction('txn_01first', OWNER, 'cf_credits_5', '500');
    const first = await returned(OWNER, 'txn_01first');
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ credited: 25, balance: 25 });
    // A reload, or Paddle's event after it, changes nothing.
    expect(await (await returned(OWNER, 'txn_01first')).json()).toEqual({
      credited: 0,
      balance: 25,
    });
    expect((await webhook('transaction.completed', 'txn_01first')).status).toBe(200);
    expect(await balance(OWNER)).toBe(25);
    const entries = await ledger.entries(OWNER);
    expect(entries.map((e) => e.id)).toEqual(['paddle:txn_01first']);
    expect(entries[0]).toMatchObject({
      kind: 'purchase',
      pack: 'cf_credits_5',
      paddle_transaction: 'txn_01first',
    });
    // The API key goes only in the authorization header.
    expect(asked.every((a) => a.auth === `Bearer ${API_KEY}` && !a.path.includes(API_KEY))).toBe(
      true,
    );
  });

  it("refuses a transaction that isn't the pack's USD price, isn't paid, or is another account's", async () => {
    transaction('txn_02short', OWNER, 'cf_credits_10', '500');
    transaction('txn_03ready', OWNER, 'cf_credits_5', '500', 'ready');
    transaction('txn_04other', OTHER, 'cf_credits_5', '500');
    transaction('txn_05eur', OWNER, 'cf_credits_5', '500', 'completed', 'EUR');
    for (const id of ['txn_02short', 'txn_03ready', 'txn_04other', 'txn_05eur'])
      expect((await returned(OWNER, id)).status).toBe(404);
    expect(await balance(OWNER)).toBe(25);
    expect(await balance(OTHER)).toBe(0);
    expect((await returned(OWNER, 'not a transaction')).status).toBe(400);
  });

  it('refuses a webhook call Paddle did not sign, or signed too long ago', async () => {
    transaction('txn_06web', OTHER, 'cf_credits_5', '500');
    expect((await webhook('transaction.completed', 'txn_06web', 'ts=1;h1=00')).status).toBe(400);
    const body = JSON.stringify({ event_type: 'transaction.completed', data: { id: 'txn_06web' } });
    expect(verifySignature(SECRET, sign(body, 'wrong'), body)).toBe(false);
    expect(verifySignature(SECRET, sign(body, SECRET, 1_000), body)).toBe(false);
    expect(verifySignature(SECRET, sign(body), body)).toBe(true);
    expect(await balance(OTHER)).toBe(0);
  });

  it("credits a transaction from Paddle's event, and takes back an approved refund's share once", async () => {
    expect(await (await webhook('transaction.completed', 'txn_06web')).json()).toMatchObject({
      received: true,
      credited: 25,
      balance: 25,
    });
    // Asked for, not yet approved: nothing changes.
    adjustments.set('adj_01half', {
      id: 'adj_01half',
      action: 'refund',
      status: 'pending_approval',
      transaction_id: 'txn_06web',
      created_at: '2026-12-25T12:00:00Z',
      totals: { total: '250' },
    });
    expect(await (await webhook('adjustment.created', 'adj_01half')).json()).toEqual({
      ignored: true,
    });
    expect(await balance(OTHER)).toBe(25);
    // Approved: half the payment back takes back half the pack, once.
    adjustments.set('adj_01half', { ...adjustments.get('adj_01half'), status: 'approved' });
    expect(await (await webhook('adjustment.updated', 'adj_01half')).json()).toMatchObject({
      credited: -12.5,
      balance: 12.5,
    });
    expect((await webhook('adjustment.updated', 'adj_01half')).status).toBe(200);
    expect(await balance(OTHER)).toBe(12.5);
    expect((await ledger.entries(OTHER)).map((e) => e.id)).toEqual([
      'paddle:txn_06web',
      'paddle-refund:adj_01half',
    ]);
  });

  it('takes back a chargeback no further than the pack, ignores a warning, and gives back a reversal', async () => {
    const adjust = (id: string, action: string) =>
      adjustments.set(id, {
        id,
        action,
        status: 'approved',
        transaction_id: 'txn_06web',
        created_at: '2026-12-26T12:00:00Z',
        totals: { total: '500' },
      });
    // A warning moves no money.
    adjust('adj_02warn', 'chargeback_warning');
    expect(await (await webhook('adjustment.created', 'adj_02warn')).json()).toEqual({
      ignored: true,
    });
    expect(await balance(OTHER)).toBe(12.5);
    // The whole payment charged back after half was refunded: only the half left is taken.
    adjust('adj_03back', 'chargeback');
    expect(await (await webhook('adjustment.created', 'adj_03back')).json()).toMatchObject({
      credited: -12.5,
      balance: 0,
    });
    await webhook('adjustment.updated', 'adj_03back');
    expect(await balance(OTHER)).toBe(0);
    // Won back: exactly what the chargeback took comes back, not the whole pack.
    adjust('adj_04rev', 'chargeback_reverse');
    expect(await (await webhook('adjustment.created', 'adj_04rev')).json()).toMatchObject({
      credited: 12.5,
      balance: 12.5,
    });
    await webhook('adjustment.updated', 'adj_04rev');
    expect(await balance(OTHER)).toBe(12.5);
    expect((await ledger.entries(OTHER)).map((e) => [e.id, e.kind, e.credits]).sort()).toEqual([
      ['paddle-chargeback-reverse:adj_04rev', 'dispute', 12.5],
      ['paddle-chargeback:adj_03back', 'dispute', -12.5],
      ['paddle-refund:adj_01half', 'refund', -12.5],
      ['paddle:txn_06web', 'purchase', 25],
    ]);
  });

  it('ignores events it does not act on, and never shows a key', async () => {
    const res = await webhook('subscription.created', 'sub_01');
    const text = await res.text();
    expect(text).toContain('ignored');
    expect(text).not.toContain(API_KEY);
    expect(text).not.toContain(SECRET);
  });
});
