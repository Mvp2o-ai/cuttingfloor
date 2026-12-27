import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BIN, run } from '@cuttingfloor/engine';
import {
  CfError,
  HEAR_LIMITS,
  MediaHearInput,
  MediaHearResult,
  withJob,
} from '@cuttingfloor/schema';
import { askHear, GEMINI_URL } from '../gemini.ts';
import { admitJob } from '../meter.ts';
import { guard, jobReply, ok } from '../result.ts';
import { checkSound, withSound } from '../sound.ts';
import type { ServerDeps, ToolHost } from '../tool-set.ts';

// media.hear: questions in words about a stretch of sound, answered by a model that hears the
// sound itself (Gemini), not a transcript of it. For agents whose own model takes no audio.

const r3 = (x: number) => Math.round(x * 1000) / 1000;

export const HEAR_NOTE =
  'The answers are what the model heard, in its words: a description, not a measurement. Its times count from start_seconds. It hears sound up to about 8 kHz (it listens at 16 kHz, in mono).';

function hearKeyRequired(): CfError {
  return new CfError('credential_required', 'media.hear needs a Google AI API key on this server', {
    detail: { provider: 'google', env: 'GOOGLE_API_KEY' },
    hint: 'Add GOOGLE_API_KEY=<key> (from aistudio.google.com) to the .env next to compose.yaml, then docker compose up -d',
  });
}

export function registerHearTools(server: ToolHost, deps: ServerDeps): void {
  const rt = deps.runtime;

  server.registerTool(
    'media.hear',
    {
      title: 'Hear a sound and answer questions about it',
      description: [
        "Answer your questions in words about how a video, an audio file or an edit sounds, from the sound itself rather than a transcript: a rhythm and how regular it is, a hum or whine, a room's tone, noise, something starting and stopping, how a voice sounds, what is going on. A model that hears audio listens to the stretch you name and answers each question.",
        `Up to ${HEAR_LIMITS.questions} questions a call, all answered from one hearing of up to ${HEAR_LIMITS.seconds / 60} minutes (start_seconds to end_seconds). Each answer is the model's description, not a measurement; times in it count from start_seconds. It listens at 16 kHz in mono, so sound above about 8 kHz and stereo placement are not heard. Levels, onset times, pitch and tempo as numbers are media.analyze's.`,
        "With media_id, it hears the file; with timeline_id, the edit's mix as it plays (cuts, gaps, levels and effects). A source or range with no sound fails with no_audio, naming it.",
        'Long-running: returns a task, or a job_id for job.get.',
      ].join('\n'),
      inputSchema: MediaHearInput,
      outputSchema: withJob(MediaHearResult),
      annotations: {
        title: 'Hear a sound and answer questions about it',
        // A long run queues a job, which counts as a write.
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    guard(async (args) => {
      const owner = deps.owner();
      const store = rt.jobs.store;
      if (!(await deps.credentials.status(owner, 'google')).configured) throw hearKeyRequired();
      const names = Object.keys(args.questions);
      if (!names.length || names.length > HEAR_LIMITS.questions) {
        throw new CfError(
          'bad_request',
          `media.hear takes 1 to ${HEAR_LIMITS.questions} questions; got ${names.length}`,
          {
            hint: names.length
              ? 'Split the questions across calls over the same stretch'
              : 'questions: {rhythm: "How often does the sound start, and is it regular?"}',
          },
        );
      }
      if (
        args.start_seconds !== undefined &&
        args.end_seconds !== undefined &&
        args.end_seconds <= args.start_seconds
      ) {
        throw new CfError('bad_request', 'end_seconds must come after start_seconds');
      }
      if (args.idempotency_key) {
        const existing = await store.findIdempotent(owner, 'media.hear', args.idempotency_key);
        if (existing) return jobReply(existing);
      }
      const ref = {
        ...(args.media_id ? { media_id: args.media_id } : { timeline_id: args.timeline_id }),
        start_seconds: args.start_seconds,
        end_seconds: args.end_seconds,
      };
      // Fails with no_audio, naming the source, before any job exists.
      const { plan, seconds } = await checkSound(rt, owner, ref);
      if (seconds > HEAR_LIMITS.seconds) {
        throw new CfError(
          'limit_exceeded',
          `media.hear hears up to ${HEAR_LIMITS.seconds / 60} minutes a call; this is ${Math.round(seconds)} s`,
          {
            hint: `Name a stretch with start_seconds and end_seconds, at most ${HEAR_LIMITS.seconds} s`,
          },
        );
      }
      const admit = await admitJob(deps.limits);
      const job = await store.create({
        owner,
        tool: 'media.hear',
        meta: args.media_id
          ? { media: args.media_id }
          : { timeline_id: args.timeline_id as string },
        statusMessage: 'hear: starting',
        ...(args.idempotency_key ? { idempotencyKey: args.idempotency_key } : {}),
      });
      rt.jobs.start(
        job,
        async ({ signal, progress }) => {
          const key = await deps.credentials.resolve(owner, 'google');
          if (!key) throw hearKeyRequired();
          if (plan.kind === 'timeline') progress(0.01, 'hear: rendering the mix');
          const heard = await withSound(rt, owner, ref, { signal }, async (sound) => {
            const dir = await mkdtemp(join(tmpdir(), 'cf-hear-'));
            try {
              // MP3 at 48 kbps, mono 16 kHz: the model listens at 16 kHz anyway, and 20 minutes
              // stays about 7 MB, well inside one inline request.
              const out = join(dir, 'sound.mp3');
              progress(0.05, 'hear: preparing the sound');
              await run(
                BIN.ffmpeg,
                [
                  '-v',
                  'error',
                  '-nostdin',
                  ...(sound.from !== undefined ? ['-ss', String(sound.from)] : []),
                  ...(sound.until !== undefined ? ['-to', String(sound.until)] : []),
                  '-i',
                  sound.file,
                  '-map',
                  '0:a:0',
                  '-ac',
                  '1',
                  '-ar',
                  '16000',
                  '-c:a',
                  'libmp3lame',
                  '-b:a',
                  '48k',
                  out,
                ],
                { signal },
              );
              const start = r3((sound.from ?? 0) + sound.shift);
              const end = r3(start + seconds);
              progress(0.2, 'hear: listening');
              const reply = await askHear({
                base: rt.config.geminiUrl ?? GEMINI_URL,
                key,
                audio: await readFile(out),
                mimeType: 'audio/mp3',
                seconds: r3(seconds),
                questions: args.questions,
                signal,
              });
              return { ...reply, start, end };
            } finally {
              await rm(dir, { recursive: true, force: true });
            }
          });
          return ok({
            ...(args.media_id ? { media_id: args.media_id } : { timeline_id: args.timeline_id }),
            model: heard.model,
            start_seconds: heard.start,
            end_seconds: heard.end,
            answers: heard.answers,
            note: HEAR_NOTE,
          }) as never;
        },
        // It waits on the hearing model, with this server's own key: render nodes hold none.
        { ...admit, lane: 'remote', work: seconds },
      );
      return jobReply(job);
    }),
  );
}
