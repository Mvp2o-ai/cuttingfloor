import { CfError } from '@cuttingfloor/schema';
import { pause, retryAfterMs } from './jev.ts';

// Google's Gemini, a model that hears audio itself (not a transcript): media.hear's questions are
// answered from the sound. The key stays here: it goes in the x-goog-api-key header and nowhere
// else, never into an error.

/** Pinned so an alias moving under us cannot change answers. */
export const HEAR_MODEL = 'gemini-4-neon';
export const GEMINI_URL = 'https://generativelanguage.googleapis.com';

export interface HearRequest {
  base: string;
  key: string;
  /** The sound, encoded small enough to send inline (mono MP3). */
  audio: Buffer;
  mimeType: string;
  seconds: number;
  questions: Record<string, string>;
  signal: AbortSignal;
}

export interface HearReply {
  model: string;
  answers: Record<string, string>;
}

/** What the model is told beside the sound: the questions, and that times count from its start. */
export function hearPrompt(seconds: number, questions: Record<string, string>): string {
  return [
    `This recording is ${seconds} seconds long; any time you give counts in seconds from its start.`,
    'Answer each question from the sound itself, as you hear it. When what a question asks about cannot be heard, say so.',
    'Questions, each under its name:',
    ...Object.entries(questions).map(([name, q]) => `${name}: ${q}`),
  ].join('\n');
}

/** The most audio one call sends inline: Gemini takes up to 20 MB a request, base64 included. */
export const INLINE_AUDIO_BYTES = 14 * 1024 ** 2;

/** Asks every question about one stretch of sound in one call; retries rate limits and overload. */
export async function askHear(req: HearRequest): Promise<HearReply> {
  const names = Object.keys(req.questions);
  if (req.audio.length > INLINE_AUDIO_BYTES) {
    throw new CfError(
      'limit_exceeded',
      `This stretch encodes to ${Math.round(req.audio.length / 1024 ** 2)} MB; one hearing sends up to ${INLINE_AUDIO_BYTES / 1024 ** 2} MB`,
      { hint: 'Name a shorter stretch with start_seconds and end_seconds' },
    );
  }
  const body = JSON.stringify({
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: req.mimeType, data: req.audio.toString('base64') } },
          { text: hearPrompt(req.seconds, req.questions) },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: Object.fromEntries(names.map((n) => [n, { type: 'STRING' }])),
        required: names,
      },
    },
  });
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${req.base}/v1beta/models/${HEAR_MODEL}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': req.key, 'content-type': 'application/json' },
        body,
        signal: req.signal,
      });
    } catch (error) {
      if (req.signal.aborted) throw new CfError('cancelled', 'Cancelled');
      if (attempt < 3) {
        await pause(attempt, req.signal);
        continue;
      }
      throw new CfError(
        'engine_error',
        `The hearing model is not reachable: ${(error as Error).message}`,
        { hint: 'Check the server can reach generativelanguage.googleapis.com, then ask again' },
      );
    }
    if (res.ok) {
      const json = (await res.json()) as {
        modelVersion?: string;
        promptFeedback?: { blockReason?: string };
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const first = json.candidates?.[0];
      const text = first?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      let parsed: Record<string, unknown> | undefined;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = undefined;
      }
      const missing = names.filter((n) => typeof parsed?.[n] !== 'string');
      // Nothing heard is a failure, never a result that looks like an answer.
      if (missing.length) {
        const why =
          json.promptFeedback?.blockReason ?? first?.finishReason ?? (first ? 'STOP' : 'none');
        throw new CfError(
          'engine_error',
          `The hearing model gave no answer to ${missing.join(', ')} (finish reason ${why})`,
          {
            detail: { provider: 'google', finish_reason: why },
            hint: 'Ask again; fewer questions or a shorter stretch can help',
          },
        );
      }
      return {
        model: json.modelVersion ?? HEAR_MODEL,
        answers: Object.fromEntries(names.map((n) => [n, parsed?.[n] as string])),
      };
    }
    const detail = await res.text().catch(() => '');
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await pause(attempt, req.signal, retryAfterMs(res.headers.get('retry-after')));
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      throw new CfError('credential_invalid', 'The hearing model refused the API key', {
        detail: { provider: 'google' },
        hint: 'Set a valid GOOGLE_API_KEY (Google AI Studio) and restart the server',
      });
    }
    if (res.status === 400 || res.status === 413) {
      throw new CfError(
        'bad_request',
        `The hearing model refused the request (HTTP ${res.status}): ${detail.slice(0, 300)}`,
        { hint: 'The stretch may be too long or its sound unreadable: name a shorter stretch' },
      );
    }
    throw new CfError(
      'engine_error',
      `The hearing model answered HTTP ${res.status}: ${detail.slice(0, 300)}`,
      { hint: 'Ask again shortly' },
    );
  }
}
