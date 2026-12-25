import { voiceCredits } from '@cuttingfloor/plans';
import { CfError } from '@cuttingfloor/schema';
import {
  AZURE_REGION,
  kokoroSpeaks,
  type PaidSpeech,
  type PaidVoice,
  voiceLocale,
  voiceTier,
} from './azure-speech.ts';
import type { ServerDeps } from './tool-set.ts';

// Paid voices (create.voiceover in a language Kokoro doesn't speak): which provider, whether the
// voice may be used, and who pays. Hosted, the server's own key is paid for by the caller in
// credits: from the account's ledger (through the gate, with its emails and top-up), or by Kazi
// for its callers (the result's _meta), and never by a given plan. A key the caller sent with
// the request, or any voice on a server without the gate (self-hosted), charges nothing here.

/** The paid speech an owner's call uses, and whether the server's own key pays for it. */
async function provider(
  deps: ServerDeps,
  owner: string,
): Promise<{ speech: PaidSpeech; own: boolean } | undefined> {
  const status = await deps.credentials.status(owner, 'azure');
  const key = status.configured ? await deps.credentials.resolve(owner, 'azure') : undefined;
  if (!key) return undefined;
  const rt = deps.runtime;
  return {
    speech: rt.paidSpeech(key, rt.config.azureRegion ?? AZURE_REGION),
    own: status.source === 'env' || status.source === 'secret',
  };
}

function notSetUp(mode: 'local' | 'hosted'): CfError {
  return new CfError('service_unavailable', 'Paid voices are not set up on this server', {
    hint:
      mode === 'local'
        ? 'Add AZURE_SPEECH_KEY=<key> (an Azure Speech resource) and AZURE_SPEECH_REGION to the .env next to compose.yaml, then docker compose up -d. Kokoro voices work without it'
        : "Use a Kokoro voice, or the user's own voice service: media.import its audio, then media.analyze transcript times the words",
  });
}

/** The paid voices this caller may use: languages Kokoro doesn't speak. */
export async function paidVoices(deps: ServerDeps, owner: string): Promise<PaidVoice[]> {
  const found = await provider(deps, owner);
  if (!found) throw notSetUp(deps.runtime.config.mode);
  return (await found.speech.voices()).filter((v) => !kokoroSpeaks(v.locale));
}

/** A paid voiceover, checked and priced: start() before the job, settle() once it is made. */
export interface PaidVoiceover {
  speech: PaidSpeech;
  /** Credits it costs when charged. */
  price: number;
  /** Refuses it before anything is made when the payer's credits don't cover it; Kazi is charged here. */
  start(): Promise<void>;
  /** Spends the credits once the audio exists (ref `<job id>-voice`): what the result says it cost. */
  settle(jobId: string): Promise<{ credits_used: number; credits_left?: number | null }>;
}

function short(price: number, left: number): CfError {
  return new CfError(
    'quota_exceeded',
    `This voiceover uses ${price} credits; the user has ${left}`,
    {
      hint: 'Nothing was made or spent; Kokoro voices, editing and exports keep working. Tell the user this voice can be made once they have the credits',
      detail: { price, credits_left: left },
    },
  );
}

const unreadable = () =>
  new CfError('service_unavailable', "The account's credits could not be read just now", {
    hint: 'Nothing was made or spent. Call again in a minute',
    detail: { retry: true, retry_after_seconds: 60 },
  });

export async function paidVoiceover(
  deps: ServerDeps,
  owner: string,
  voice: string,
  text: string,
): Promise<PaidVoiceover> {
  const found = await provider(deps, owner);
  if (!found) throw notSetUp(deps.runtime.config.mode);
  const locale = voiceLocale(voice);
  if (kokoroSpeaks(locale)) {
    throw new CfError('bad_request', `${voice} speaks a language the free voices speak`, {
      hint: 'Use a Kokoro voice for English, Spanish, French, Hindi, Italian, Brazilian Portuguese and Mandarin',
    });
  }
  const voices = await found.speech.voices();
  if (!voices.some((v) => v.name === voice)) {
    const same = voices.filter((v) => v.locale === locale).map((v) => `${v.name} (${v.gender})`);
    throw new CfError('bad_request', `No paid voice ${voice}`, {
      hint: same.length
        ? `Voices for ${locale}: ${same.join(', ')}`
        : `No voice for ${locale}; video://catalog/voices lists them all`,
    });
  }
  const price = voiceCredits(text, voiceTier(voice));
  const gate = deps.runtime.gate;
  const kazi = deps.payer === 'kazi' ? deps.kazi : undefined;
  const payer =
    !found.own || !gate ? 'none' : kazi ? 'kazi' : (await gate.given(owner)) ? 'none' : 'account';
  return {
    speech: found.speech,
    price,
    async start() {
      if (payer === 'kazi' && kazi) {
        if (kazi.left !== undefined && kazi.left < price) throw short(price, kazi.left);
        kazi.charged += price;
        if (kazi.left !== undefined) kazi.left -= price;
      } else if (payer === 'account' && gate) {
        const left = await gate.credits(owner);
        if (left === undefined) throw unreadable();
        if (left !== null && left < price) throw short(price, left);
      }
    },
    async settle(jobId) {
      if (payer === 'kazi') return { credits_used: price };
      if (payer !== 'account' || !gate) return { credits_used: 0 };
      try {
        const spent = await gate.spend(owner, `${jobId}-voice`, price, 'create.voiceover');
        return { credits_used: price, credits_left: spent.balance };
      } catch (error) {
        const left = (error as CfError).detail?.credits_left;
        if (error instanceof CfError && error.code === 'quota_exceeded' && typeof left === 'number')
          throw short(price, left);
        throw unreadable();
      }
    },
  };
}
