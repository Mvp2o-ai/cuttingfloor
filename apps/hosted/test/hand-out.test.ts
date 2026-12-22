import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { PLAY_URL, Runtime } from '@cuttingfloor/server';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DownloadSeen } from '../src/downloads.ts';
import { createHttpServer, parseApiKeys } from '../src/http.ts';
import { KaziRefused } from '../src/kazi.ts';

// What leaves while a file has the watermark (MVP-401): no download of it anywhere. Results give
// url null and its page (Kazi's) as page_url, a view's play link in _meta, and no resource_link
// to it; the output resource, /watch/ and the final copy's short page point at the page. Once it
// is released, url downloads the clean file again.

const KEY = 'hand-out-key-0123456789abcdefgh';
const MARK = '\n[cuttingfloor watermark]';
const KAZI = 'https://kazi.test';
let runtime: Runtime;
let base: string;
let server: Server;
const balances = new Map<string, number | null>();
/** What the share route handed Kazi (the videoPages stand-in). */
const shared: Array<{ owner: string; release: string; share: Record<string, unknown> }> = [];
/** Registrations the gate asked for when a watermarked file was handed out. */
const watched: Array<{ owner: string; release: string; sourceUrl: string }> = [];
/** What the server counted against each file (downloads.ts records these). */
const counted: DownloadSeen[] = [];
/** The link each marked copy's end plate QR was given. */
const qrs: Array<string | undefined> = [];

beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cf-hand-out-'));
  runtime = new Runtime({
    dataDir: join(dir, 'data'),
    mode: 'hosted',
    publicUrl: 'http://127.0.0.1:0',
    mediaRoots: [],
    exportsDir: null,
    maxJobs: 1,
    outputUrlTtlMs: 600_000,
    maxDownloadBytes: 1024,
    allowPrivateUrls: false,
    inlineMaxBytes: 1024,
    motionUrl: null,
  });
  await runtime.start({ sweep: false });
  runtime.useGate(
    {
      exempt: async (owner) => owner === 'staff',
      balance: async (owner) => balances.get(owner) ?? 0,
      spend: async (owner, _ref, credits) => {
        balances.set(owner, (balances.get(owner) ?? 0) - credits);
        return { balance: balances.get(owner) ?? 0 };
      },
      mark: async (input, output, _seed, qr) => {
        qrs.push(qr);
        await writeFile(output, `${await readFile(input, 'utf8')}${MARK}`);
      },
      releasePage: (id) => `https://site.test/r/${id}`,
      watchPage: (id) => `${KAZI}/v/cuttingfloor/${id}`,
      pageOrigins: [KAZI],
      watched: async (owner, file) => {
        watched.push({ owner, release: file.release, sourceUrl: file.sourceUrl });
      },
    },
    { from: '2000-01-01T00:00:00Z' },
  );
  server = createHttpServer({
    runtime,
    credentials: new LocalCredentialStore({}, false),
    apiKeys: parseApiKeys(`alice:${KEY},staff:${KEY}-staff`),
    accountUrl: 'https://site.test/account',
    onDownload: (seen) => counted.push(seen),
    videoPages: {
      share: async (owner, release, share) => {
        if ('message' in share && share.message === 'fail') throw new Error('Kazi is down');
        if ('post_id' in share && share.post_id === 'gone')
          throw new KaziRefused('post_id is not a share of this video', 404);
        shared.push({ owner, release, share });
        return {
          version: 1,
          page_url: `${KAZI}/v/cuttingfloor/${release}`,
          post_id: 'p1',
          recipients: ('recipients' in share ? share.recipients : []).map((email) => ({
            email,
            status: 'sent',
          })),
          uploads: (('attachments' in share && share.attachments) || []).map((a) => ({
            name: a.name,
            asset_id: 'a1',
            part_size: 8 * 1024 * 1024,
            parts: [{ part_number: 1, upload_url: `https://storage.test/up/${a.name}?X-Sig=1` }],
            complete_url: 'https://kazi.test/complete/a1',
          })),
        };
      },
    },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  (runtime.config as { publicUrl: string }).publicUrl = base;
});

afterAll(() => server.close());

