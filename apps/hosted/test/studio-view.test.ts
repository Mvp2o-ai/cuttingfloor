// The page functions below run in the browser.
/// <reference lib="dom" />
import { execFile } from 'node:child_process';
import { access, mkdtemp } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { Runtime } from '@cuttingfloor/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { Browser, Frame } from 'puppeteer-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpServer } from '../src/http.ts';

// The live player (ui://cuttingfloor/studio) in a real browser, in a sandboxed frame under a small
// MCP Apps host, against the real server, the engine's instruments and the live engine's browser
// builds. Play must make sound; an edit made while it plays (every part muted) must be heard as
// silence once it lands; under a host policy with no WebAssembly the plain-script build plays.

const exec = promisify(execFile);
const chrome = process.env.CHROME_PATH ?? '/usr/bin/chromium';
const browserFound = await exec(chrome, ['--version']).then(
  () => true,
  () => false,
);
const content = process.env.CUTTINGFLOOR_MUSIC_CONTENT ?? '/usr/share/cuttingfloor/music';
const assets = process.env.CUTTINGFLOOR_LIVE_ASSETS ?? '/usr/share/cuttingfloor/live';
const found = async (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );
const engineFound =
  (await found(join(content, 'grand_piano', 'zones.json'))) &&
  (await found(join(assets, 'cf-live-worklet.js')));
if ((!browserFound || !engineFound) && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) {
  throw new Error(
    'CUTTINGFLOOR_REQUIRE_ENGINES is set but Chromium, the instruments or the live engine is missing',
  );
}

type Rec = Record<string, unknown>;

/** The host: the view in a sandboxed frame, answering the MCP Apps calls the view makes. */
const HOST_PAGE = `<!doctype html><html><body style="margin:0;background:#111"><iframe id="v" sandbox="allow-scripts" style="width:100%;height:480px;border:0"></iframe>
<script>
const f = document.getElementById('v');
window.addEventListener('message', async (e) => {
  if (e.source !== f.contentWindow) return;
  const m = e.data;
  const reply = (result) => f.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result }, '*');
  if (m.method === 'ui/initialize') return reply({ protocolVersion: '2026-01-26', hostInfo: { name: 'test-host', version: '0' }, hostCapabilities: { serverTools: {} }, hostContext: { theme: 'dark', displayMode: 'inline', availableDisplayModes: ['inline', 'fullscreen'] } });
  if (m.method === 'ui/notifications/initialized') return f.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: window.RESULT }, '*');
  if (m.method === 'ui/request-display-mode') { window.MODE = m.params.mode; return reply({ mode: m.params.mode }); }
  if (m.id !== undefined) reply({});
});
</script></body></html>`;

/** A policy like a host's that has no 'wasm-unsafe-eval'. */
const NO_WASM = (origin: string) =>
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' ${origin}; style-src 'unsafe-inline'; connect-src ${origin}; media-src blob: ${origin}">`;

/** The same policy as WebKit applies it: the page's compile passes, the worklet's instance is refused. */
const LATE_NO_WASM = (origin: string) =>
  `${NO_WASM(origin)}<script>WebAssembly.compile = async () => ({});</script>`;

