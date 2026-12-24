import { packOf } from '@cuttingfloor/plans';
import { describe, expect, it } from 'vitest';
import {
  createTransaction,
  type PaddleEnv,
  paddleEnv,
  transactionClearing,
} from '../app/lib/paddle.ts';

// Buying a pack through Paddle: the transaction the site makes, and the checkout it opens.
// Paddle is answered at the fetch boundary.

const P: PaddleEnv = { apiKey: 'pdl_sdbx_apikey', clientToken: 'test_token', env: 'sandbox' };
const PACK = packOf('cf_credits_10');
if (!PACK) throw new Error('no pack');

function paddle(answer: Response) {
  const asked: Array<{ url: string; init: RequestInit }> = [];
  const call = (async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    return answer;
  }) as unknown as typeof fetch;
  return { asked, call };
}

describe('Paddle checkout', () => {
  it('makes a transaction for the pack at its USD price, named for the account and pack, and answers its checkout', async () => {
    const s = paddle(
      Response.json({
        data: {
          id: 'txn_01abc',
          checkout: { url: 'https://cuttingfloor.ai/account/pay?_ptxn=txn_01abc' },
        },
      }),
    );
    expect(await createTransaction(P, { userId: 'user_1', pack: PACK }, s.call)).toBe(
      'https://cuttingfloor.ai/account/pay?_ptxn=txn_01abc',
    );
    expect(s.asked[0]?.url).toBe('https://sandbox-api.paddle.com/transactions');
    expect(new Headers(s.asked[0]?.init.headers).get('authorization')).toBe(
      'Bearer pdl_sdbx_apikey',
    );
    const body = JSON.parse(String(s.asked[0]?.init.body));
    expect(body.custom_data).toEqual({ user: 'user_1', pack: 'cf_credits_10' });
    expect(body.currency_code).toBe('USD');
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      quantity: 1,
      price: { unit_price: { amount: '1000', currency_code: 'USD' }, tax_mode: 'external' },
    });
    // The key goes only in the authorization header.
    expect(String(s.asked[0]?.init.body)).not.toContain(P.apiKey);
  });

  it('fails rather than send the person nowhere: a refusal, or no checkout url', async () => {
    await expect(
      createTransaction(
        P,
        { userId: 'u', pack: PACK },
        paddle(new Response('', { status: 403 })).call,
      ),
    ).rejects.toThrow('Paddle /transactions: 403');
    await expect(
      createTransaction(
        P,
        { userId: 'u', pack: PACK },
        paddle(Response.json({ data: { id: 'txn_1', checkout: { url: null } } })).call,
      ),
    ).rejects.toThrow('no checkout url');
  });

  it('says a payment is still clearing only for the account’s own unpaid pack', async () => {
    const answer = (status: string, user = 'user_1', pack = 'cf_credits_10') =>
      paddle(Response.json({ data: { id: 'txn_01abc', status, custom_data: { user, pack } } }))
        .call;
    const ask = (call: typeof fetch) =>
      transactionClearing(P, { userId: 'user_1', txn: 'txn_01abc', packs: packOf }, call);
    expect(await ask(answer('billed'))).toBe(PACK.credits);
    expect(await ask(answer('ready'))).toBe(PACK.credits);
    expect(await ask(answer('paid'))).toBe(0);
    expect(await ask(answer('completed'))).toBe(0);
    expect(await ask(answer('billed', 'user_2'))).toBe(0);
    expect(await ask(answer('billed', 'user_1', 'nope'))).toBe(0);
    expect(await ask(paddle(new Response('', { status: 404 })).call)).toBe(0);
  });

  it('uses the live API unless told sandbox', async () => {
    const s = paddle(Response.json({ data: { checkout: { url: 'https://x.test/?_ptxn=t' } } }));
    await createTransaction({ ...P, env: 'live' }, { userId: 'u', pack: PACK }, s.call);
    expect(s.asked[0]?.url).toBe('https://api.paddle.com/transactions');
  });

  it('is set up only with both the API key and the client token', () => {
    expect(paddleEnv({})).toBeUndefined();
    expect(paddleEnv({ PADDLE_API_KEY: 'a' })).toBeUndefined();
    expect(paddleEnv({ PADDLE_API_KEY: 'a', PADDLE_CLIENT_TOKEN: 'b' })?.env).toBe('live');
    expect(
      paddleEnv({ PADDLE_API_KEY: 'a', PADDLE_CLIENT_TOKEN: 'b', PADDLE_ENV: 'sandbox' })?.env,
    ).toBe('sandbox');
  });
});