/** A finished export, as export.video leaves one: its links in the result and the content. */
async function exported(owner: string, name: string) {
  const store = runtime.jobs.store;
  const job = await store.create({ owner, tool: 'export.video' });
  await runtime.outputs.write(owner, job.id, name, `clean ${name}`, 'export');
  const signed = await runtime.signOutput(owner, job.id, name);
  const result = {
    url: signed.url,
    page_url: signed.pageUrl,
    expires_at: signed.expiresAt,
    uri: `video://jobs/${job.id}/output`,
    bytes: 10,
    frames: 1000,
    preset: 'mp4_h264',
    mime_type: 'video/mp4',
    duration_seconds: 40,
  };
  await store.update(job, {
    status: 'completed',
    progress: 1,
    result: {
      content: [
        { type: 'resource_link', uri: result.uri, name, mimeType: 'video/mp4' },
        { type: 'resource_link', uri: signed.url, name, mimeType: 'video/mp4' },
        { type: 'text', text: JSON.stringify(result) },
      ],
      structuredContent: result,
    } as never,
  });
  return { jobId: job.id, url: signed.url, pageUrl: signed.pageUrl };
}

async function connect(key: string) {
  const client = new Client({ name: 't', version: '0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${key}` } },
    }),
  );
  return client;
}

type Got = {
  structuredContent: { result: Record<string, unknown> };
  content: Array<{ type: string; text?: string; uri?: string }>;
  _meta?: Record<string, unknown>;
};

