import { mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { CfError, VOICES } from '@cuttingfloor/schema';
import { BIN, heavyThreads, run } from './exec.ts';
import { download } from './fetch.ts';
import { alignTranscriptWords, SPEECH_MODELS } from './speech.ts';
import { sha256File, type Transcript, type TranscriptWord, transcribe } from './transcribe.ts';
import { joinWords, splitWords } from './words.ts';

// Local voiceover: Kokoro-82M v1.0 (Apache-2.0) through sherpa-onnx's offline TTS (CPU). The
// image ships the model (tools/models); anywhere else it downloads once into the models folder,
// checked against a pinned SHA-256, and unpacks there. Word timings come from transcribing the result and aligning it to the text given.

// sherpa-onnx re-packed this archive on 2026-10-26 (same files; new checksum and size), and every
// download of it failed the old pin until this one.
export const KOKORO = {
  name: 'kokoro-multi-lang-v1_0',
  url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2',
  sha256: '60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4',
  bytes: 349_886_476,
} as const;

export type Voice = (typeof VOICES)[number];

/** The model's speakers in speaker-id order (its own metadata, id2speaker). */
const SPEAKERS = [
  ...[
    'alloy',
    'aoede',
    'bella',
    'heart',
    'jessica',
    'kore',
    'nicole',
    'nova',
    'river',
    'sarah',
    'sky',
  ].map((n) => `af_${n}`),
  ...['adam', 'echo', 'eric', 'fenrir', 'liam', 'michael', 'onyx', 'puck', 'santa'].map(
    (n) => `am_${n}`,
  ),
  ...['alice', 'emma', 'isabella', 'lily'].map((n) => `bf_${n}`),
  ...['daniel', 'fable', 'george', 'lewis'].map((n) => `bm_${n}`),
  'ef_dora',
  'em_alex',
  'ff_siwis',
  'hf_alpha',
  'hf_beta',
  'hm_omega',
  'hm_psi',
  'if_sara',
  'im_nicola',
  ...['alpha', 'gongitsune', 'nezumi', 'tebukuro'].map((n) => `jf_${n}`),
  'jm_kumo',
  'pf_dora',
  'pm_alex',
  'pm_santa',
  ...['xiaobei', 'xiaoni', 'xiaoxiao', 'xiaoyi'].map((n) => `zf_${n}`),
  ...['yunjian', 'yunxi', 'yunxia', 'yunyang'].map((n) => `zm_${n}`),
  'em_santa',
];

/**
 * Each voice's language, by its first letter: whisper's code (to time its words) and how
 * sherpa-onnx reads the text: English and Chinese from lexicons (Chinese with English words in
 * it, and its rules for dates, numbers and phone numbers), the rest through espeak-ng.
 */
const LANGUAGES: Record<string, { whisper: string; read: (model: string) => string[] }> = {
  a: { whisper: 'en', read: (m) => [`--kokoro-lexicon=${join(m, 'lexicon-us-en.txt')}`] },
  b: { whisper: 'en', read: (m) => [`--kokoro-lexicon=${join(m, 'lexicon-gb-en.txt')}`] },
  e: { whisper: 'es', read: () => ['--kokoro-lang=es'] },
  f: { whisper: 'fr', read: () => ['--kokoro-lang=fr'] },
  h: { whisper: 'hi', read: () => ['--kokoro-lang=hi'] },
  i: { whisper: 'it', read: () => ['--kokoro-lang=it'] },
  p: { whisper: 'pt', read: () => ['--kokoro-lang=pt-br'] },
  z: {
    whisper: 'zh',
    read: (m) => [
      `--kokoro-lexicon=${join(m, 'lexicon-zh.txt')},${join(m, 'lexicon-us-en.txt')}`,
      `--tts-rule-fsts=${['date-zh.fst', 'phone-zh.fst', 'number-zh.fst'].map((f) => join(m, f)).join(',')}`,
    ],
  },
};

function languageOf(voice: Voice): (typeof LANGUAGES)[string] {
  const language = LANGUAGES[voice[0] as string];
  if (!language) throw new CfError('bad_request', `No voice ${voice}`);
  return language;
}

/** whisper's code for the language a voice speaks. */
export function voiceLanguage(voice: Voice): string {
  return languageOf(voice).whisper;
}

const unpacking = new Map<string, Promise<string>>();

/** The unpacked Kokoro model folder, downloading it the first time. */
export function ensureVoiceModel(
  dir: string,
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
): Promise<string> {
  const target = join(dir, KOKORO.name);
  const pending = unpacking.get(target);
  if (pending) return pending;
  const work = (async () => {
    try {
      await stat(join(target, 'model.onnx'));
      return target;
    } catch {
      // not there yet
    }
    await mkdir(dir, { recursive: true });
    const archive = join(dir, `${KOKORO.name}.tar.bz2.part`);
    await download(KOKORO.url, archive, {
      maxBytes: KOKORO.bytes + 1024,
      timeoutMs: 30 * 60_000,
      allowPrivate: false,
      ...(options.signal ? { signal: options.signal } : {}),
      onProgress: (bytes) => options.onProgress?.(Math.min(1, bytes / KOKORO.bytes)),
    });
    try {
      if ((await sha256File(archive)) !== KOKORO.sha256) {
        throw new CfError('engine_error', 'The voice model failed its checksum', {
          hint: "The download no longer matches its pinned checksum: a server fault that a retry won't fix. Tell the user",
        });
      }
      const scratch = await mkdtemp(join(dir, '.unpack-'));
      try {
        await run(BIN.tar, ['-xjf', archive, '-C', scratch, '--no-same-owner'], {
          timeoutMs: 10 * 60_000,
        });
        await rename(join(scratch, KOKORO.name), target);
      } finally {
        await rm(scratch, { recursive: true, force: true });
      }
    } finally {
      await rm(archive, { force: true });
    }
    return target;
  })();
  unpacking.set(target, work);
  return work.finally(() => unpacking.delete(target));
}

/** Speaks `text` in a Kokoro voice into `dest` (24 kHz mono WAV). */
export async function speak(
  text: string,
  dest: string,
  options: {
    voice: Voice;
    speed: number;
    modelsDir: string;
    signal?: AbortSignal;
    onProgress?: (fraction: number, message: string) => void;
  },
): Promise<void> {
  const sid = SPEAKERS.indexOf(options.voice);
  if (sid < 0 || !VOICES.includes(options.voice)) {
    throw new CfError('bad_request', `No voice ${options.voice}`);
  }
  const language = languageOf(options.voice);
  const model = await ensureVoiceModel(options.modelsDir, {
    ...(options.signal ? { signal: options.signal } : {}),
    onProgress: (f) => options.onProgress?.(0.5 * f, 'downloading the voice model'),
  });
  options.onProgress?.(0.5, 'speaking');
  // One argument, never read as an option.
  const said = text.replace(/\s+/g, ' ').trim();
  await run(
    BIN.tts,
    [
      `--num-threads=${heavyThreads(4)}`,
      `--kokoro-model=${join(model, 'model.onnx')}`,
      `--kokoro-voices=${join(model, 'voices.bin')}`,
      `--kokoro-tokens=${join(model, 'tokens.txt')}`,
      `--kokoro-data-dir=${join(model, 'espeak-ng-data')}`,
      ...language.read(model),
      `--sid=${sid}`,
      `--speed=${options.speed}`,
      `--output-filename=${dest}`,
      said.startsWith('-') ? ` ${said}` : said,
    ],
    {
      heavy: true,
      timeoutMs: 30 * 60_000,
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );
}

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The words of `text` with times from a transcript of it being spoken: an edit-distance
 * alignment of the two word lists, so the result keeps the text exactly as given; words the
 * transcript missed share the time between their neighbours.
 */
export function alignWords(text: string, heard: TranscriptWord[]): TranscriptWord[] {
  const words = splitWords(text).filter((w) => norm(w));
  const n = words.length;
  const m = heard.length;
  if (!n) return [];
  // cost[i][j]: aligning the first i words with the first j heard ones.
  const cost = Array.from({ length: n + 1 }, (_, i) => {
    const row = new Uint32Array(m + 1);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= m; j++) (cost[0] as Uint32Array)[j] = j;
  for (let i = 1; i <= n; i++) {
    const row = cost[i] as Uint32Array;
    const prev = cost[i - 1] as Uint32Array;
    const a = norm(words[i - 1] as string);
    for (let j = 1; j <= m; j++) {
      const same = a === norm((heard[j - 1] as TranscriptWord).text) ? 0 : 1;
      row[j] = Math.min(
        (prev[j - 1] as number) + same,
        (prev[j] as number) + 1,
        (row[j - 1] as number) + 1,
      );
    }
  }
  const match: Array<TranscriptWord | undefined> = new Array(n);
  for (let i = n, j = m; i > 0; ) {
    const here = (cost[i] as Uint32Array)[j] as number;
    if (j > 0) {
      const same = norm(words[i - 1] as string) === norm((heard[j - 1] as TranscriptWord).text);
      if (here === ((cost[i - 1] as Uint32Array)[j - 1] as number) + (same ? 0 : 1)) {
        match[i - 1] = heard[j - 1];
        i -= 1;
        j -= 1;
        continue;
      }
      if (here === ((cost[i] as Uint32Array)[j - 1] as number) + 1) {
        j -= 1;
        continue;
      }
    }
    i -= 1;
  }
  const out: TranscriptWord[] = words.map((w, i) => {
    const h = match[i];
    return h
      ? {
          text: w,
          start_seconds: h.start_seconds,
          end_seconds: h.end_seconds,
          confidence: h.confidence,
        }
      : { text: w, start_seconds: Number.NaN, end_seconds: Number.NaN, confidence: 0 };
  });
  // Unheard runs share the gap between the heard words around them.
  const total = heard.length ? (heard[heard.length - 1] as TranscriptWord).end_seconds : 0;
  for (let i = 0; i < n; ) {
    if (!Number.isNaN((out[i] as TranscriptWord).start_seconds)) {
      i += 1;
      continue;
    }
    let k = i;
    while (k < n && Number.isNaN((out[k] as TranscriptWord).start_seconds)) k += 1;
    const from = i > 0 ? (out[i - 1] as TranscriptWord).end_seconds : 0;
    const to = k < n ? (out[k] as TranscriptWord).start_seconds : Math.max(total, from);
    const step = (to - from) / (k - i);
    for (let x = i; x < k; x++) {
      const w = out[x] as TranscriptWord;
      w.start_seconds = Math.round((from + step * (x - i)) * 1000) / 1000;
      w.end_seconds = Math.round((from + step * (x - i + 1)) * 1000) / 1000;
    }
    i = k;
  }
  return out;
}

/**
 * Word timings for spoken `text` in `file`: whisper places the words roughly, then, in English,
 * forced alignment moves each one's edges to where its letters sound (the text is known exactly).
 */
export async function voiceWords(
  file: string,
  text: string,
  options: {
    /** whisper's code for the language spoken. */
    language: string;
    modelsDir: string;
    signal?: AbortSignal;
    onProgress?: (fraction: number, message: string) => void;
  },
): Promise<Transcript> {
  // The text is known, so in English the smallest model is enough to place it; tiny hears other
  // languages too poorly to match (Hindi came back as English words), so they take small.
  const english = options.language === 'en';
  const model = english ? 'tiny' : 'small';
  const heard = await transcribe(file, {
    model,
    modelsDir: options.modelsDir,
    language: options.language,
    align: false,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
  });
  const rough = alignWords(text, heard.words);
  const aligned = english && rough.length > 0;
  const words = aligned
    ? await alignTranscriptWords(file, rough, options.signal ? { signal: options.signal } : {})
    : rough.map((w) => ({ ...w, timing_confidence: null }));
  return {
    model,
    language: options.language,
    text: joinWords(words.map((w) => w.text)),
    aligned_by: aligned ? SPEECH_MODELS.align.name : null,
    words,
  };
}
