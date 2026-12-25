import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { LocalCredentialStore } from '@cuttingfloor/credentials';
import { voiceCredits } from '@cuttingfloor/plans';
import { createServer, type KaziPay, type PaidSpeech } from '@cuttingfloor/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { call, connectTo, settled, type TestEnv, testRuntime } from './helpers.ts';

// create.voiceover in a language Kokoro doesn't speak, on a stand-in for Azure: the voice is
// checked against the provider's list, its price is the characters spoken, the account pays once
// the audio exists (refused before anything is made when its credits don't cover it), Kazi's
// callers are charged in _meta, given plans and keys the caller brings pay nothing, and the
// provider's word times are the transcript.

const exec = promisify(execFile);
const ffmpeg = await exec('ffmpeg', ['-version']).then(
  () => true,
  () => false,
);
if (!ffmpeg && process.env.CUTTINGFLOOR_REQUIRE_ENGINES) throw new Error('FFmpeg is required');

const TEXT = 'مرحبا بكم في كاتينغ فلور';
const VOICE = 'ar-EG-SalmaNeural';
const PRICE = voiceCredits(TEXT, 'standard');

/** One second of silence, 24 kHz mono 16-bit, as Azure's Riff24Khz16BitMonoPcm. */
function wav(): Buffer {
  const samples = 24_000;
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24_000, 24);
  b.writeUInt32LE(48_000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples * 2, 40);
  return b;
}

/** A finished job's result (the job's error, if it failed). */
async function result<T>(c: Awaited<ReturnType<typeof connectTo>>, jobId: string): Promise<T> {
  const job = await settled<{ result?: T; error?: unknown }>(c, jobId);
  if (!job.result) throw new Error(`job ${jobId}: ${JSON.stringify(job.error)}`);
  return job.result;
}

let env: TestEnv;
let spoken: Array<{ text: string; voice: string; key: string }>;
let balances: Map<string, number | null>;
let given: Set<string>;
let spends: Array<{ owner: string; ref: string; credits: number }>;

const standIn = (key: string): PaidSpeech => ({
  voices: async () => [
    { name: VOICE, locale: 'ar-EG', gender: 'female', tier: 'standard', display: 'Salma' },
    {
      name: 'ar-EG-ShakirNeural',
      locale: 'ar-EG',
      gender: 'male',
      tier: 'standard',
      display: 'Shakir',
    },
    {
      name: 'en-US-AvaNeural',
      locale: 'en-US',
      gender: 'female',
      tier: 'standard',
      display: 'Ava',
    },
  ],
  speak: async ({ text, voice, dest }) => {
    spoken.push({ text, voice, key });
    await writeFile(dest, wav());
    return [
      { text: 'مرحبا', start_seconds: 0.05, end_seconds: 0.4 },
      { text: 'بكم', start_seconds: 0.4, end_seconds: 0.6 },
    ];
  },
});

beforeEach(async () => {
  env = await testRuntime({ mode: 'hosted' });
  spoken = [];
  balances = new Map();
  given = new Set();
  spends = [];
  env.runtime.paidSpeech = standIn;
  env.runtime.useGate({
    exempt: async (owner) => given.has(owner),
    balance: async (owner) => balances.get(owner) ?? 0,
    spend: async (owner, ref, credits) => {
      if (!spends.some((s) => s.ref === ref)) {
        spends.push({ owner, ref, credits });
        balances.set(owner, (balances.get(owner) ?? 0) - credits);
      }
      return { balance: balances.get(owner) ?? 0 };
    },
  });
});

function client(owner: string, options: { env?: NodeJS.ProcessEnv; kazi?: KaziPay } = {}) {
  return connectTo(
    createServer({
      runtime: env.runtime,
      credentials: new LocalCredentialStore(
        options.env ?? { AZURE_SPEECH_KEY: 'server-key' },
        false,
      ),
      owner: () => owner,
      ...(options.kazi ? { payer: 'kazi' as const, kazi: options.kazi } : {}),
    }),
  );
}

