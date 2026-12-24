'use client';

import Script from 'next/script';
import { useRef } from 'react';

type PaddleEvent = { name?: string; data?: { transaction_id?: string } };
type PaddleJs = {
  Environment: { set(env: string): void };
  Initialize(options: { token: string; eventCallback(event: PaddleEvent): void }): void;
};

// Paddle.js opens the checkout of the transaction named by `_ptxn` in the address on its own once
// initialized; this only says where to go after it: on to the return when paid, back to the packs
// when closed unpaid.
export function PaddleCheckout({ token, sandbox }: { token: string; sandbox: boolean }) {
  const paid = useRef(false);
  const start = () => {
    const Paddle = (window as unknown as { Paddle?: PaddleJs }).Paddle;
    if (!Paddle) return;
    if (sandbox) Paddle.Environment.set('sandbox');
    Paddle.Initialize({
      token,
      eventCallback(event) {
        if (event.name === 'checkout.completed' && event.data?.transaction_id) {
          paid.current = true;
          window.location.assign(
            `/api/paddle/return?txn=${encodeURIComponent(event.data.transaction_id)}`,
          );
        } else if (event.name === 'checkout.closed' && !paid.current) {
          window.location.assign('/account#buy');
        }
      },
    });
  };
  return (
    <>
      <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" onLoad={start} />
      <p>Opening secure checkout…</p>
      <p>
        <a href="/account#buy">Back to your account</a>
      </p>
    </>
  );
}
