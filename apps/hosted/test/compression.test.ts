import { mkdtemp } from 'node:fs/promises';
import {
  createServer as createNodeServer,
  type IncomingMessage,
  request,
  type Server,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGunzip, gunzipSync } from 'node:zlib';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { Runtime } from '@cuttingfloor/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpServer, sendResponse } from '../src/http.ts';

let runtime: Runtime;
const servers: Server[] = [];

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cf-gzip-'));
  runtime = new Runtime({
    dataDir: join(dir, 'data'),
    mode: 'hosted',
    publicUrl: 'http://127.0.0.1:0',
    mediaRoots: [],
    exportsDir: null,
    maxJobs: 1,
    outputUrlTtlMs: 60_000,
    maxDownloadBytes: 1024,
    allowPrivateUrls: false,
    inlineMaxBytes: 1024,
    motionUrl: null,
  });
  await runtime.start({ sweep: false });
});

afterAll(async () => {
  for (const s of servers) s.close();
  await runtime.stop();
});

async function listen(server: Server): Promise<number> {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return (server.address() as AddressInfo).port;
}

/** A POST whose body comes back as sent on the wire (node:http decodes nothing). */
function post(
  port: number,
  body: unknown,
  headers: Record<string, string>,
): Promise<{ res: IncomingMessage; raw: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { port, host: '127.0.0.1', path: '/mcp', method: 'POST', headers },
      (res) => {
        const parts: Buffer[] = [];
        res.on('data', (d: Buffer) => parts.push(d));
        res.on('end', () => resolve({ res, raw: Buffer.concat(parts) }));
      },
    );
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

describe('compressed event streams', () => {
  it("gzips a 2025 client's tools/list event stream when it takes gzip, and only then", async () => {
    const port = await listen(
      createHttpServer({ runtime, credentials: new LocalCredentialStore({}, false) }),
    );
    const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
    };
    const plain = await post(port, list, headers);
    expect(plain.res.headers['content-type']).toBe('text/event-stream');
    expect(plain.res.headers['content-encoding']).toBeUndefined();

    const zipped = await post(port, list, { ...headers, 'accept-encoding': 'br, gzip, deflate' });
    expect(zipped.res.headers['content-type']).toBe('text/event-stream');
    expect(zipped.res.headers['content-encoding']).toBe('gzip');
    expect(zipped.res.headers.vary).toContain('Accept-Encoding');
    const decoded = gunzipSync(zipped.raw).toString();
    const tools = (text: string) =>
      (
        JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? '') as {
          result: { tools: { name: string }[] };
        }
      ).result.tools;
    // The same list, a fraction of the bytes.
    expect(tools(decoded).length).toBeGreaterThan(50);
    expect(tools(decoded)).toEqual(tools(plain.raw.toString()));
    expect(zipped.raw.length).toBeLessThan(plain.raw.length / 4);

    // gzip refused with q=0: sent as it is.
    const refused = await post(port, list, { ...headers, 'accept-encoding': 'gzip;q=0, br' });
    expect(refused.res.headers['content-encoding']).toBeUndefined();
  });

  it('delivers each event of a gzipped stream while the stream is still open', async () => {
    let close: () => void = () => {};
    let closed = false;
    const port = await listen(
      createNodeServer((req, res) => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('event: message\ndata: {"n":1}\n\n'));
            close = () => {
              closed = true;
              controller.enqueue(new TextEncoder().encode('event: message\ndata: {"n":2}\n\n'));
              controller.close();
            };
          },
        });
        void sendResponse(
          res,
          new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
          req.headers['accept-encoding'],
        );
      }),
    );
    const events: { text: string; streamOpen: boolean }[] = [];
    const ended = new Promise<void>((resolve, reject) => {
      const req = request(
        {
          port,
          host: '127.0.0.1',
          path: '/',
          method: 'POST',
          headers: { 'accept-encoding': 'gzip' },
        },
        (res) => {
          expect(res.headers['content-encoding']).toBe('gzip');
          const gunzip = res.pipe(createGunzip());
          gunzip.on('data', (d: Buffer) => {
            events.push({ text: d.toString(), streamOpen: !closed });
            // Only once the first event has arrived, decoded, does the stream go on and end.
            if (!closed) close();
          });
          gunzip.on('end', resolve);
          gunzip.on('error', reject);
        },
      );
      req.on('error', reject);
      req.end();
    });
    await ended;
    expect(events[0]).toEqual({ text: 'event: message\ndata: {"n":1}\n\n', streamOpen: true });
    expect(events.map((e) => e.text).join('')).toContain('data: {"n":2}');
  });
});
