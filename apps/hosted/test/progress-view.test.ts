// The page functions below run in the browser.
/// <reference lib="dom" />
import { execFile } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { Runtime } from '@cuttingfloor/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Browser, Frame, Page } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpServer } from '../src/http.ts';

// The progress meter (ui://cuttingfloor/progress) in a real browser, in a sandboxed frame under a
// small MCP Apps host that has put it beside the chat, against the real server: each
// progress.set moves it, and it asks to go back inline by itself at 100 and when it goes stale,
// but not once the user has placed it.

const exec = promisify(execFile);
const chrome = process.env.CHROME_PATH ?? '/usr/bin/chromium';
const browserFound = await exec(chrome, ['--version']).then(
  () => true,
  () => false,
);
if (!browserFound && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but Chromium is missing');
}

type Rec = Record<string, unknown>;

/** The host: the view in a sandboxed frame, opened beside the chat (fullscreen). */
const HOST_PAGE = `<!doctype html><html><body style="margin:0;background:#111"><iframe id="v" sandbox="allow-scripts" style="width:100%;height:300px;border:0"></iframe>
<script>
const f = document.getElementById('v');
window.MODE = 'fullscreen';
window.ASKED = [];
window.addEventListener('message', async (e) => {
  if (e.source !== f.contentWindow) return;
  const m = e.data;
  const reply = (result) => f.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result }, '*');
  if (m.method === 'ui/initialize') return reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'test-host', version: '0' }, hostCapabilities: {}, hostContext: { theme: 'dark', displayMode: 'fullscreen', availableDisplayModes: ['inline', 'fullscreen'] } });
  if (m.method === 'ui/notifications/initialized') return f.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: window.RESULT }, '*');
  if (m.method === 'ui/request-display-mode') { window.MODE = m.params.mode; window.ASKED.push(m.params.mode); return reply({ mode: m.params.mode }); }
  if (m.id !== undefined) reply({});
});
</script></body></html>`;