describe('paid voices', () => {
  it('refuses them on a server without a key, pointing at the free voices', async () => {
    const c = await client('alice', { env: {} });
    const res = await call(c, 'create.voiceover', { text: TEXT, voice: VOICE });
    expect(res.isError).toBe(true);
    expect(res.structured).toMatchObject({ code: 'service_unavailable' });
    expect(spoken).toHaveLength(0);
  });

  it('refuses a voice the provider lacks, naming its locale’s voices, and a Kokoro language', async () => {
    balances.set('alice', 5);
    const c = await client('alice');
    const missing = await call(c, 'create.voiceover', { text: TEXT, voice: 'ar-EG-NobodyNeural' });
    expect(missing.structured).toMatchObject({ code: 'bad_request' });
    expect(String(missing.structured.hint)).toContain('ar-EG-SalmaNeural (female)');
    const english = await call(c, 'create.voiceover', { text: 'Hello', voice: 'en-US-AvaNeural' });
    expect(english.structured).toMatchObject({ code: 'bad_request' });
    expect(spoken).toHaveLength(0);
  });

  it('refuses before anything is made when the credits do not cover it', async () => {
    balances.set('poor', PRICE / 2);
    const c = await client('poor');
    const res = await call(c, 'create.voiceover', { text: TEXT, voice: VOICE });
    expect(res.structured).toMatchObject({
      code: 'quota_exceeded',
      detail: { price: PRICE, credits_left: PRICE / 2 },
    });
    expect(spoken).toHaveLength(0);
    expect(spends).toHaveLength(0);
  });

  it.skipIf(!ffmpeg)(
    'speaks, times the words, spends the price once, and the same recipe again costs nothing',
    async () => {
      balances.set('alice', 1);
      const c = await client('alice');
      const started = await call(c, 'create.voiceover', { text: TEXT, voice: VOICE });
      expect(started.isError).toBe(false);
      const made = await result<{ media_id: string; credits_used: number; credits_left: number }>(
        c,
        String(started.structured.job_id),
      );
      expect(made).toMatchObject({ credits_used: PRICE, credits_left: 1 - PRICE });
      expect(spoken).toEqual([{ text: TEXT, voice: VOICE, key: 'server-key' }]);
      expect(spends).toEqual([
        { owner: 'alice', ref: `${String(started.structured.job_id)}-voice`, credits: PRICE },
      ]);
      const got = await call(c, 'media.get', { media_id: made.media_id, include: ['transcript'] });
      const transcript = JSON.stringify(got.structured);
      expect(transcript).toContain('"text":"مرحبا","start_seconds":0.05,"end_seconds":0.4');

      const again = await call(c, 'create.voiceover', { text: TEXT, voice: VOICE });
      const second = await result<{ credits_used: number }>(c, String(again.structured.job_id));
      expect(second.credits_used).toBe(0);
      expect(spoken).toHaveLength(1);
      expect(spends).toHaveLength(1);
    },
  );

  it.skipIf(!ffmpeg)(
    'charges a Kazi caller in _meta, from its Kazi credits, not the account',
    async () => {
      const kazi: KaziPay = { left: 3, charged: 0 };
      const c = await client('kazi-user', { kazi });
      const res = (await c.callTool({
        name: 'create.voiceover',
        arguments: { text: TEXT, voice: VOICE },
      })) as { _meta?: Record<string, unknown>; structuredContent: Record<string, unknown> };
      expect(res._meta?.['ai.apifunnel/credits']).toBe(PRICE);
      const made = await result<{ credits_used: number; credits_left?: number }>(
        c,
        String(res.structuredContent.job_id),
      );
      expect(made.credits_used).toBe(PRICE);
      expect(made.credits_left).toBeUndefined();
      expect(spends).toHaveLength(0);

      const broke = await client('kazi-broke', { kazi: { left: 0, charged: 0 } });
      const refused = await call(broke, 'create.voiceover', { text: `${TEXT}!`, voice: VOICE });
      expect(refused.structured).toMatchObject({ code: 'quota_exceeded' });
    },
  );

  it.skipIf(!ffmpeg)('charges nothing to a given plan', async () => {
    given.add('staff');
    const staff = await client('staff');
    const a = await call(staff, 'create.voiceover', { text: TEXT, voice: VOICE });
    expect(
      (await result<{ credits_used: number }>(staff, String(a.structured.job_id))).credits_used,
    ).toBe(0);
    expect(spends).toHaveLength(0);
  });

  it('lists the voices for other languages in video://catalog/voices', async () => {
    const c = await client('alice');
    const read = await c.readResource({ uri: 'video://catalog/voices' });
    const body = JSON.parse(String((read.contents[0] as { text: string }).text)) as {
      voices: Array<{ name: string }>;
    };
    expect(body.voices.map((v) => v.name)).toEqual([VOICE, 'ar-EG-ShakirNeural']);
  });
});
