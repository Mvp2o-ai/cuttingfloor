// Words in any script: where they start and end in written text, and how they join again. Most
// scripts put spaces between words; Chinese, Japanese, Thai, Lao, Khmer and Myanmar don't, and
// their words come from ICU's word breaks (Intl.Segmenter).

/** Scripts written without spaces between words (Thai, Lao, Khmer, Myanmar, Chinese, Japanese). */
export const UNSPACED =
  /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

const UNSPACED_START = new RegExp(`^${UNSPACED.source}`, 'u');
const UNSPACED_END = new RegExp(`${UNSPACED.source}[\\p{P}\\p{S}]*$`, 'u');

/** Whether two words in a row are written with nothing between them: both in an unspaced script. */
export function joinsWithoutSpace(before: string, after: string): boolean {
  return UNSPACED_END.test(before) && UNSPACED_START.test(after);
}

/** Words written in a row, as text: spaced, except between words of an unspaced script. */
export function joinWords(words: readonly string[]): string {
  let out = '';
  for (const [i, w] of words.entries()) {
    out += i && !joinsWithoutSpace(words[i - 1] as string, w) ? ` ${w}` : w;
  }
  return out;
}

/**
 * `text` cut into its words, each with its character range: on spaces, and runs of an
 * unspaced script on ICU's word breaks. Punctuation stays with the word before it (or the one
 * after, at the start), as a spaced word keeps its comma.
 */
function segments(text: string): Array<{ text: string; from: number; to: number }> {
  const out: Array<{ text: string; from: number; to: number }> = [];
  const breaker = new Intl.Segmenter(undefined, { granularity: 'word' });
  for (const m of text.matchAll(/\S+/gu)) {
    const chunk = m[0];
    const at = m.index;
    if (!UNSPACED.test(chunk)) {
      out.push({ text: chunk, from: at, to: at + chunk.length });
      continue;
    }
    let pending = '';
    let pendingFrom = at;
    const first = out.length;
    for (const s of breaker.segment(chunk)) {
      const from = at + s.index;
      const to = from + s.segment.length;
      const last = out[out.length - 1];
      if (s.isWordLike) {
        out.push({ text: pending + s.segment, from: pending ? pendingFrom : from, to });
        pending = '';
      } else if (last && out.length > first) {
        last.text += s.segment;
        last.to = to;
      } else {
        if (!pending) pendingFrom = from;
        pending += s.segment;
      }
    }
    if (pending) out.push({ text: pending, from: pendingFrom, to: at + chunk.length });
  }
  return out;
}

/** The words of written text: split on spaces, and unspaced scripts on their word breaks. */
export function splitWords(text: string): string[] {
  return segments(text).map((s) => s.text);
}

/** A piece of a word heard with its time (a whisper token). */
export interface TimedPiece {
  text: string;
  start_seconds: number;
  end_seconds: number;
}

/**
 * Pieces whose text is raw bytes (one character per byte, as read in latin1) as UTF-8 text. A
 * piece can end inside a letter (whisper splits Devanagari, Arabic or Thai letters between its
 * tokens); that letter's bytes move on to the next piece, so every piece is whole letters.
 */
export function decodePieces<P extends { text: string }>(pieces: readonly P[]): P[] {
  let carry = Buffer.alloc(0);
  return pieces.map((p, n) => {
    const bytes = Buffer.concat([carry, Buffer.from(p.text, 'latin1')]);
    let cut = bytes.length;
    if (n < pieces.length - 1) {
      for (let i = bytes.length - 1; i >= Math.max(0, bytes.length - 4); i--) {
        const b = bytes[i] as number;
        if ((b & 0xc0) === 0x80) continue;
        const need = b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 1;
        if (bytes.length - i < need) cut = i;
        break;
      }
    }
    carry = bytes.subarray(cut);
    return { ...p, text: bytes.subarray(0, cut).toString('utf8') };
  });
}

/**
 * Pieces heard in a row (whisper's tokens, a leading space where a word starts) grouped into
 * words with times: a word of an unspaced script split from a longer run gets the time of the
 * letters it covers, shared evenly within a piece. Each word lists the pieces it took from.
 */
export function groupPieces<P extends TimedPiece>(
  pieces: readonly P[],
): Array<{ text: string; start_seconds: number; end_seconds: number; pieces: P[] }> {
  // Spaced words first: a piece starting with a space starts one.
  const runs: P[][] = [];
  let spaced = true;
  for (const p of pieces) {
    // A piece of nothing but a space still ends the word before.
    if (!p.text.trim()) {
      spaced ||= p.text.length > 0;
      continue;
    }
    const last = runs[runs.length - 1];
    if (last && !spaced && !/^\s/u.test(p.text)) last.push(p);
    else runs.push([p]);
    spaced = /\s$/u.test(p.text);
  }
  const out: Array<{ text: string; start_seconds: number; end_seconds: number; pieces: P[] }> = [];
  for (const run of runs) {
    // The space that starts a word takes no time.
    const texts = run.map((p, i) => (i ? p.text : p.text.trimStart()));
    const text = texts.join('');
    // Each character's piece, to time a word by the letters it covers.
    const spans: Array<{ piece: P; from: number; to: number }> = [];
    let at = 0;
    for (const [i, p] of run.entries()) {
      const len = (texts[i] as string).length;
      spans.push({ piece: p, from: at, to: at + len });
      at += len;
    }
    const timeAt = (c: number, edge: 'start' | 'end'): number => {
      const s =
        spans.find((x) => (edge === 'start' ? c >= x.from && c < x.to : c > x.from && c <= x.to)) ??
        (spans[edge === 'start' ? 0 : spans.length - 1] as (typeof spans)[number]);
      const len = Math.max(1, s.to - s.from);
      const f = Math.min(1, Math.max(0, (c - s.from) / len));
      return s.piece.start_seconds + (s.piece.end_seconds - s.piece.start_seconds) * f;
    };
    for (const w of segments(text)) {
      const covered = spans.filter((x) => x.from < w.to && x.to > w.from).map((x) => x.piece);
      out.push({
        text: w.text,
        start_seconds: Math.round(timeAt(w.from, 'start') * 1000) / 1000,
        end_seconds: Math.round(timeAt(w.to, 'end') * 1000) / 1000,
        pieces: covered,
      });
    }
  }
  return out;
}
