// The Atlas custom role of the render pool's MongoDB user, made from WORKER_COLLECTIONS
// (packages/jobs/src/pool.ts), so the role and the code can't drift. Prints the role's
// privileges as `atlas customDbRoles` takes them; run where the atlas CLI is signed in:
//
//   atlas customDbRoles create cuttingfloorWorker $(node scripts/worker-role.ts cuttingfloor)
//   atlas customDbRoles update cuttingfloorWorker $(node scripts/worker-role.ts cuttingfloor)
//
// (update replaces the role's privileges). The database defaults to cuttingfloor.

import { WORKER_COLLECTIONS } from '../packages/jobs/src/pool.ts';

const db = process.argv[2] ?? 'cuttingfloor';
const privileges = Object.entries(WORKER_COLLECTIONS).flatMap(([collection, actions]) =>
  actions.map((action) => `${action.toUpperCase()}@${db}.${collection}`),
);
process.stdout.write(`--privilege ${privileges.join(',')}\n`);
