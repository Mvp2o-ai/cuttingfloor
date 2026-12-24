import { withAuth } from '@workos-inc/authkit-nextjs';
import { paddleEnv } from '../../lib/paddle.ts';
import { PaddleCheckout } from './checkout.tsx';

// Paddle's default payment link: a transaction's checkout opens here (`?_ptxn=txn_…`), drawn by
// Paddle.js over the page. Paid, it goes on to /api/paddle/return; closed, back to the packs.

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Checkout — cuttingfloor', robots: { index: false } };

export default async function PayPage() {
  await withAuth({ ensureSignedIn: true });
  const paddle = paddleEnv();
  return (
    <main className="app" style={{ padding: '48px 16px', textAlign: 'center' }}>
      {paddle ? (
        <PaddleCheckout token={paddle.clientToken} sandbox={paddle.env === 'sandbox'} />
      ) : (
        <p>
          This checkout isn't available. <a href="/account#buy">Back to your account</a>
        </p>
      )}
    </main>
  );
}
