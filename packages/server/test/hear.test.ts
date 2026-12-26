import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { createServer as createPlainServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { MediaHearResult } from '@cuttingfloor/schema';
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, connect, ok, settled, type TestEnv, testRuntime } from './helpers.ts';

// media.hear against a stand-in for Gemini's API: the sound it is sent (the stretch asked for,
// as mono 16 kHz FLAC), the questions and their names, the key's place, the answers mapped back,
// and refusals before any job. Media needs FFmpeg; a timeline's mix needs melt too. Each part
// skips without them unless CUTTINGFLOOR_REQUIRE_ENGINES says they must be there.

const exec = promisify(execFile);
const has = (bin: string, flag: string) =>
  exec(bin, [flag]).then(
    () => true,
    () => false,
  );
const ffmpeg = await has('ffmpeg', '-version');
const melt = ffmpeg && (await has('melt', '--version'));
if (process.env.CUTTINGFLOOR_REQUIRE_ENGINES && !melt) {
  throw new Error('CUTTINGFLOOR_REQUIRE_ENGINES is set but FFmpeg or melt is missing');
}

const KEY = 'gm-hear-secret-key';
const strict = MediaHearResult.strict();
let gemini: Server;
type Seen = { url: string; headers: Record<string, unknown>; body: Record<string, unknown> };
const seen: Seen[] = [];
let mode: 'answer' | 'refuse' | 'empty' | 'bad' = 'answer';

beforeAll(async () => {
  gemini = createPlainServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
    seen.push({ url: req.url ?? '', headers: req.headers, body });
    if (mode === 'refuse' || req.headers['x-goog-api-key'] !== KEY) {
      return res.writeHead(403).end('{"error":{"code":403,"status":"PERMISSION_DENIED"}}');
    }
    if (mode === 'bad') {
      return res.writeHead(400).end('{"error":{"code":400,"status":"INVALID_ARGUMENT"}}');
    }
    if (mode === 'empty') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] }));
    }
    const schema = (body.generationConfig as { responseSchema: { required: string[] } })
      .responseSchema;
    const answers = Object.fromEntries(schema.required.map((n) => [n, `heard ${n}`]));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        modelVersion: 'gemini-4-neon',
        candidates: [{ content: { parts: [{ text: JSON.stringify(answers) }] } }],
      }),
    );
  });
  await new Promise<void>((r) => gemini.listen(0, '127.0.0.1', r));
});
afterAll(() => gemini?.close());
beforeEach(() => {
  mode = 'answer';
  seen.length = 0;
});

/** What FFmpeg reads in a file sent to the stand-in: codec, rate, channels, seconds. */
async function probeSent(dir: string, bytes: Buffer) {
  const file = join(dir, `sent-${seen.length}.bin`);
  await writeFile(file, bytes);
  const { stdout } = await exec('ffprobe', [
    ...['-v', 'error', '-select_streams', 'a:0', '-of', 'json'],
    ...['-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', file],
  ]);
  const j = JSON.parse(stdout) as {
    streams: Array<{ codec_name: string; sample_rate: string; channels: number }>;
    format: { duration: string };
  };
  const s0 = j.streams[0];
  return {
    codec: s0?.codec_name,
    rate: Number(s0?.sample_rate),
    channels: s0?.channels,
    seconds: Number(j.format.duration),
  };
}

/** The audio part of the last request to the stand-in, decoded. */
function lastAudio(): { mimeType: string; bytes: Buffer; text: string } {
  const contents = seen.at(-1)?.body.contents as Array<{
    parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }>;
  }>;
  const parts = contents[0]?.parts ?? [];
  const audio = parts.find((p) => p.inlineData)?.inlineData;
  return {
    mimeType: audio?.mimeType ?? '',
    bytes: Buffer.from(audio?.data ?? '', 'base64'),
    text: parts.find((p) => p.text)?.text ?? '',
  };
}

describe('media.hear without engines', () => {
  let env: TestEnv;
  beforeAll(async () => {
    env = await testRuntime();
  });

  it('needs a Google key, and 1 to 16 questions, before any job', async () => {
    const media_id = 'm_00000000000000000000000000';
    const bare = await connect(env.runtime);
    const nokey = await call(bare, 'media.hear', { media_id, questions: { a: 'What is it?' } });
    expect(nokey.isError).toBe(true);
    expect(JSON.stringify(nokey.content)).toMatch(/GOOGLE_API_KEY/);
    const keyed = await connect(env.runtime, 'local', { GOOGLE_API_KEY: KEY });
    const none = await call(keyed, 'media.hear', { media_id, questions: {} });
    expect(none.isError).toBe(true);
    const many = await call(keyed, 'media.hear', {
      media_id,
      questions: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`q${i}`, 'What?'])),
    });
    expect(many.isError).toBe(true);
    expect(JSON.stringify(many.content)).toMatch(/1 to 16/);
    expect(seen).toHaveLength(0);
  });
});