describe.skipIf(!browserFound)('the progress meter', () => {
  let runtime: Runtime;
  let http: Server;
  let client: Client;
  let browser: Browser;
  let base: string;

  async function call(name: string, args: Rec): Promise<Rec> {
    const r = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      structuredContent?: Rec;
      content: unknown;
    };
    if (r.isError) throw new Error(`${name}: ${JSON.stringify(r.content)}`);
    return r.structuredContent ?? {};
  }

  beforeAll(async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cf-progress-view-'));
    runtime = new Runtime({
      dataDir: join(dir, 'data'),
      mode: 'local',
      publicUrl: 'http://127.0.0.1:0',
      mediaRoots: [],
      exportsDir: join(dir, 'exports'),
      maxJobs: 2,
      outputUrlTtlMs: 3_600_000,
      maxDownloadBytes: 1024 ** 3,
      allowPrivateUrls: true,
      inlineMaxBytes: 1024,
      motionUrl: null,
    });
    await runtime.start({ sweep: false });
    http = createHttpServer({ runtime, credentials: new LocalCredentialStore({}, false) });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    (runtime.config as { publicUrl: string }).publicUrl = base;
    client = new Client({ name: 'progress-view', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    const { default: puppeteer } = await import('puppeteer-core');
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ['--no-sandbox'],
    });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await client?.close();
    http?.close();
  });

  async function open(result: Rec): Promise<{ page: Page; view: Frame }> {
    const res = (await client.readResource({ uri: 'ui://cuttingfloor/progress' })).contents[0] as {
      text: string;
      _meta?: { ui?: Rec };
    };
    // Hosts open it beside the chat from this.
    expect(res._meta?.ui?.preferredDisplayMode).toBe('fullscreen');
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e instanceof Error ? e.message : String(e)));
    await page.goto(`${base}/healthz`);
    await page.setContent(HOST_PAGE);
    await page.evaluate(
      (r, h) => {
        Object.assign(window, { RESULT: r });
        (document.getElementById('v') as HTMLIFrameElement).srcdoc = h;
      },
      { content: [], structuredContent: result },
      res.text,
    );
    const view = await new Promise<Frame>((resolve) => {
      const find = () => page.frames().find((f) => f !== page.mainFrame());
      const f = find();
      if (f) resolve(f);
      else page.once('frameattached', () => resolve(find() as Frame));
    });
    await view.waitForFunction(() => document.readyState === 'complete');
    expect(errors).toEqual([]);
    return { page, view };
  }

  const text = (view: Frame, id: string) =>
    view.evaluate((i) => document.getElementById(i)?.textContent ?? '', id);

  it('moves with each update and goes back inline by itself at 100', async () => {
    const start = await call('progress.start', {
      title: 'Your song',
      message: 'Laying drums',
      percent: 5,
    });
    const { page, view } = await open(start);
    await view.waitForFunction(() => document.getElementById('pct')?.textContent === '5%');
    expect(await text(view, 'title')).toBe('Your song');
    expect(await page.evaluate(() => (window as unknown as { MODE: string }).MODE)).toBe(
      'fullscreen',
    );

    await call('progress.set', {
      progress_id: start.progress_id,
      message: 'Adding bass',
      percent: 60,
    });
    await view.waitForFunction(() => document.getElementById('pct')?.textContent === '60%', {
      timeout: 5000,
    });
    expect(await text(view, 'msg')).toBe('Adding bass');
    // Still running: it keeps its place.
    expect(await page.evaluate(() => (window as unknown as { ASKED: string[] }).ASKED)).toEqual([]);

    await call('progress.set', { progress_id: start.progress_id, message: 'Mixed', percent: 100 });
    await view.waitForFunction(
      () => document.getElementById('msg')?.textContent === 'Done: Mixed',
      { timeout: 5000 },
    );
    await page.waitForFunction(() => (window as unknown as { MODE: string }).MODE === 'inline');
    await page.close();
  });

  it('goes back inline by itself once no update has come for a while', async () => {
    const start = await call('progress.start', { message: 'Cutting', percent: 80 });
    const { page, view } = await open(start);
    await view.waitForFunction(() => document.getElementById('pct')?.textContent === '80%');
    expect(await page.evaluate(() => (window as unknown as { MODE: string }).MODE)).toBe(
      'fullscreen',
    );
    // The last update, as if it came four minutes ago (the stale rule is three).
    await view.evaluate(() => {
      (window as unknown as { cfProgress: { S: { seenAt: number } } }).cfProgress.S.seenAt -=
        4 * 60_000;
    });
    await page.waitForFunction(() => (window as unknown as { MODE: string }).MODE === 'inline', {
      timeout: 5000,
    });
    expect(await text(view, 'when')).toMatch(/^no update for \d+ min$/);
    await page.close();
  });

  it('stays where the user put it', async () => {
    const start = await call('progress.start', { message: 'Grading', percent: 30 });
    const { page, view } = await open(start);
    await view.waitForFunction(() => document.getElementById('pct')?.textContent === '30%');
    // The user sends it back to the chat, then brings it beside the chat again.
    await view.click('#pin');
    await page.waitForFunction(() => (window as unknown as { MODE: string }).MODE === 'inline');
    await view.click('#pin');
    await page.waitForFunction(() => (window as unknown as { MODE: string }).MODE === 'fullscreen');
    await call('progress.set', {
      progress_id: start.progress_id,
      message: 'Done grading',
      percent: 100,
    });
    await view.waitForFunction(
      () => document.getElementById('msg')?.textContent === 'Done: Done grading',
      { timeout: 5000 },
    );
    // Asked only what the user asked for.
    expect(await page.evaluate(() => (window as unknown as { ASKED: string[] }).ASKED)).toEqual([
      'inline',
      'fullscreen',
    ]);
    await page.close();
  });
});
