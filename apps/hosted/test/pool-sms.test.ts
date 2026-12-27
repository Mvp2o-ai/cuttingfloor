import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { smsAlerts } from '../src/pool/sms.ts';

// The pool's alert texts against a fake Twilio Messages API over HTTP.

let http: Server;
let base: string;
let got: Array<{ path: string; auth: string; type: string; form: URLSearchParams }>;
let status: number;

beforeEach(async () => {
  got = [];
  status = 201;
  http = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    got.push({
      path: req.url ?? '',
      auth: req.headers.authorization ?? '',
      type: req.headers['content-type'] ?? '',
      form: new URLSearchParams(Buffer.concat(chunks).toString()),
    });
    res.writeHead(status, { 'content-type': 'application/json' }).end('{"sid":"SM1"}');
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}/2010-04-01`;
});

afterEach(async () => {
  await new Promise((r) => http.close(r));
});

const env = {
  TWILIO_ACCOUNT_SID: 'AC123',
  TWILIO_AUTH_TOKEN: 'secret-token',
  TWILIO_MESSAGING_FROM: '+15550001111',
  CUTTINGFLOOR_ALERT_SMS_TO: '+15552223333',
};

describe('pool alert texts', () => {
  it('posts one line to Twilio with basic auth, from and to the configured numbers', async () => {
    const send = smsAlerts(env, base);
    await send?.({
      subject: "Render servers: 50% of today's hours used",
      lines: ['18 of 36 node-hours are used today (UTC).', 'more'],
    });
    expect(got).toHaveLength(1);
    const [req] = got;
    expect(req?.path).toBe('/2010-04-01/Accounts/AC123/Messages.json');
    expect(req?.auth).toBe(`Basic ${Buffer.from('AC123:secret-token').toString('base64')}`);
    expect(req?.type).toBe('application/x-www-form-urlencoded');
    expect(req?.form.get('From')).toBe('+15550001111');
    expect(req?.form.get('To')).toBe('+15552223333');
    expect(req?.form.get('Body')).toBe(
      "cuttingfloor render pool: Render servers: 50% of today's hours used. 18 of 36 node-hours are used today (UTC).",
    );
  });

  it('keeps a long alert to 300 characters', async () => {
    await smsAlerts(env, base)?.({ subject: 's', lines: ['x'.repeat(1000)] });
    expect(got[0]?.form.get('Body')?.length).toBe(300);
  });

  it('throws on a refusal (the scaler logs it), and is off without all four settings', async () => {
    status = 401;
    await expect(smsAlerts(env, base)?.({ subject: 's', lines: [] })).rejects.toThrow(/Twilio 401/);
    for (const name of Object.keys(env))
      expect(smsAlerts({ ...env, [name]: '' }, base)).toBeUndefined();
  });
});
