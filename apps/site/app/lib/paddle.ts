import type { Pack } from '@cuttingfloor/plans';

// Buying a pack through Paddle Billing, the second checkout: Paddle sells as merchant of record
// and offers PayPal, UPI, Pix, Alipay and other local methods. The site makes a transaction for
// one pack at its USD price (a non-catalog price, so nothing has to be kept in step in Paddle's
// catalog) with custom_data {user, pack}; Paddle answers its checkout URL, the default payment
// link (/pay on this site, where Paddle.js opens the checkout for `_ptxn`). The MCP server credits
// the transaction once, read again from Paddle (apps/hosted/src/paddle-credits.ts), whether the
// site's return or Paddle's webhook tells it first. Nothing here is shown without both keys.

export interface PaddleEnv {
  apiKey: string;
  /** The client-side token Paddle.js opens the checkout with. */
  clientToken: string;
  env: 'live' | 'sandbox';
}

/** Paddle from the environment, or undefined when it is not set up. */
export function paddleEnv(
  env: Record<string, string | undefined> = process.env,
): PaddleEnv | undefined {
  if (!env.PADDLE_API_KEY || !env.PADDLE_CLIENT_TOKEN) return undefined;
  return {
    apiKey: env.PADDLE_API_KEY,
    clientToken: env.PADDLE_CLIENT_TOKEN,
    env: env.PADDLE_ENV === 'sandbox' ? 'sandbox' : 'live',
  };
}

const base = (p: PaddleEnv) =>
  p.env === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';

/** The transaction for one pack, and where its checkout opens. */
export async function createTransaction(
  p: PaddleEnv,
  input: { userId: string; pack: Pack },
  call: typeof fetch = fetch,
): Promise<string> {
  const res = await call(`${base(p)}/transactions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${p.apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      items: [
        {
          quantity: 1,
          price: {
            name: `${input.pack.credits} credits`,
            description: `cuttingfloor: ${input.pack.credits} credits`,
            unit_price: {
              amount: String(Math.round(input.pack.price * 100)),
              currency_code: 'USD',
            },
            // Tax on top, never inside: the subtotal is always the pack's price, which is what
            // the server checks before crediting (apps/hosted/src/paddle-credits.ts).
            tax_mode: 'external',
            product: { name: 'cuttingfloor credits', tax_category: 'standard' },
          },
        },
      ],
      currency_code: 'USD',
      custom_data: { user: input.userId, pack: input.pack.id },
    }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Paddle /transactions: ${res.status}`);
  const body = (await res.json()) as { data?: { checkout?: { url?: string | null } } };
  const url = body.data?.checkout?.url;
  if (!url) throw new Error('Paddle transaction: no checkout url (set the default payment link)');
  return url;
}
