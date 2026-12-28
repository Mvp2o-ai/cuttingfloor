// Grants or takes away a cuttingfloor role in the rights table (apps/hosted/src/rights.ts), on
// the server, inside the running container:
//
//   docker compose exec cuttingfloor node scripts/grant-role.ts grant <user_id> admin "<reason>"
//   docker compose exec cuttingfloor node scripts/grant-role.ts revoke <user_id> admin
//   docker compose exec cuttingfloor node scripts/grant-role.ts show <user_id>
//
// The user id is the WorkOS one (user_…). The rights are read and written where the server keeps
// its records (its own environment: MongoDB with CUTTINGFLOOR_RECORDS=mongo, else files under the
// data root), so a grant is the one the server sees.

import { userInfo } from 'node:os';
import { Rights, ROLES, type Role } from '../apps/hosted/src/rights.ts';
import { MongoRecords, Workspace } from '../packages/core/src/index.ts';
import { configFromEnv } from '../packages/server/src/index.ts';

const [action, user = '', role = 'admin', reason = ''] = process.argv.slice(2);
const config = configFromEnv();
const records = config.records
  ? new MongoRecords({ uri: config.records.uri, db: config.records.db })
  : undefined;
const ws = new Workspace(config.dataDir, records ? { records } : {});
const rights = new Rights(ws);
if (!ROLES.includes(role as Role)) {
  process.stderr.write(`role must be one of: ${ROLES.join(', ')}\n`);
  process.exit(1);
}
if (action === 'grant') {
  if (!reason) {
    process.stderr.write('say why: grant <user_id> <role> "<reason>"\n');
    process.exit(1);
  }
  const file = await rights.grant(user, role as Role, `script:${userInfo().username}`, reason);
  process.stdout.write(`${JSON.stringify(file, null, 2)}\n`);
} else if (action === 'revoke') {
  process.stdout.write(
    `${(await rights.revoke(user, role as Role)) ? 'revoked' : 'had no such role'}\n`,
  );
} else if (action === 'show') {
  process.stdout.write(`${JSON.stringify(await rights.roles(user))}\n`);
} else {
  process.stderr.write('usage: grant-role.ts grant|revoke|show <user_id> [role] [reason]\n');
  process.exit(1);
}
// The database connection would keep the process alive.
await records?.close();