describe.skipIf(!browserFound || !engineFound)('the live player', () => {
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
    const dir = await mkdtemp(join(tmpdir(), 'cf-studio-view-'));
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
      inlineMaxBytes: 32 * 1024 ** 2,
      motionUrl: null,
    });
    await runtime.start({ sweep: false });
    http = createHttpServer({ runtime, credentials: new LocalCredentialStore({}, false) });
    await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    (runtime.config as { publicUrl: string }).publicUrl = base;
    client = new Client({ name: 'studio-view', version: '0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
    const { default: puppeteer } = await import('puppeteer-core');
    browser = await puppeteer.launch({
      executablePath: chrome,
      headless: true,
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await client?.close();
    http?.close();
  });

  /** A bar of piano chord over an 808 kick at 120 in 4/4. */
  async function track(tempo = 120): Promise<{ score_id: string; parts: string[] }> {
    const { score_id } = (await call('score.create', {
      tempo,
      meter: { beats: 4, unit: 4 },
      sample_rate: 48_000,
    })) as { score_id: string };
    const r = await call('score.batch', {
      score_id,
      ops: [
        { tool: 'score.add_part', args: { name: 'Piano' }, as: 'piano' },
        {
          tool: 'score.add_device',
          args: { part_id: { $ref: 'piano.part_id' }, name: 'grand_piano' },
        },
        {
          tool: 'score.add_region',
          args: {
            part_id: { $ref: 'piano.part_id' },
            at_beats: 0,
            length_beats: 4,
            notes: [48, 60, 64, 67].map((pitch) => ({
              pitch,
              at_beats: 0,
              length_beats: 4,
              velocity: 90,
            })),
          },
        },
        { tool: 'score.add_part', args: { name: 'Kick' }, as: 'kick' },
        { tool: 'score.add_device', args: { part_id: { $ref: 'kick.part_id' }, name: 'kit_808' } },
        {
          tool: 'score.add_region',
          args: {
            part_id: { $ref: 'kick.part_id' },
            at_beats: 0,
            length_beats: 4,
            notes: [0, 1, 2, 3].map((at_beats) => ({
              pitch: 36,
              at_beats,
              length_beats: 0.5,
              velocity: 110,
            })),
          },
        },
      ],
    });
    const results = r.results as Rec[];
    return {
      score_id: r.score_id as string,
      parts: [results[0]?.part_id as string, results[3]?.part_id as string],
    };
  }

  async function open(result: Rec, policy = ''): Promise<Frame> {
    const html = (
      (await client.readResource({ uri: 'ui://cuttingfloor/studio' })).contents[0] as {
        text: string;
      }
    ).text.replace('<head>', `<head>${policy}`);
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e instanceof Error ? e.message : String(e)));
    if (process.env.STUDIO_DEBUG) {
      page.on('console', (m) => process.stdout.write(`[view] ${m.type()} ${m.text()}\n`));
      page.on(
        'response',
        (r) => r.status() >= 400 && process.stdout.write(`[view] ${r.status()} ${r.url()}\n`),
      );
    }
    // The kick's zone list comes back late, so versions are prepared while it loads (as on a slow
    // network): each asks for it, and it must still be sent, and the score applied, once.
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (!req.url().endsWith('/kit_808/zones.json')) return void req.continue();
      setTimeout(() => req.continue(), 2000);
    });
    await page.goto(`${base}/healthz`);
    await page.setContent(HOST_PAGE);
    await page.evaluate(
      (r, h) => {
        Object.assign(window, { RESULT: r });
        (document.getElementById('v') as HTMLIFrameElement).srcdoc = h;
      },
      { content: [], structuredContent: result },
      html,
    );
    const view = await new Promise<Frame>((resolve) => {
      const find = () => page.frames().find((f) => f !== page.mainFrame());
      const f = find();
      if (f) resolve(f);
      else page.once('frameattached', () => resolve(find() as Frame));
    });
    await view.waitForFunction(() => document.readyState === 'complete');
    expect(errors).toEqual([]);
    return view;
  }

  type Live = {
    cfLive: {
      S: {
        playingRev: number;
        revision: number;
        peak: number;
        playing: boolean;
        applied: number;
        instruments: Map<string, { zones: unknown }>;
        busy: Set<string>;
      };
    };
  };
  // Silence is -Infinity dB, which comes back from the page as null.
  const state = async (view: Frame) => {
    const S = await view.evaluate(() => {
      const { playingRev, revision, peak, playing, applied } = (window as unknown as Live).cfLive.S;
      const stop = document.getElementById('icon-stop');
      return {
        playingRev,
        revision,
        peak,
        playing,
        applied,
        stopShown: !stop?.hasAttribute('hidden'),
      };
    });
    return { ...S, peak: S.peak ?? Number.NEGATIVE_INFINITY };
  };

  /** The loudest level over a stretch, read from the view's own meter. */
  async function loudest(view: Frame, ms: number): Promise<number> {
    let max = -Infinity;
    const end = Date.now() + ms;
    while (Date.now() < end) {
      max = Math.max(max, (await state(view)).peak);
      await new Promise((r) => setTimeout(r, 50));
    }
    return max;
  }

  for (const [name, policy] of [
    ['plays and follows an edit while it plays', ''],
    ['plays under a host policy with no WebAssembly', 'no-wasm'],
    ['plays when only the worklet refuses WebAssembly', 'late-no-wasm'],
  ] as const) {
    it(name, async () => {
      const { score_id, parts } = await track();
      const play = await call('score.play', { score_id });
      const view = await open(
        play,
        policy === 'no-wasm' ? NO_WASM(base) : policy ? LATE_NO_WASM(base) : '',
      );
      await view.waitForFunction(
        () => !(document.getElementById('play') as HTMLButtonElement).disabled,
        { timeout: 20_000 },
      );
      await view.click('#play');
      await view.waitForFunction(() => (window as unknown as Live).cfLive.S.playingRev > 0, {
        timeout: 30_000,
      });
      // The instruments load, then the loop sounds.
      await view.waitForFunction(() => (window as unknown as Live).cfLive.S.peak > -40, {
        timeout: 60_000,
      });
      expect(await loudest(view, 1000)).toBeGreaterThan(-40);
      // Both instruments in: the version was applied at Play and once more as each instrument's
      // zone list came in, not again for each version that asked for it, nor at every poll.
      await view.waitForFunction(
        () => {
          const S = (window as unknown as Live).cfLive.S;
          return [...S.instruments.values()].filter((i) => i.zones).length === 2 && !S.busy.size;
        },
        { timeout: 30_000 },
      );
      const steady = await state(view);
      expect(steady.stopShown).toBe(true);
      expect(steady.applied).toBe(3);
      await new Promise((r) => setTimeout(r, 3000));
      expect((await state(view)).applied).toBe(steady.applied);
      if (policy) return;
      // An edit while it plays: every part muted, in one call, as the agent would make it.
      const before = (await state(view)).revision;
      const muted = await call('score.batch', {
        score_id: play.score_id as string,
        ops: parts.map((part_id) => ({ tool: 'score.set_part', args: { part_id, mute: true } })),
      });
      expect(muted.score_id).not.toBe(score_id);
      // The feed is polled each second and the change lands at the next bar (2 s at 120 in 4/4).
      await view.waitForFunction(
        (rev) => {
          const S = (window as unknown as Live).cfLive.S;
          return S.revision > rev && S.playingRev >= S.revision;
        },
        { timeout: 10_000 },
        before,
      );
      // What was ringing when it landed dies away; nothing new starts.
      await new Promise((r) => setTimeout(r, 4000));
      expect(await loudest(view, 1000)).toBeLessThan(-60);
      expect((await state(view)).playing).toBe(true);
    }, 120_000);
  }

  it('follows a later result for another track while it plays', async () => {
    const first = await call('score.play', { score_id: (await track()).score_id });
    const view = await open(first);
    await view.waitForFunction(
      () => !(document.getElementById('play') as HTMLButtonElement).disabled,
      { timeout: 20_000 },
    );
    await view.click('#play');
    await view.waitForFunction(() => (window as unknown as Live).cfLive.S.peak > -40, {
      timeout: 60_000,
    });
    // A host that keeps the view open hands it the next score.play's result, as for a new track.
    const second = await call('score.play', { score_id: (await track(100)).score_id });
    expect(second.track_id).not.toBe(first.track_id);
    await view.page().evaluate(
      (r) => {
        const f = document.getElementById('v') as HTMLIFrameElement;
        f.contentWindow?.postMessage(
          { jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: r },
          '*',
        );
      },
      { content: [], structuredContent: second },
    );
    await view.waitForFunction(
      (id) => {
        const S = (window as unknown as Live & { cfLive: { S: { feed?: Rec } } }).cfLive.S;
        return S.feed?.track_id === id && S.playingRev >= S.revision;
      },
      { timeout: 15_000 },
      second.track_id,
    );
    expect((await state(view)).playing).toBe(true);
    expect(await loudest(view, 1000)).toBeGreaterThan(-40);
  }, 120_000);
});
