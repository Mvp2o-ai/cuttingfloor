import { withAuth } from '@workos-inc/authkit-nextjs';
import { creditPayment } from '../../../lib/billing.ts';

// Back from Paddle's checkout with a paid transaction (`txn`): the server credits it now, read
// from Paddle, rather than when Paddle's webhook comes, and the account page says so.
export async function GET(request: Request) {
  const { user } = await withAuth();
  const url = new URL(request.url);
  if (!user) return Response.redirect(`${url.origin}/account`, 303);
  const txn = url.searchParams.get('txn') ?? '';
  const credited = /^txn_[a-z0-9]{4,64}$/.test(txn)
    ? await creditPayment(user.id, { paddle_transaction: txn })
    : 0;
  return Response.redirect(
    `${url.origin}/account${credited > 0 ? `?bought=${credited}` : ''}`,
    303,
  );
}
