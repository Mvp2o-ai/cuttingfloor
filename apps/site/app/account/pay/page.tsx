import { paddleEnv } from '../../lib/paddle.ts';
import { PaddleCheckout } from './checkout.tsx';

// Paddle's default payment link: a transaction's checkout opens here (`?_ptxn=txn_…`), drawn by
// Paddle.js over the page. Paid, it goes on to /api/paddle/return; closed, back to the packs.
// No sign-in here: the transaction already names its account (custom_data), Paddle's domain review
// opens this page signed out, and the proxy has no session for it (the return route does).

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Checkout — cuttingfloor', robots: { index: false } };

export default function PayPage() {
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
