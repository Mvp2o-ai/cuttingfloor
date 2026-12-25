import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import type { VoiceTier } from '@cuttingfloor/plans';
import { CfError, PAID_VOICE_NAME } from '@cuttingfloor/schema';
import * as sdk from 'microsoft-cognitiveservices-speech-sdk';

// Azure Neural TTS, the paid voices behind create.voiceover for languages Kokoro doesn't speak.
// The server's own key (AZURE_SPEECH_KEY, region AZURE_SPEECH_REGION) goes to Azure and nowhere
// else: provider errors are never passed on, only our own words. Word times are the
// synthesizer's own WordBoundary events, so no transcription pass is needed (and Thai, written
// without spaces, gets its words from Azure).

export const AZURE_REGION = 'westeurope';

/** A paid voice, as video://catalog/voices lists it. */
export interface PaidVoice {
  name: string;
  locale: string;
  gender: string;
  tier: VoiceTier;
  /** The voice's name for people, e.g. "Salma". */
  display: string;
}

export interface SpokenWord {
  text: string;
  start_seconds: number;
  end_seconds: number;
}

/** What create.voiceover needs from a paid voice provider; tests stand in for Azure here. */
export interface PaidSpeech {
  /** Every voice the key can use. */
  voices(signal?: AbortSignal): Promise<PaidVoice[]>;
  /** Speaks `text` into `dest` (24 kHz mono WAV) and gives each word's time. */
  speak(request: {
    text: string;
    voice: string;
    speed: number;
    dest: string;
    signal: AbortSignal;
  }): Promise<SpokenWord[]>;
}

export type PaidSpeechFactory = (key: string, region: string) => PaidSpeech;

/** A voice's tier, by its name: Azure's HD voices are the Dragon HD family. */
export function voiceTier(name: string): VoiceTier {
  return /:DragonHD/i.test(name) ? 'hd' : 'standard';
}

/** The locale an Azure voice name starts with (ar-EG for ar-EG-SalmaNeural). */
export function voiceLocale(name: string): string {
  const parts = name.split('-');
  return parts.slice(0, parts.length - 1).join('-');
}

/**
 * Languages the free voice speaks: their Azure voices are refused, so a voice in them stays
 * free. Locale prefixes; pt-BR and zh-CN only (Kokoro speaks Brazilian Portuguese and Mandarin).
 */
export const KOKORO_LOCALES = ['en-', 'es-', 'fr-', 'hi-', 'it-', 'pt-BR', 'zh-CN'];

export function kokoroSpeaks(locale: string): boolean {
  return KOKORO_LOCALES.some((p) => (p.endsWith('-') ? locale.startsWith(p) : locale === p));
}

const VOICES_TTL_MS = 24 * 3_600_000;
const voiceLists = new Map<string, { at: number; list: Promise<PaidVoice[]> }>();

const escapeXml = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] as string,
  );

/** Ticks (100 ns) to seconds, to the millisecond. */
const seconds = (ticks: number) => Math.round(ticks / 10_000) / 1000;

function unavailable(what: string): CfError {
  return new CfError('service_unavailable', `The voice provider could not ${what} just now`, {
    hint: 'Nothing was charged. Call again in a minute',
    detail: { retry: true, retry_after_seconds: 60 },
  });
}

/** Azure, through its Speech SDK (synthesis) and REST (the voice list). */
export function azureSpeech(key: string, region: string): PaidSpeech {
  const host = `https://${region}.tts.speech.microsoft.com`;
  return {
    voices(signal) {
      const id = createHash('sha256').update(`${region}:${key}`).digest('hex');
      const cached = voiceLists.get(id);
      if (cached && Date.now() - cached.at < VOICES_TTL_MS) return cached.list;
      const list = (async () => {
        const response = await fetch(`${host}/cognitiveservices/voices/list`, {
          headers: { 'Ocp-Apim-Subscription-Key': key },
          ...(signal ? { signal } : {}),
        }).catch(() => undefined);
        if (!response?.ok) throw unavailable('list its voices');
        const raw = (await response.json()) as Array<{
          ShortName: string;
          Locale: string;
          Gender: string;
          DisplayName: string;
          LocalName?: string;
        }>;
        return raw
          .filter((v) => PAID_VOICE_NAME.test(v.ShortName))
          .map((v) => ({
            name: v.ShortName,
            locale: v.Locale,
            gender: v.Gender.toLowerCase(),
            tier: voiceTier(v.ShortName),
            display: v.DisplayName,
          }));
      })();
      voiceLists.set(id, { at: Date.now(), list });
      list.catch(() => voiceLists.delete(id));
      return list;
    },

    async speak({ text, voice, speed, dest, signal }) {
      // One retry on a failure that isn't the request's own fault (a dropped connection, a
      // throttle): failures are charged to Kazi callers, so they should be rare.
      for (let attempt = 0; ; attempt++) {
        try {
          return await synthesize(key, region, { text, voice, speed, dest, signal });
        } catch (error) {
          if (signal.aborted || attempt >= 1 || (error instanceof CfError && !error.detail?.retry))
            throw error;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    },
  };
}

async function synthesize(
  key: string,
  region: string,
  request: { text: string; voice: string; speed: number; dest: string; signal: AbortSignal },
): Promise<SpokenWord[]> {
  const config = sdk.SpeechConfig.fromSubscription(key, region);
  config.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Riff24Khz16BitMonoPcm;
  const synth = new sdk.SpeechSynthesizer(config, null);
  const words: SpokenWord[] = [];
  synth.wordBoundary = (_s, e) => {
    if (e.boundaryType !== sdk.SpeechSynthesisBoundaryType.Word) return;
    const start = seconds(e.audioOffset);
    words.push({
      text: e.text,
      start_seconds: start,
      end_seconds: seconds(e.audioOffset + e.duration),
    });
  };
  const locale = voiceLocale(request.voice);
  const said = escapeXml(request.text.replace(/\s+/g, ' ').trim());
  const rate = Math.round((request.speed - 1) * 100);
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}"><voice name="${request.voice}"><prosody rate="${rate >= 0 ? '+' : ''}${rate}%">${said}</prosody></voice></speak>`;
  const stop = () => synth.close();
  request.signal.addEventListener('abort', stop, { once: true });
  try {
    const result = await new Promise<sdk.SpeechSynthesisResult>((resolve, reject) =>
      synth.speakSsmlAsync(ssml, resolve, () => reject(unavailable('speak'))),
    );
    if (request.signal.aborted) throw new CfError('cancelled', 'The voiceover was cancelled');
    if (result.reason !== sdk.ResultReason.SynthesizingAudioCompleted) {
      const details = sdk.CancellationDetails.fromResult(result);
      // Our own words only: Azure's message can carry request details.
      if (
        details.ErrorCode === sdk.CancellationErrorCode.AuthenticationFailure ||
        details.ErrorCode === sdk.CancellationErrorCode.Forbidden
      ) {
        throw new CfError('service_unavailable', "The voice provider refused this server's key", {
          hint: 'A server fault that a retry will not fix. Tell the user; Kokoro voices still work',
        });
      }
      if (details.ErrorCode === sdk.CancellationErrorCode.BadRequestParameters) {
        throw new CfError(
          'bad_request',
          `The voice provider could not speak this text in ${request.voice}`,
          {
            hint: "Check the text is in the voice's language, then call again",
          },
        );
      }
      throw unavailable('speak');
    }
    await writeFile(request.dest, Buffer.from(result.audioData));
    return words;
  } finally {
    request.signal.removeEventListener('abort', stop);
    synth.close();
  }
}
