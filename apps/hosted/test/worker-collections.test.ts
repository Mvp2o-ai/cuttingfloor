import { definedCollections } from '@cuttingfloor/core';
import { WORKER_COLLECTIONS } from '@cuttingfloor/jobs';
import { describe, expect, it } from 'vitest';
// Every module that defines collections, as the API and worker processes load them.
import '../src/http.ts';
import '../src/apps-seen.ts';
import '../src/keys.ts';
import '../src/ledger.ts';
import '../src/lifecycle.ts';
import '../src/pool/scaler.ts';
import '../src/rights.ts';
import '../src/sequence.ts';

// The render pool's MongoDB user may use WORKER_COLLECTIONS only (its Atlas role is made from
// them, scripts/worker-role.ts). Each collection is decided one way or the other here, so a new
// one is either given to nodes on purpose or kept from them.
const NOT_WORKER = [
  // Accounts, credits, rights and mail.
  'account_apps',
  'email_log',
  'email_slots',
  'email_suppressions',
  'email_unsubscribed',
  'ledger_spent',
  'notices',
  'partners',
  'rights',
  // Releases, shares and counts kept on API nodes.
  'downloads',
  'export_releases',
  'funnel',
  'kazi_handoffs',
  'kazi_review_copies',
  'usage',
  // Calls only API nodes take: uploads, takes, live links, skills and support.
  'live_links',
  'record_sessions',
  'record_takes',
  'skill_contributions',
  'skill_rounds',
  'support_messages',
  'uploads',
  // The scaler's own.
  'pool_alerts',
];

describe('the render pool worker role', () => {
  const names = [...new Set(definedCollections().map((c) => c.name))].sort();

  it('decides every collection: a worker one, or one kept from nodes', () => {
    const undecided = names.filter((n) => !(n in WORKER_COLLECTIONS) && !NOT_WORKER.includes(n));
    expect(undecided).toEqual([]);
    expect(Object.keys(WORKER_COLLECTIONS).filter((n) => NOT_WORKER.includes(n))).toEqual([]);
  });

  it('names only collections that exist', () => {
    expect(Object.keys(WORKER_COLLECTIONS).filter((n) => !names.includes(n))).toEqual([]);
    expect(NOT_WORKER.filter((n) => !names.includes(n))).toEqual([]);
  });
});
