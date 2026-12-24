import { packOf } from '@cuttingfloor/plans';
import { withAuth } from '@workos-inc/authkit-nextjs';
import { creditPayment } from '../../../lib/billing.ts';
import { paddleEnv, transactionClearing } from '../../../lib/paddle.ts';

// Back from Paddle's checkout with a transaction (`txn`): the server credits it now, read from
// Paddle, rather than when Paddle's webhook comes, and the account page says so. A payment still
// clearing (a local bank method) is credited by the webhook when it lands; the page says that.
export async function GET(request: Request) {
  const { user } = await withAuth();
  const url = new URL(request.url);
  if (!user) return Response.redirect(`${url.origin}/account`, 303);
  const txn = url.searchParams.get('txn') ?? '';
  if (!/^txn_[a-z0-9]{4,64}$/.test(txn)) return Response.redirect(`${url.origin}/account`, 303);
  const credited = await creditPayment(user.id, { paddle_transaction: txn });
  if (credited > 0) return Response.redirect(`${url.origin}/account?bought=${credited}`, 303);
  const paddle = paddleEnv();
  const clearing = paddle
    ? await transactionClearing(paddle, { userId: user.id, txn, packs: packOf })
    : 0;
  return Response.redirect(
    `${url.origin}/account${clearing > 0 ? `?bought=${clearing}&clearing=1` : ''}`,
    303,
  );
}
