import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Kazi, KaziRefused } from '../src/kazi.ts';

// The video page calls to Kazi's partner API (contract v1): the method, path, key and body each
// sends, and a refusal (400) told apart from an outage.

const seen: Array<{ method: string; url: string; auth: string; body: unknown }> = [];
let server: Server;
let kazi: Kazi;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
    });
    req.on('end', () => {
      const parsed = body ? JSON.parse(body) : undefined;
      seen.push({
        method: req.method ?? '',
        url: req.url ?? '',
        auth: req.headers.authorization ?? '',
        body: parsed,
      });
      res.setHeader('content-type', 'application/json');
      if ((parsed as { recipients?: string[] })?.recipients?.includes('limit@example.com')) {
        res.writeHead(429).end(JSON.stringify({ error: 'Daily share limit reached' }));
        return;
      }
      if ((parsed as { recipients?: string[] })?.recipients?.includes('refused@example.com')) {
        res.writeHead(400).end(JSON.stringify({ error: 'not registered' }));
        return;
      }
      res.end(
        req.method === 'PUT'
          ? JSON.stringify({
              version: 1,
              page_url: 'https://k/v/cuttingfloor/j_1',
              status: 'created',
            })
          : JSON.stringify({
              version: 1,
              page_url: 'https://k/v/cuttingfloor/j_1',
              post_id: 'p',
              recipients: [],
              uploads: [],
            }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  kazi = new Kazi(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, 'secret-key');
});

afterAll(() => server.close());

describe('Kazi video pages', () => {
  it('registers with PUT and shares with POST, with the bearer key', async () => {
    const body = {
      source_url: 'https://cuttingfloor.ai/outputs/a/j_1/x.mp4?exp=1&sig=s',
      content_type: 'video/mp4',
      title: 'x.mp4',
      owner_email: 'a@example.com',
      release_url: 'https://cuttingfloor.ai/r/j_1',
    };
    expect(await kazi.registerVideo('j_1', body)).toMatchObject({ status: 'created' });
    await kazi.shareVideo('j_1', {
      recipients: ['b@example.com'],
      idempotency_key: 'k-0123456789',
      owner_email: 'a@example.com',
    });
    expect(seen.slice(-2)).toEqual([
      { method: 'PUT', url: '/api/partner/videos/j_1', auth: 'Bearer secret-key', body },
      {
        method: 'POST',
        url: '/api/partner/videos/j_1/shares',
        auth: 'Bearer secret-key',
        body: {
          recipients: ['b@example.com'],
          idempotency_key: 'k-0123456789',
          owner_email: 'a@example.com',
        },
      },
    ]);
  });

  it("passes on a limit Kazi reached, with Kazi's reason", async () => {
    const error = await kazi
      .shareVideo('j_1', {
        recipients: ['limit@example.com'],
        idempotency_key: 'k-0123456789',
        owner_email: 'a@example.com',
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KaziRefused);
    expect(error).toMatchObject({ status: 429, message: 'Daily share limit reached' });
  });

  it('tells a refusal apart, so it is not retried', async () => {
    await expect(
      kazi.shareVideo('j_1', {
        recipients: ['refused@example.com'],
        idempotency_key: 'k-0123456789',
        owner_email: 'a@example.com',
      }),
    ).rejects.toBeInstanceOf(KaziRefused);
  });
});
