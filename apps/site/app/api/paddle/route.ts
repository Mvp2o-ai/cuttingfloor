import { withAuth } from '@workos-inc/authkit-nextjs';
import { packFor } from '../../lib/billing.ts';
import { createTransaction, paddleEnv } from '../../lib/paddle.ts';

// Buy a credit pack through Paddle (PayPal, UPI and local methods): a transaction for the pack,
// then its checkout, which Paddle.js opens on /pay. Paid, it comes back to /api/paddle/return.
export async function POST(request: Request) {
  const { user } = await withAuth();
  const origin = new URL(request.url).origin;
  const paddle = paddleEnv();
  if (!user || !paddle) return Response.redirect(`${origin}/account`, 303);
  const form = await request.formData();
  const pack = packFor(String(form.get('pack') ?? ''));
  const checkout = await createTransaction(paddle, { userId: user.id, pack });
  return Response.redirect(checkout, 303);
}
