import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AgentRunnerFailed } from '@cuttingfloor/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Kazi } from '../src/kazi.ts';

// An agent task on Kazi's partner runs (contract v1), as the Kazi client runs it for the core's
// AgentRuns: started with the task as Kazi names it, waited for, cancelled on abort, and a run
// that never started told apart from one that failed.

const seen: Array<{ method: string; url: string; auth: string; body: unknown }> = [];
/** How each run answers its checks, in order, by the task's ref. */
const scripts: Record<string, Array<Record<string, unknown>>> = {
  ok: [{ status: 'running' }, { status: 'done', result: { verdict: 'accepted' } }],
  fails: [{ status: 'failed', error: { code: 'output_schema_unmet', message: 'no answer' } }],
  slow: Array.from({ length: 50 }, () => ({ status: 'running' })),
  timeout: [{ status: 'failed', error: { code: 'quiet_timeout', message: 'no progress' } }],
  outage: [{ status: 'failed', error: { code: 'infra_error', message: 'provider down' } }],
};
let server: Server;
let kazi: Kazi;

beforeAll(async () => {
  const runs = new Map<string, Array<Record<string, unknown>>>();
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
    });
    req.on('end', () => {
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : undefined;
      seen.push({
        method: req.method ?? '',
        url: req.url ?? '',
        auth: req.headers.authorization ?? '',
        body,
      });
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && req.url === '/api/partner/runs') {
        if (body?.ref === 'down') return void res.writeHead(503).end('{}');
        const id = `sa_${String(body?.ref)}`;
        runs.set(id, [...(scripts[String(body?.ref)] ?? [])]);
        return void res.writeHead(202).end(JSON.stringify({ run_id: id, status: 'queued' }));
      }
      const id = /\/api\/partner\/runs\/([^/?]+)/.exec(req.url ?? '')?.[1] ?? '';
      if (req.url?.endsWith('/cancel'))
        return void res.end(JSON.stringify({ run_id: id, status: 'cancelled' }));
      const next = runs.get(id)?.shift() ?? { status: 'running' };
      res.end(JSON.stringify({ run_id: id, error: null, result: null, ...next }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  kazi = new Kazi(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, 'secret-key');
});

afterAll(() => server.close());

const task = (ref: string) => ({
  prompt: 'Judge it.',
  material: [{ name: 'skill', text: 'a draft' }],
  schema: { type: 'object' },
  ref,
});

describe('agent runs on Kazi', () => {
  it('starts the task as a partner run and waits for its answer', async () => {
    const answer = await kazi.agentRuns().run(task('ok'), new AbortController().signal);
    expect(answer).toEqual({ verdict: 'accepted' });
    const start = seen.find((s) => s.method === 'POST' && s.url === '/api/partner/runs');
    expect(start?.auth).toBe('Bearer secret-key');
    expect(start?.body).toEqual({
      instructions: 'Judge it.',
      material: [{ name: 'skill', text: 'a draft' }],
      output_schema: { type: 'object' },
      max_minutes: 10,
      ref: 'ok',
    });
    expect(seen.some((s) => s.url.startsWith('/api/partner/runs/sa_ok?wait='))).toBe(true);
  });

  it("throws Kazi's reason for a run that failed", async () => {
    await expect(kazi.agentRuns().run(task('fails'), new AbortController().signal)).rejects.toThrow(
      'no answer',
    );
  });

  it('says a task that could not start never ran', async () => {
    await expect(
      kazi.agentRuns().run(task('down'), new AbortController().signal),
    ).rejects.toBeInstanceOf(AgentRunnerFailed);
  });

  it("says a run Kazi timed out failed on Kazi's side, and one without an answer did not", async () => {
    for (const ref of ['timeout', 'outage'])
      await expect(
        kazi.agentRuns().run(task(ref), new AbortController().signal),
      ).rejects.toBeInstanceOf(AgentRunnerFailed);
    await expect(
      kazi.agentRuns().run(task('fails'), new AbortController().signal),
    ).rejects.not.toBeInstanceOf(AgentRunnerFailed);
  });

  it('cancels the run when the wait is aborted', async () => {
    const abort = new AbortController();
    const running = kazi.agentRuns().run(task('slow'), abort.signal);
    await new Promise((r) => setTimeout(r, 50));
    abort.abort();
    await expect(running).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 50));
    expect(
      seen.some((s) => s.method === 'POST' && s.url === '/api/partner/runs/sa_slow/cancel'),
    ).toBe(true);
  });
});
