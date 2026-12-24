import { createHmac, timingSafeEqual } from 'node:crypto';
import { type Pack, packOf } from '@cuttingfloor/plans';
import type { NewEntry } from './ledger.ts';

// What a cuttingfloor payment through Paddle Billing (merchant of record: PayPal, UPI, Pix and
// other local methods at its checkout) adds to the ledger: the pack a transaction bought (entry id
// `paddle:<transaction id>`), each approved refund of it (`paddle-refund:<adjustment id>`), a
// refund taking back its share of the pack, and each chargeback and its reversal
// (`paddle-chargeback:` and `paddle-chargeback-reverse:<adjustment id>`). The site creates the transaction for one pack at its
// USD price with custom_data {user, pack} (apps/site/app/lib/paddle.ts). A transaction counts
// only when Paddle says it was paid, for exactly that pack's price in USD before tax, for that
// account. The webhook and the site's return both write these same entries, read again from
// Paddle, so whichever comes first counts and the other changes nothing.

export interface PaddleConfig {
  apiKey: string;
  /** `live` or `sandbox`: which Paddle the key belongs to. */
  env: 'live' | 'sandbox';
  /** The notification destination's secret key, which signs its webhook calls. */
  notificationSecret?: string;
}

export interface PaddleTransaction {
  id: string;
  status: string;
  currency_code?: string;
  custom_data?: { user?: unknown; pack?: unknown } | null;
  created_at?: string;
  billed_at?: string | null;
  details?: { totals?: { subtotal?: string; discount?: string; grand_total?: string } };
}

export interface PaddleAdjustment {
  id: string;
  action: string;
  status: string;
  transaction_id: string;
  currency_code?: string;
  created_at?: string;
  totals?: { total?: string };
}

export const paddleBase = (env: PaddleConfig['env']) =>
  env === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';

async function paddle<T>(cfg: PaddleConfig, path: string): Promise<T> {
  const res = await fetch(`${paddleBase(cfg.env)}${path}`, {
    headers: { authorization: `Bearer ${cfg.apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Paddle ${path.split('?')[0]}: ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

export const paddleTransaction = (cfg: PaddleConfig, id: string) =>
  paddle<PaddleTransaction>(cfg, `/transactions/${encodeURIComponent(id)}`);

export async function paddleAdjustment(
  cfg: PaddleConfig,
  id: string,
): Promise<PaddleAdjustment | undefined> {
  const list = await paddle<PaddleAdjustment[]>(cfg, `/adjustments?id=${encodeURIComponent(id)}`);
  return list.find((a) => a.id === id);
}

// Paid: the money is taken (`completed` follows once Paddle has processed it).
const PAID = new Set(['paid', 'completed']);

/** In cents, as Paddle writes amounts: a string of the lowest denomination. */
const cents = (dollars: number) => String(Math.round(dollars * 100));

/**
 * Whether a transaction is a cuttingfloor pack that was paid, and whose: custom_data names the
 * account and the pack, the currency is USD and the subtotal (before tax and discount) is the
 * pack's price.
 */
export function ourTransaction(t: PaddleTransaction): { owner: string; pack: Pack } | undefined {
  const owner = typeof t.custom_data?.user === 'string' ? t.custom_data.user : '';
  const pack = packOf(typeof t.custom_data?.pack === 'string' ? t.custom_data.pack : '');
  if (!pack || !/^user_[0-9A-Z]{26}$/.test(owner) || !PAID.has(t.status)) return undefined;
  if (t.currency_code !== 'USD' || t.details?.totals?.subtotal !== cents(pack.price))
    return undefined;
  return { owner, pack };
}

/** The purchase entry a paid transaction makes. */
export function transactionEntry(t: PaddleTransaction, pack: Pack): NewEntry {
  const at = t.billed_at ?? t.created_at;
  return {
    id: `paddle:${t.id}`,
    kind: 'purchase',
    credits: pack.credits,
    pack: pack.id,
    paddle_transaction: t.id,
    ...(at ? { at: new Date(at).toISOString() } : {}),
  };
}

/** What each adjustment action does to the pack: an id prefix, a kind, and the sign. */
const MOVES: Record<string, { prefix: string; kind: 'refund' | 'dispute'; sign: 1 | -1 }> = {
  refund: { prefix: 'paddle-refund', kind: 'refund', sign: -1 },
  // The buyer's bank took the money back; the reverse is Paddle winning it back. A warning
  // (`chargeback_warning`) moves no money, so it takes nothing.
  chargeback: { prefix: 'paddle-chargeback', kind: 'dispute', sign: -1 },
  chargeback_reverse: { prefix: 'paddle-chargeback-reverse', kind: 'dispute', sign: 1 },
};

/**
 * The entry an approved adjustment of a transaction makes: a refund or chargeback takes back its
 * share of what was paid, a reversed chargeback gives it back. Undefined for any other
 * adjustment (a credit, a warning, one not approved). The caller caps a take-back by what the
 * transaction has already lost, so a pack is never taken back more than once.
 */
export function adjustmentEntry(
  a: PaddleAdjustment,
  t: PaddleTransaction,
  pack: Pack,
): NewEntry | undefined {
  const move = MOVES[a.action];
  const paid = Number(t.details?.totals?.grand_total);
  const amount = Number(a.totals?.total);
  if (!move || a.status !== 'approved' || a.transaction_id !== t.id) return undefined;
  if (!(paid > 0) || !(amount > 0)) return undefined;
  return {
    id: `${move.prefix}:${a.id}`,
    kind: move.kind,
    credits: (move.sign * Math.round(pack.credits * Math.min(1, amount / paid) * 1000)) / 1000,
    pack: pack.id,
    paddle_transaction: t.id,
    ...(a.created_at ? { at: new Date(a.created_at).toISOString() } : {}),
  };
}

/** How old a signed webhook call may be. */
const TOLERANCE_S = 300;

/**
 * Whether Paddle signed this webhook call: `Paddle-Signature: ts=<unix>;h1=<hex>` is the
 * HMAC-SHA256 of `<ts>:<raw body>` with the notification secret, made within five minutes.
 */
export function verifySignature(
  secret: string,
  header: string,
  body: string,
  now = Date.now(),
): boolean {
  const parts = new Map(
    header.split(';').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const;
    }),
  );
  const ts = Number(parts.get('ts'));
  if (!Number.isInteger(ts) || Math.abs(now / 1000 - ts) > TOLERANCE_S) return false;
  const expected = createHmac('sha256', secret).update(`${ts}:${body}`).digest();
  return header
    .split(';')
    .filter((p) => p.trim().startsWith('h1='))
    .some((p) => {
      const given = Buffer.from(p.trim().slice(3), 'hex');
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
}

/** Paddle settings from the environment, or undefined without an API key. */
export function paddleFromEnv(env: NodeJS.ProcessEnv): PaddleConfig | undefined {
  if (!env.PADDLE_API_KEY) return undefined;
  return {
    apiKey: env.PADDLE_API_KEY,
    env: env.PADDLE_ENV === 'sandbox' ? 'sandbox' : 'live',
    ...(env.PADDLE_NOTIFICATION_SECRET
      ? { notificationSecret: env.PADDLE_NOTIFICATION_SECRET }
      : {}),
  };
}
