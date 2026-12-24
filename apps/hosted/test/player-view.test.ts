/// <reference lib="dom" />
// The page functions below run in the browser.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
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

// The player view (ui://cuttingfloor/player) on a media.get result, in a real browser, under a
// small MCP Apps host that records what the view tells the agent.

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
// Docker has Chromium at /usr/bin/chromium; elsewhere CHROME_PATH names a Chrome to use.
const chrome = process.env.CHROME_PATH ?? '/usr/bin/chromium';
const browserFound = await exec(chrome, ['--version']).then(
  () => true,
  () => false,
);
if ((!ffmpeg || !browserFound) && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but ffmpeg or Chromium is missing');
}

type Rec = Record<string, unknown>;
type Ctx = { content: Array<{ text: string }>; structuredContent: Rec };

const HOST_PAGE = `<!doctype html><html><body style="margin:0"><iframe id="v" sandbox="allow-scripts" style="width:900px;height:700px;border:0"></iframe>
<script>
window.__ctx = []; window.__msgs = [];
const f = document.getElementById('v');
window.addEventListener('message', async (e) => {
  if (e.source !== f.contentWindow) return;
  const m = e.data;
  const reply = (result) => f.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result }, '*');
  if (m.method === 'ui/initialize') return reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'test-host', version: '0' }, hostCapabilities: window.CAPS, hostContext: { theme: 'dark', displayMode: 'inline', availableDisplayModes: ['inline'], toolInfo: { tool: { name: 'media.get' } } } });
  if (m.method === 'ui/notifications/initialized') {
    f.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: window.RESULT }, '*');
    return;
  }
  if (m.method === 'tools/call') return reply(await window.mcpCall(m.params.name, m.params.arguments));
  if (m.method === 'ui/update-model-context') { window.__ctx.push(m.params); return reply({}); }
  if (m.method === 'ui/message') { window.__msgs.push(m.params); return reply({}); }
  if (m.id !== undefined) reply({});
});
</script></body></html>`;

