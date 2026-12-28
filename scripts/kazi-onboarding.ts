// Pushes Kazi our onboarding set: the files every new Kazi account that came for cuttingfloor
// finds in its own files (ONBOARDING_FILES in packages/server/src/demo-clips.ts). The list is the
// whole set: a file left out stops going to new accounts (ones that have it keep it).
//
//   KAZI_CREDITS_URL=https://app.apifunnel.ai KAZI_CREDITS_KEY=… node scripts/kazi-onboarding.ts
//   node scripts/kazi-onboarding.ts --print   # the request body only, to send from elsewhere
//
// The key is cuttingfloor's Kazi partner key (the server's env). It prints Kazi's answer: each
// file created, updated or unchanged, and any removed.

import { ONBOARDING_FILES } from '../packages/server/src/demo-clips.ts';

const body = JSON.stringify({ version: 1, files: ONBOARDING_FILES });
if (process.argv.includes('--print')) {
  process.stdout.write(`${body}\n`);
  process.exit(0);
}
const base = (process.env.KAZI_CREDITS_URL ?? 'https://app.apifunnel.ai').replace(/\/$/, '');
const key = process.env.KAZI_CREDITS_KEY;
if (!key) throw new Error("Set KAZI_CREDITS_KEY to cuttingfloor's Kazi partner key");
const res = await fetch(`${base}/api/partner/onboarding/apply`, {
  method: 'POST',
  headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
  body,
});
process.stdout.write(`${res.status} ${await res.text()}\n`);
if (!res.ok) process.exit(1);
