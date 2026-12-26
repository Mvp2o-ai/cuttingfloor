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
  /** The sound, encoded small enough to send inline (mono FLAC). */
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

/** Asks every question about one stretch of sound in one call; retries rate limits and overload. */
export async function askHear(req: HearRequest): Promise<HearReply> {
  const names = Object.keys(req.questions);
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
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        // An answer that is not the JSON asked for is no answer: said per question below.
      }
      return {
        model: json.modelVersion ?? HEAR_MODEL,
        answers: Object.fromEntries(
          names.map((n) => [
            n,
            typeof parsed[n] === 'string' ? (parsed[n] as string) : '(no answer came back)',
          ]),
        ),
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
    throw new CfError(
      'engine_error',
      `The hearing model answered HTTP ${res.status}: ${detail.slice(0, 300)}`,
      { hint: 'Ask again shortly' },
    );
  }
}