describe.skipIf(!ffmpeg)('media.hear', () => {
  let env: TestEnv;
  let client: Client;
  let media_id: string;

  async function hear(args: Record<string, unknown>) {
    const started = await call(client, 'media.hear', args);
    if (started.isError) return { isError: true as const, structured: started.structured };
    const done = await settled<{ result?: Record<string, unknown>; error?: unknown }>(
      client,
      started.structured.job_id as string,
      120_000,
    );
    if (!done.result) {
      return { isError: true as const, structured: (done.error ?? {}) as Record<string, unknown> };
    }
    strict.parse(done.result);
    return { isError: false as const, structured: done.result };
  }

  beforeAll(async () => {
    env = await testRuntime({
      geminiUrl: `http://127.0.0.1:${(gemini.address() as AddressInfo).port}`,
    });
    client = await connect(env.runtime, 'local', { GOOGLE_API_KEY: KEY });
    const path = join(env.mediaDir, 'hum.wav');
    await exec('ffmpeg', [
      ...['-v', 'error', '-y', '-f', 'lavfi', '-i'],
      'sine=frequency=60:sample_rate=48000:duration=4',
      ...['-ac', '2', path],
    ]);
    const started = await ok<{ job_id?: string; media_id: string }>(client, 'media.import', {
      source: { path },
    });
    if (started.job_id)
      expect((await settled(client, started.job_id, 120_000)).status).toBe('completed');
    media_id = started.media_id;
  });

  it('sends the stretch asked for as mono 16 kHz MP3 with every question, and maps the answers', async () => {
    const got = await hear({
      media_id,
      start_seconds: 1,
      end_seconds: 2.5,
      questions: { hum: 'Is there a hum?', rhythm: 'Is there a rhythm?' },
    });
    expect(got.isError).toBe(false);
    expect(got.structured).toEqual({
      media_id,
      model: 'gemini-4-neon',
      start_seconds: 1,
      end_seconds: 2.5,
      answers: { hum: 'heard hum', rhythm: 'heard rhythm' },
      note: expect.stringContaining('start_seconds'),
    });
    const req = seen.at(-1) as Seen;
    expect(req.url).toBe('/v1beta/models/gemini-4-neon:generateContent');
    // The key goes in its header only: never in the URL, the body or the result.
    expect(req.url).not.toContain(KEY);
    expect(JSON.stringify(req.body)).not.toContain(KEY);
    expect(JSON.stringify(got.structured)).not.toContain(KEY);
    const audio = lastAudio();
    expect(audio.mimeType).toBe('audio/mp3');
    const sent = await probeSent(env.dir, audio.bytes);
    expect(sent).toMatchObject({ codec: 'mp3', rate: 16_000, channels: 1 });
    expect(Math.abs(sent.seconds - 1.5)).toBeLessThan(0.1);
    expect(audio.text).toContain('hum: Is there a hum?');
    expect(audio.text).toContain('rhythm: Is there a rhythm?');
    expect(audio.text).toContain('1.5 seconds long');
  });

  it('says when the key is refused, without the key', async () => {
    mode = 'refuse';
    const got = await hear({ media_id, questions: { hum: 'Is there a hum?' } });
    expect(got.isError).toBe(true);
    expect(JSON.stringify(got.structured)).toMatch(/credential_invalid/);
    expect(JSON.stringify(got.structured)).not.toContain(KEY);
  });

  it('fails, naming why, when the model answers nothing, rather than returning empty answers', async () => {
    mode = 'empty';
    const got = await hear({ media_id, questions: { hum: 'Is there a hum?' } });
    expect(got.isError).toBe(true);
    expect(JSON.stringify(got.structured)).toMatch(/no answer to hum.*SAFETY/);
  });

  it('says a refused request is the request, not a moment to wait', async () => {
    mode = 'bad';
    const got = await hear({ media_id, questions: { hum: 'Is there a hum?' } });
    expect(got.isError).toBe(true);
    expect(JSON.stringify(got.structured)).toMatch(/bad_request/);
    expect(JSON.stringify(got.structured)).toMatch(/shorter stretch/);
  });

  it.skipIf(!melt)("hears an edit's mix over a timeline range, in timeline seconds", async () => {
    const { timeline_id: t0 } = await ok<{ timeline_id: string }>(client, 'timeline.create', {
      name: 'hum',
      sequence: { width: 640, height: 360, fps: { num: 25, den: 1 } },
    });
    const { timeline_id } = await ok<{ timeline_id: string }>(client, 'clip.add', {
      timeline_id: t0,
      track_id: 't2',
      media_id,
      at_seconds: 2,
      preview: 'none',
    });
    const got = await hear({
      timeline_id,
      start_seconds: 2,
      end_seconds: 5,
      questions: { hum: 'Is there a hum?' },
    });
    expect(got.isError).toBe(false);
    expect(got.structured).toMatchObject({
      timeline_id,
      start_seconds: 2,
      end_seconds: 5,
      answers: { hum: 'heard hum' },
    });
    const sent = await probeSent(env.dir, lastAudio().bytes);
    expect(Math.abs(sent.seconds - 3)).toBeLessThan(0.15);
  });
});