describe('a watermarked file leaves with no download', () => {
  it('job.get: url null, its Kazi page, a play link for views, no link to the file', async () => {
    balances.set('alice', 0);
    const { jobId } = await exported('alice', 'trip.mp4');
    const alice = await connect(KEY);
    const got = (await alice.callTool({
      name: 'job.get',
      arguments: { job_id: jobId },
    })) as unknown as Got;
    const result = got.structuredContent.result;
    expect(result.watermarked).toBe(true);
    expect(result.url).toBeNull();
    expect(result.page_url).toBe(`${KAZI}/v/cuttingfloor/${jobId}`);
    expect(typeof result.final_url).toBe('string');
    // Nothing the model reads names a file link: not the structured result, the text, or a link.
    const everything = JSON.stringify([got.structuredContent, got.content]);
    expect(everything).not.toContain('/outputs/');
    expect(everything).not.toContain('/watch/');
    expect(got.content.some((c) => c.type === 'resource_link')).toBe(false);
    // The view's play link serves the watermarked copy, and is short-lived.
    const play = got._meta?.[PLAY_URL] as string;
    expect(play).toContain(`/outputs/alice/${jobId}/trip.mp4?`);
    expect(await (await fetch(play)).text()).toBe(`clean trip.mp4${MARK}`);
    // Its end plate's QR opens the same page (not the release page, though one is set).
    expect(qrs.at(-1)).toBe(`${KAZI}/v/cuttingfloor/${jobId}`);
    const exp = Number(new URL(play).searchParams.get('exp'));
    expect(exp - Date.now()).toBeLessThanOrEqual(3_600_000);

    // The output resource answers with the page, never the bytes.
    const read = await alice.readResource({ uri: `video://jobs/${jobId}/output` });
    expect(read.contents[0]).toMatchObject({
      mimeType: 'text/uri-list',
      text: `${KAZI}/v/cuttingfloor/${jobId}`,
    });
    await alice.close();
  });

  it('REST: the body carries the play link under _meta; the file says it is not for keeping', async () => {
    balances.set('alice', 0);
    const { jobId } = await exported('alice', 'app.mp4');
    const res = await fetch(`${base}/v1/job.get`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ job_id: jobId }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result: { url: unknown; page_url: string };
      _meta: Record<string, string>;
    };
    expect(body.result.url).toBeNull();
    expect(body.result.page_url).toBe(`${KAZI}/v/cuttingfloor/${jobId}`);
    const play = body._meta[PLAY_URL] as string;
    const head = await fetch(play, { method: 'HEAD' });
    expect(head.headers.get('x-save-refused')).toBe(
      'watermarked review copy; remove the watermark to keep it',
    );
  });

  it("registers its page once, and the owner view's share link shares it through Kazi", async () => {
    balances.set('alice', 0);
    const { jobId } = await exported('alice', 'share.mp4');
    const alice = await connect(KEY);
    const read = async () =>
      (await alice.callTool({ name: 'job.get', arguments: { job_id: jobId } })) as unknown as Got;
    const got = await read();
    await read();
    // Told once (in the background), with a working link to the marked copy.
    await expect.poll(() => watched.filter((w) => w.release === jobId).length).toBe(1);
    const told = watched.find((w) => w.release === jobId);
    // It copies from a /marked/ link: the watermarked copy only, never the clean file.
    const source = told?.sourceUrl ?? '';
    expect(source).toContain(`/marked/alice/${jobId}/share.mp4?`);
    expect(await (await fetch(source)).text()).toBe(`clean share.mp4${MARK}`);
    // Its signature is its own: turned into the /outputs/ link it is refused.
    expect((await fetch(source.replace('/marked/', '/outputs/'))).status).toBe(403);

    const shares = (got._meta?.['cuttingfloor/share_urls'] ?? {}) as Record<string, string>;
    const link = shares[jobId] ?? '';
    expect(link).toContain(`/share/alice/${jobId}?`);
    const post = (url: string, body: unknown) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    const ok = await post(link, {
      recipients: ['friend@example.com'],
      message: 'Thoughts?',
      idempotency_key: 'key-0123456789',
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe('*');
    expect(await ok.json()).toMatchObject({ recipients: [{ email: 'friend@example.com' }] });
    expect(shared.at(-1)).toMatchObject({
      owner: 'alice',
      release: jobId,
      share: { recipients: ['friend@example.com'], message: 'Thoughts?' },
    });
    // Contract v2: a draft (Show me) emails nobody and isn't counted; its post goes to people
    // by post_id and recipients alone; anything mixed is refused here, before Kazi.
    const countedBefore = counted.filter((c) => c.file_id === jobId).length;
    const drafted = await post(link, {
      draft: true,
      message: 'Draft',
      idempotency_key: 'key-draft-0123',
    });
    expect(drafted.status).toBe(200);
    expect(shared.pop()).toMatchObject({ share: { draft: true, message: 'Draft' } });
    const sent = await post(link, { post_id: 'p1', recipients: ['friend@example.com'] });
    expect(sent.status).toBe(200);
    expect(shared.pop()).toMatchObject({
      share: { post_id: 'p1', recipients: ['friend@example.com'] },
    });
    await expect
      .poll(() => counted.filter((c) => c.file_id === jobId).length)
      .toBe(countedBefore + 1);
    counted.splice(
      counted.findLastIndex((c) => c.file_id === jobId),
      1,
    );
    expect((await post(link, { post_id: 'p1', recipients: ['a@b.co'], message: 'x' })).status).toBe(
      400,
    );
    // No cap on recipients: a whole class goes in one share.
    const many = Array.from({ length: 300 }, (_, i) => `student${i}@example.com`);
    const big = await post(link, { recipients: many, idempotency_key: 'key-many-0123' });
    expect(big.status).toBe(200);
    expect(((await big.json()) as { recipients: unknown[] }).recipients).toHaveLength(300);
    shared.pop();
    await expect.poll(() => counted.some((c) => c.recipients === 300)).toBe(true);
    counted.splice(
      counted.findIndex((c) => c.file_id === jobId && c.recipients === 300),
      1,
    );
    // Counted on the file's day with how many it went to; one that fails is counted apart.
    const sends = () => counted.filter((c) => c.file_id === jobId && c.how.startsWith('share'));
    await expect
      .poll(sends)
      .toEqual([expect.objectContaining({ how: 'shared', name: 'share.mp4', recipients: 1 })]);
    expect(
      (
        await post(link, {
          recipients: ['a@b.co', 'c@d.co'],
          message: 'fail',
          idempotency_key: 'key-fail-0123',
        })
      ).status,
    ).toBe(502);
    await expect.poll(() => sends().at(-1)).toMatchObject({ how: 'share_failed', recipients: 2 });
    // A link that isn't ours, or a share that isn't one, sends nothing.
    const before = shared.length;
    expect(
      (await post(link.replace(/sig=[^&]+/, 'sig=AAAA'), { recipients: ['a@b.co'] })).status,
    ).toBe(403);
    expect(
      (await post(link, { recipients: ['not an email'], idempotency_key: 'key-0123456789' }))
        .status,
    ).toBe(400);
    // A draft another Show me replaced: Kazi's 404 becomes what to do.
    const stale = await post(link, { post_id: 'gone', recipients: ['a@b.co'] });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      message: 'This share changed. Press Show me again.',
    });
    expect(shared.length).toBe(before);
    // An attachment part passes on only to an upload link Kazi gave for this share: the answer
    // carries this server's relay for each, and nothing else relays.
    const withFile = (await (
      await post(link, {
        recipients: ['friend@example.com'],
        attachments: [{ name: 'notes.txt', content_type: 'text/plain', size_bytes: 5 }],
        idempotency_key: 'key-attach-0123',
      })
    ).json()) as { uploads: Array<{ parts: Array<{ upload_url: string; relay_url: string }> }> };
    const relay = withFile.uploads[0]?.parts[0]?.relay_url ?? '';
    expect(relay).toContain(`/share/alice/${jobId}/part?`);
    const to = (url: string, target: string) => {
      const u = new URL(url);
      u.searchParams.set('to', target);
      return u;
    };
    const send = (url: URL | string, body: string | Uint8Array = 'bytes') =>
      fetch(url, { method: 'POST', body: body as BodyInit });
    // Another target under the same mark, no mark, or a link that isn't ours: refused.
    expect((await send(to(relay, 'https://elsewhere.example/upload'))).status).toBe(400);
    const bare = new URL(relay);
    bare.searchParams.delete('psig');
    expect((await send(bare)).status).toBe(400);
    expect((await send(relay.replace(/([?&])sig=[^&]+/, '$1sig=AAAA'))).status).toBe(403);
    // A share link that has run out sends nothing.
    expect((await send(relay.replace(/exp=\d+/, 'exp=1000'))).status).toBe(403);
    // A part over the cap is refused before anything is sent on.
    expect((await send(relay, new Uint8Array(16 * 1024 * 1024 + 1))).status).toBe(413);
    // Once released, the page host's link gives nothing: never the clean file.
    balances.set('alice', 5);
    await alice.callTool({ name: 'export.release', arguments: { job_id: jobId } });
    expect((await fetch(source)).status).toBe(410);
    await alice.close();
  });

  it('/watch/ goes to its page, and the final copy short of credits offers no download', async () => {
    balances.set('alice', 0);
    const { jobId, pageUrl } = await exported('alice', 'old-link.mp4');
    const watch = await fetch(pageUrl, { redirect: 'manual' });
    expect(watch.status).toBe(302);
    expect(watch.headers.get('location')).toBe(`${KAZI}/v/cuttingfloor/${jobId}`);
    const final = pageUrl.replace('/watch/', '/final/');
    const short = await fetch(final, { redirect: 'manual' });
    expect(short.status).toBe(402);
    const page = await short.text();
    expect(page).toContain(`${KAZI}/v/cuttingfloor/${jobId}`);
    expect(page).not.toContain('/outputs/');
    expect(page).not.toContain('Download the review copy');
  });

  it('once released, url downloads the clean file and page_url is its own page again', async () => {
    balances.set('alice', 5);
    const { jobId } = await exported('alice', 'paid.mp4');
    const alice = await connect(KEY);
    const released = (await alice.callTool({
      name: 'export.release',
      arguments: { job_id: jobId },
    })) as unknown as { structuredContent: { url: string } };
    expect(await (await fetch(released.structuredContent.url)).text()).toBe('clean paid.mp4');
    const got = (await alice.callTool({
      name: 'job.get',
      arguments: { job_id: jobId },
    })) as unknown as Got;
    const result = got.structuredContent.result;
    expect(result.watermarked).toBe(false);
    expect(await (await fetch(result.url as string)).text()).toBe('clean paid.mp4');
    expect(String(result.page_url)).toContain(`/watch/alice/${jobId}/paid.mp4?`);
    expect(got._meta?.[PLAY_URL]).toBeUndefined();
    await alice.close();
  });

  it('an account that is never marked keeps its download', async () => {
    const { jobId } = await exported('staff', 'staff.mp4');
    const staff = await connect(`${KEY}-staff`);
    const got = (await staff.callTool({
      name: 'job.get',
      arguments: { job_id: jobId },
    })) as unknown as Got;
    expect(await (await fetch(got.structuredContent.result.url as string)).text()).toBe(
      'clean staff.mp4',
    );
    await staff.close();
  });
});