describe.skipIf(!ffmpeg || !browserFound)('player view', () => {
  let runtime: Runtime;
  let http: Server;
  let client: Client;
  let browser: Browser;
  let playerHtml: string;
  let mediaId: string;
  let got: Rec;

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
    const dir = await mkdtemp(join(tmpdir(), 'cf-player-'));
    const mediaDir = join(dir, 'media');
    await mkdir(mediaDir, { recursive: true });
    await exec('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=320x180:r=25:d=10',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      join(mediaDir, 'v.mp4'),
    ]);
    runtime = new Runtime({
      dataDir: join(dir, 'data'),
      mode: 'local',
      publicUrl: 'http://127.0.0.1:0',
      mediaRoots: [mediaDir],
      exportsDir: join(dir, 'exports'),
      maxJobs: 2,
      outputUrlTtlMs: 3_600_000,
      maxDownloadBytes: 1024 ** 3,
      allowPrivateUrls: true,
      inlineMaxBytes: 32 * 1024 ** 2,
      motionUrl: null,
    });
    await runtime.start({ sweep: false });
    http = createHttpServer({ runtime, credentials: new LocalCredentialStore({}, false) });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    (runtime.config as { publicUrl: string }).publicUrl = base;
    client = new Client({ name: 'player-view', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));

    const imported = await call('media.import', { source: { path: join(mediaDir, 'v.mp4') } });
    mediaId = String(imported.media_id);
    for (const until = Date.now() + 60_000; Date.now() < until; ) {
      got = await call('media.get', { media_id: mediaId });
      if (got.url && got.status !== 'importing') break;
      await new Promise((r) => setTimeout(r, 250));
    }
    playerHtml = (
      (await client.readResource({ uri: 'ui://cuttingfloor/player' })).contents[0] as {
        text: string;
      }
    ).text;
    const { default: puppeteer } = await import('puppeteer-core');
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    });
  }, 120_000);

  // A host page served from an origin of its own, for a view frame that keeps browser storage.
  let hostServer: Server;
  let hostUrl: string;

  afterAll(async () => {
    hostServer?.close();
    await browser?.close();
    await client?.close();
    http?.close();
  });

  async function open(
    caps: Rec,
    sameOrigin = false,
    result: Rec = { content: [], structuredContent: got },
    /** Waits for the video to load; false for a view with none (a skill's review). */
    video = true,
  ): Promise<{ page: Page; view: Frame }> {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e instanceof Error ? e.message : String(e)));
    await page.exposeFunction('mcpCall', (name: string, args: Rec) =>
      client.callTool({ name, arguments: args }),
    );
    if (sameOrigin) {
      if (!hostServer) {
        hostServer = createServer((_, res) => {
          res.setHeader('content-type', 'text/html');
          res.end(
            HOST_PAGE.replace(
              'sandbox="allow-scripts"',
              'sandbox="allow-scripts allow-same-origin"',
            ),
          );
        });
        await new Promise<void>((r) => hostServer.listen(0, '127.0.0.1', r));
        hostUrl = `http://127.0.0.1:${(hostServer.address() as AddressInfo).port}/`;
      }
      await page.goto(hostUrl);
    } else await page.setContent(HOST_PAGE);
    await page.evaluate(
      (c, result, html) => {
        Object.assign(window, { CAPS: c, RESULT: result });
        (document.getElementById('v') as HTMLIFrameElement).srcdoc = html;
      },
      caps,
      result,
      playerHtml,
    );
    const view = await new Promise<Frame>((resolve) => {
      const find = () => page.frames().find((f) => f !== page.mainFrame());
      const f = find();
      if (f) resolve(f);
      else page.once('frameattached', () => resolve(find() as Frame));
    });
    if (video)
      await view.waitForFunction(
        () => {
          const v = document.querySelector('video');
          return v && v.readyState >= 1;
        },
        { timeout: 30_000 },
      );
    expect(errors).toEqual([]);
    return { page, view };
  }

  const ctx = (page: Page) => page.evaluate(() => (window as unknown as { __ctx: Ctx[] }).__ctx);

  const last = (page: Page) => ctx(page).then((c) => c[c.length - 1]);
  const until = (page: Page, test: string) =>
    page.waitForFunction(
      (t) => {
        const c = (window as unknown as { __ctx: Ctx[] }).__ctx;
        const s = c[c.length - 1]?.structuredContent;
        return !!s && new Function('s', `return ${t}`)(s);
      },
      { timeout: 5000 },
      test,
    );

  it('plays a watermarked file from its play link, with no download, and shares it for discussion', async () => {
    // A share endpoint standing in for this server's /share/ route: what the dialog posts.
    const posted: Rec[] = [];
    const shareServer = createServer((req, res) => {
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', 'content-type');
      if (req.method === 'OPTIONS') return void res.writeHead(204).end();
      let body = '';
      req.on('data', (c) => {
        body += c;
      });
      req.on('end', () => {
        posted.push(JSON.parse(body) as Rec);
        res.setHeader('content-type', 'application/json');
        res.end(
          JSON.stringify({
            version: 1,
            page_url: 'https://kazi.test/v/cuttingfloor/m_x',
            post_id: 'p1',
            recipients: [{ email: 'friend@example.com', status: 'sent' }],
            uploads: [],
          }),
        );
      });
    });
    await new Promise<void>((r) => shareServer.listen(0, '127.0.0.1', r));
    const shareUrl = `http://127.0.0.1:${(shareServer.address() as AddressInfo).port}/share/x`;
    const page_url = `https://kazi.test/v/cuttingfloor/${mediaId}`;
    const { page, view } = await open({}, false, {
      content: [],
      structuredContent: { ...got, url: null, watermarked: true, release_credits: 1, page_url },
      _meta: {
        'cuttingfloor/play_url': got.url,
        'cuttingfloor/share_urls': { [mediaId]: shareUrl },
      },
    });
    const state = await view.evaluate(() => ({
      src: document.querySelector('video')?.getAttribute('src'),
      nodownload: document.querySelector('video')?.getAttribute('controlslist'),
      labels: [...document.querySelectorAll('.acts .lbl')].map((x) => x.textContent),
    }));
    expect(state.src).toBe(got.url);
    expect(state.nodownload).toBe('nodownload');
    expect(state.labels).toContain('Share for discussion');
    // One plain Download button; pressing it asks first, with the price, before spending.
    expect(state.labels).toContain('Download');
    expect(state.labels.some((l) => /watermark/i.test(l ?? ''))).toBe(false);
    const ask = await view.evaluate(() => {
      (document.querySelector('.fc-go') as HTMLButtonElement).click();
      const m = document.querySelector('.fc-menu') as HTMLElement;
      return { shown: !m.hidden, text: m.textContent ?? '' };
    });
    expect(ask.shown).toBe(true);
    expect(ask.text).toMatch(/This download: 1 credit/);
    expect(ask.text).not.toMatch(/watermark/i);
    await view.evaluate(() => (document.querySelector('.fc-no') as HTMLButtonElement).click());
    expect(state.labels).not.toContain('Copy link');

    await view.evaluate(() => {
      const share = [...document.querySelectorAll('.acts .act')].find(
        (b) => b.textContent === 'Share for discussion',
      ) as HTMLButtonElement;
      share.click();
    });
    await view.waitForSelector('.sh');
    await view.type('.sh input[type="text"]', 'friend@example.com');
    await view.type('.sh textarea', 'Thoughts on the cut?');
    await view.evaluate(() => {
      const send = [...document.querySelectorAll('.sh button')].find(
        (b) => b.textContent === 'Send',
      ) as HTMLButtonElement;
      send.click();
    });
    await view.waitForFunction(
      () => /Sent to 1 person/.test(document.querySelector('.sh .note')?.textContent ?? ''),
      {
        timeout: 5000,
      },
    );
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({
      recipients: ['friend@example.com'],
      message: 'Thoughts on the cut?',
    });
    expect(typeof posted[0]?.idempotency_key).toBe('string');
    await page.close();
    shareServer.close();
  });

  it('asks the agent for a skill for a watermarked export, as the user', async () => {
    const job = 'j_0000000000000000000000abcd';
    const { page, view } = await open({ message: {} }, false, {
      content: [],
      structuredContent: {
        ...got,
        url: null,
        watermarked: true,
        release_credits: 1,
        page_url: `https://kazi.test/v/cuttingfloor/${job}`,
      },
      _meta: { 'cuttingfloor/play_url': got.url },
    });
    if (process.env.CF_SHOTS) {
      for (const w of [900, 420]) {
        await page.setViewport({ width: w, height: 700 });
        await page.evaluate((w) => {
          (document.getElementById('v') as HTMLIFrameElement).style.width = `${w}px`;
        }, w);
        await new Promise((r) => setTimeout(r, 300));
        await page.screenshot({ path: `${process.env.CF_SHOTS}/offer-${w}.png` });
      }
    }
    await view.evaluate(() => {
      const offer = [...document.querySelectorAll('.acts .act')].find(
        (b) => b.textContent === 'Offer a skill',
      ) as HTMLButtonElement;
      offer.click();
    });
    await page.waitForFunction(
      () => (window as unknown as { __msgs: unknown[] }).__msgs.length > 0,
    );
    const [msg] = await page.evaluate(
      () => (window as unknown as { __msgs: Array<{ content: Array<{ text: string }> }> }).__msgs,
    );
    expect(msg?.content[0]?.text).toContain(job);
    expect(msg?.content[0]?.text).toContain('skills.propose');
    await page.close();
  });

  it("shows a skill's review: the verdict, why, what to change and the reviews left", async () => {
    const { page, view } = await open(
      {},
      false,
      {
        content: [],
        structuredContent: {
          job_id: 'j_1',
          status: 'completed',
          status_uri: 'video://jobs/j_1',
          hint: '',
          result: {
            verdict: 'fixable',
            kind: 'technique',
            amends: null,
            reasons: ['The record shows the caption keyed by hand three times before tracking.'],
            fixes: ['Name it by its craft term, caption-pinning, not after this video.'],
            job_id: 'j_0000000000000000000000abcd',
            round: 1,
            rounds_left: 2,
            unlocked: false,
          },
        },
      },
      false,
    );
    await view.waitForFunction(() => /Almost/.test(document.body.textContent ?? ''));
    const text = await view.evaluate(() => document.body.textContent ?? '');
    expect(text).toMatch(/What to change/);
    expect(text).toMatch(/caption-pinning/);
    expect(text).toMatch(/2 more reviews for this video/);
    if (process.env.CF_SHOTS) await page.screenshot({ path: `${process.env.CF_SHOTS}/review.png` });
    await page.close();
  });

  it('keeps the agent current from the first render: playhead, marked range, playing', async () => {
    const { page, view } = await open({ updateModelContext: { text: {} } });
    // From the first render the slot says where the player stands.
    await until(page, 's.playhead.seconds === 0 && s.playing === false');
    expect((await last(page))?.structuredContent.media_id).toBe(mediaId);

    // Seek to 4 s (the 4 key is 40%), mark in; 6 s, mark out.
    await view.focus('.stage');
    await page.keyboard.press('4');
    await page.keyboard.press('i');
    await page.keyboard.press('6');
    await page.keyboard.press('o');
    await until(page, 's.range && s.range.start_seconds === 4 && s.range.end_seconds === 6');
    const marked = await last(page);
    expect(marked?.structuredContent.playhead).toMatchObject({ seconds: 6 });
    expect(marked?.content[0]?.text).toContain(`media ${mediaId}`);
    expect(marked?.content[0]?.text).toContain('4 s to 6 s marked');
    await view.waitForSelector('.chip[data-k="ctx"]');

    // While it plays the slot follows the playhead, a few times a second at most.
    await page.keyboard.press('x');
    await page.keyboard.press('1');
    const before = (await ctx(page)).length;
    const began = Date.now();
    await page.keyboard.press('k');
    await new Promise((r) => setTimeout(r, 1500));
    const playing = await last(page);
    const now = await view.$eval('video', (v) => (v as HTMLVideoElement).currentTime);
    expect(playing?.structuredContent.playing).toBe(true);
    expect(playing?.structuredContent.range).toBeUndefined();
    const head =
      (playing?.structuredContent.playhead as { seconds: number } | undefined)?.seconds ?? -1;
    expect(head).toBeGreaterThan(1.5);
    expect(Math.abs(now - head)).toBeLessThan(0.6);
    expect((await ctx(page)).length - before).toBeLessThanOrEqual(
      Math.ceil((Date.now() - began) / 250) + 1,
    );
    // Nothing that starts a turn is ever sent.
    expect(await page.evaluate(() => (window as unknown as { __msgs: Rec[] }).__msgs)).toEqual([]);
    await page.close();
  }, 30_000);

  it('comes back where the person left it when the host builds it again', async () => {
    const first = await open({ updateModelContext: { text: {} } }, true);
    await first.view.focus('.stage');
    await first.page.keyboard.press('3');
    await first.page.keyboard.press('i');
    await first.page.keyboard.press('5');
    await first.page.keyboard.press('o');
    await until(first.page, 's.range && s.range.end_seconds === 5');
    await first.page.close();
    // A new frame for the same media (a chat list that unmounted it): its first update keeps the range.
    const again = await open({ updateModelContext: { text: {} } }, true);
    await until(again.page, 's.playhead.seconds > 0');
    const c = await last(again.page);
    expect(c?.structuredContent).toMatchObject({
      playhead: { seconds: 5, time: '0:05' },
      range: { start_seconds: 3, end_seconds: 5 },
    });
    await again.page.close();
  }, 30_000);

  it('sends its last state before the host takes it down', async () => {
    const { page, view } = await open({ updateModelContext: { text: {} } });
    await until(page, 's.playhead.seconds === 0');
    await view.focus('.stage');
    await page.keyboard.press('2');
    await page.keyboard.press('i');
    await page.keyboard.press('7');
    await page.keyboard.press('o');
    // Torn down within the throttle: the range still reaches the host before the frame goes.
    await page.evaluate(() => {
      const f = document.getElementById('v') as HTMLIFrameElement;
      f.contentWindow?.postMessage(
        { jsonrpc: '2.0', id: 'bye', method: 'ui/resource-teardown', params: {} },
        '*',
      );
    });
    await until(page, 's.range && s.range.end_seconds === 7');
    await page.close();
  }, 20_000);

  it('sends nothing to a host that does not take model context', async () => {
    const { page, view } = await open({});
    await view.focus('.stage');
    await page.keyboard.press('4');
    await page.keyboard.press('i');
    await new Promise((r) => setTimeout(r, 1500));
    expect(await ctx(page)).toEqual([]);
    expect(await view.$('.chip[data-k="ctx"]')).toBeNull();
    await page.close();
  }, 20_000);
});
