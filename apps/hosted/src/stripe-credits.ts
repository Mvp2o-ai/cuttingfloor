import type { NewEntry } from './ledger.ts';

// What a cuttingfloor payment in Stripe adds to the ledger: the pack it bought (entry id the
// payment intent), each refund of it (entry id the refund), a refund taking back its share of
// the pack, and each dispute that withdrew its money (`dispute:<id>`, and `dispute-won:<id>` when
// the money came back). The Stripe account is shared with Kazi, so only payments whose metadata says
// `app: cuttingfloor` count, and each names its account (`workos_user_id`). The webhook, the
// account page's return from checkout, automatic top-up and the opening backfill all write these
// same entries, so whichever comes first counts and the rest change nothing.

export interface StripePaymentIntent {
  id: string;
  status: string;
  created?: number;
  amount_received?: number;
  currency?: string;
  customer?: string | null;
  metadata?: Record<string, string>;
  latest_charge?: string | { amount?: number; amount_refunded?: number } | null;
}

interface StripeRefund {
  id: string;
  amount: number;
  status: string;
  created: number;
}

interface StripeDispute {
  id: string;
  amount: number;
  created: number;
  /** The money it moved: negative when funds were withdrawn, positive when reinstated. */
  balance_transactions?: { amount: number; created: number }[];
}

export async function stripeGet<T = Record<string, unknown>>(
  key: string,
  path: string,
): Promise<T> {
  const res = await fetch(`https://api.stripe.com${path}`, {
    headers: { authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Stripe ${path.split('?')[0]}: ${res.status}`);
  return (await res.json()) as T;
}

/** Whether a payment is a cuttingfloor pack that went through, and whose. */
export function ourPayment(
  pi: StripePaymentIntent,
): { owner: string; credits: number } | undefined {
  const credits = Number(pi.metadata?.credits);
  const owner = pi.metadata?.workos_user_id ?? '';
  if (pi.status !== 'succeeded' || pi.metadata?.app !== 'cuttingfloor') return undefined;
  if (!(credits > 0) || !/^user_[0-9A-Z]{26}$/.test(owner)) return undefined;
  return { owner, credits };
}

const share = (credits: number, part: number, whole: number) =>
  Math.round(credits * Math.min(1, part / whole) * 1000) / 1000;

/**
 * The entries a cuttingfloor payment makes: its pack, its refunds, and its disputes so far.
 * Disputes follow the money, not their status: funds withdrawn (a chargeback, or a bank debit
 * returned after it succeeded, which Stripe reports as a dispute) take back the pack's share
 * (`dispute:<id>`), funds reinstated (a won dispute) give exactly that back (`dispute-won:<id>`),
 * and an inquiry that moved no money takes nothing. A payment never loses more than its pack:
 * each take-back is capped by what its refunds and earlier disputes already took.
 */
export async function paymentEntries(key: string, pi: StripePaymentIntent): Promise<NewEntry[]> {
  const ours = ourPayment(pi);
  if (!ours) return [];
  const pack = pi.metadata?.pack;
  const base = { payment_intent: pi.id, ...(pack ? { pack } : {}) };
  const out: NewEntry[] = [
    {
      id: pi.id,
      kind: 'purchase',
      credits: ours.credits,
      ...base,
      at: new Date((pi.created ?? Date.now() / 1000) * 1000).toISOString(),
    },
  ];
  const paid = pi.amount_received ?? 0;
  const refunds = await stripeGet<{ data?: StripeRefund[] }>(
    key,
    `/v1/refunds?payment_intent=${encodeURIComponent(pi.id)}&limit=100`,
  );
  let lost = 0;
  for (const refund of refunds.data ?? []) {
    if (refund.status === 'failed' || refund.status === 'canceled' || !paid) continue;
    const back = share(ours.credits, refund.amount, paid);
    lost += back;
    out.push({
      id: refund.id,
      kind: 'refund',
      credits: -back,
      ...base,
      at: new Date(refund.created * 1000).toISOString(),
    });
  }
  const disputes = await stripeGet<{ data?: StripeDispute[] }>(
    key,
    `/v1/disputes?payment_intent=${encodeURIComponent(pi.id)}&limit=100`,
  );
  for (const d of [...(disputes.data ?? [])].sort((a, b) => a.created - b.created)) {
    const moved = d.balance_transactions ?? [];
    const withdrawn = moved.find((b) => b.amount < 0);
    if (!withdrawn || !paid) continue;
    const take =
      Math.round(Math.min(share(ours.credits, d.amount, paid), ours.credits - lost) * 1000) / 1000;
    if (!(take > 0)) continue;
    lost += take;
    out.push({
      id: `dispute:${d.id}`,
      kind: 'dispute',
      credits: -take,
      ...base,
      at: new Date(withdrawn.created * 1000).toISOString(),
    });
    const reinstated = moved.find((b) => b.amount > 0);
    if (!reinstated) continue;
    lost -= take;
    out.push({
      id: `dispute-won:${d.id}`,
      kind: 'dispute',
      credits: take,
      ...base,
      at: new Date(reinstated.created * 1000).toISOString(),
    });
  }
  return out;
}

/** One payment intent. */
export function paymentIntent(key: string, id: string): Promise<StripePaymentIntent> {
  return stripeGet<StripePaymentIntent>(key, `/v1/payment_intents/${encodeURIComponent(id)}`);
}

/** The customer's cuttingfloor payments that went through, newest first. */
export async function customerPayments(
  key: string,
  customer: string,
  options: { expandCharge?: boolean } = {},
): Promise<StripePaymentIntent[]> {
  const out: StripePaymentIntent[] = [];
  let after: string | undefined;
  for (let page = 0; page < 20; page++) {
    const list = await stripeGet<{ data?: StripePaymentIntent[]; has_more?: boolean }>(
      key,
      `/v1/payment_intents?customer=${encodeURIComponent(customer)}&limit=100${options.expandCharge ? '&expand[]=data.latest_charge' : ''}${after ? `&starting_after=${after}` : ''}`,
    );
    const data = list.data ?? [];
    out.push(
      ...data.filter((pi) => pi.status === 'succeeded' && pi.metadata?.app === 'cuttingfloor'),
    );
    after = data.at(-1)?.id;
    if (!list.has_more || !after) break;
  }
  return out;
}
