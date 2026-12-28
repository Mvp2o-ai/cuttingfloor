import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { MongoRecords, Workspace } from '@cuttingfloor/core';
import { afterAll, describe, expect, it } from 'vitest';
import { Rights } from '../src/rights.ts';
import { MONGO_TEST_TIMEOUT_MS, mongoReachable, TEST_MONGODB_URI, testDatabase } from './mongo.ts';

// scripts/grant-role.ts, run as on the server: a grant lands where the server reads rights, its
// MongoDB when its environment says so, else the data root's files.

const run = promisify(execFile);
const script = new URL('../../../scripts/grant-role.ts', import.meta.url).pathname;
const USER = 'user_01M6X8KQGZQ3AE05W5K7PQ6HQT';
const temps: string[] = [];
afterAll(() => Promise.all(temps.map((d) => rm(d, { recursive: true, force: true }))));

async function grantRole(env: Record<string, string>, ...args: string[]) {
  const clean = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('CUTTINGFLOOR_')),
  );
  return (await run('node', [script, ...args], { env: { ...clean, ...env } })).stdout;
}

describe('scripts/grant-role.ts', () => {
  it('grants and revokes in the data root when the server keeps its records in files', async () => {
    const data = await mkdtemp(join(tmpdir(), 'cf-grant-'));
    temps.push(data);
    await grantRole({ CUTTINGFLOOR_DATA: data }, 'grant', USER, 'admin', 'test');
    const rights = new Rights(new Workspace(data));
    expect(await rights.roles(USER)).toEqual(['admin']);
    expect((await grantRole({ CUTTINGFLOOR_DATA: data }, 'revoke', USER, 'admin')).trim()).toBe(
      'revoked',
    );
    expect(await rights.roles(USER)).toEqual([]);
  });

  it(
    'grants in MongoDB when the server keeps its records there, and nothing in the data root',
    async (ctx) => {
      if (!(await mongoReachable())) return ctx.skip();
      const data = await mkdtemp(join(tmpdir(), 'cf-grant-'));
      temps.push(data);
      const db = testDatabase();
      const env = {
        CUTTINGFLOOR_DATA: data,
        CUTTINGFLOOR_RECORDS: 'mongo',
        CUTTINGFLOOR_MONGODB_URI: TEST_MONGODB_URI,
        CUTTINGFLOOR_MONGODB_DB: db,
      };
      const mongo = new MongoRecords({ uri: TEST_MONGODB_URI, db });
      try {
        await grantRole(env, 'grant', USER, 'admin', 'test');
        expect(await new Rights(new Workspace(data, { records: mongo })).roles(USER)).toEqual([
          'admin',
        ]);
        // The data root's own files hold no grant: the server would not see one there.
        expect(await new Rights(new Workspace(data)).roles(USER)).toEqual([]);
        expect((await grantRole(env, 'show', USER)).trim()).toBe('["admin"]');
      } finally {
        await (await mongo.database()).dropDatabase();
        await mongo.close();
      }
    },
    MONGO_TEST_TIMEOUT_MS,
  );
});
