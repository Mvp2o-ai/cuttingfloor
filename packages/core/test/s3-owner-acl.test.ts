import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FsBlobStore,
  FsRecords,
  probeKey,
  S3_BLOB_KEYS,
  S3_KEY_PREFIXES,
  S3BlobStore,
} from '../src/index.ts';

// A bucket answers each request as asked; the test reads what the store sent.
const tidy: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const step of tidy.splice(0).reverse()) await step();
});

async function bucket(): Promise<{ endpoint: string; seen: IncomingMessage[] }> {
  const seen: IncomingMessage[] = [];
  const server: Server = createServer((req, res) => {
    seen.push(req);
    req.resume();
    req.on('end', () => {
      // The second put of the probe is conditional: taken.
      if (req.method === 'PUT' && req.headers['if-none-match'] === '*') {
        res.writeHead(412).end('<Error><Code>PreconditionFailed</Code></Error>');
        return;
      }
      res.writeHead(req.method === 'DELETE' ? 204 : 200, { etag: '"e"' }).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  tidy.push(() => new Promise((r) => server.close(() => r())));
  return { endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen };
}

describe('the S3 store and the bucket owner', () => {
  it("hands the bucket's owner full control of every object it writes", async () => {
    const { endpoint, seen } = await bucket();
    const dir = await mkdtemp(join(tmpdir(), 'cf-s3-acl-'));
    tidy.push(() => rm(dir, { recursive: true, force: true }));
    const store = new S3BlobStore({
      endpoint,
      region: 'fsn1',
      bucket: 'b',
      accessKeyId: 'id',
      secretAccessKey: 'secret',
      pathStyle: true,
      records: new FsRecords(join(dir, 'records')),
      local: new FsBlobStore(join(dir, 'local')),
    });
    // The probe: two puts and a delete.
    await store.conditionalWrites();
    const puts = seen.filter((r) => r.method === 'PUT');
    expect(puts).toHaveLength(2);
    for (const put of puts) expect(put.headers['x-amz-acl']).toBe('bucket-owner-full-control');
    expect(seen.find((r) => r.method === 'DELETE')?.headers['x-amz-acl']).toBeUndefined();
  });

  it('keeps every key under a prefix S3_KEY_PREFIXES names (the worker key is let in on those)', () => {
    const owner = 'user_01ABCDEFGHJKMNPQRSTVWXYZ42';
    const keys = [
      S3_BLOB_KEYS.media(owner, 'm_1', 'a.mp4'),
      S3_BLOB_KEYS.derived(owner, 'm_1', 'x', 'y'),
      S3_BLOB_KEYS.output(owner, 'j_1', 'a.mp4'),
      `${S3_BLOB_KEYS.outputs(owner)}/`,
      S3_BLOB_KEYS.upload(owner, 'u_1', 'a.mp4'),
      S3_BLOB_KEYS.uploads(owner),
      S3_BLOB_KEYS.owner(owner),
      probeKey(),
    ];
    for (const key of keys)
      expect(
        S3_KEY_PREFIXES.some((p) => key.startsWith(p)),
        key,
      ).toBe(true);
    // cache/… never goes to the bucket.
    expect(S3_KEY_PREFIXES.some((p) => S3_BLOB_KEYS.cache('frames').startsWith(p))).toBe(false);
  });
});
