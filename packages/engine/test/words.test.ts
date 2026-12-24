import { describe, expect, it } from 'vitest';
import { alignWords, decodePieces, groupPieces, joinWords, splitWords } from '../src/index.ts';

const piece = (text: string, start: number, end: number) => ({
  text,
  start_seconds: start,
  end_seconds: end,
});

describe('words', () => {
  it('splits spaced text on spaces and unspaced scripts on their word breaks', () => {
    expect(splitWords('Hola a todos, ¿qué tal?')).toEqual(['Hola', 'a', 'todos,', '¿qué', 'tal?']);
    // ICU's breaks, as the captions break lines: 大家 (everyone) and 好 (hello).
    expect(splitWords('大家好，今天我们去逛城市的市场。')).toEqual([
      '大家',
      '好，',
      '今天',
      '我们',
      '去',
      '逛',
      '城市',
      '的',
      '市场。',
    ]);
    expect(splitWords('「今天」我们')).toEqual(['「今天」', '我们']);
  });

  it('joins words with spaces, except between words of an unspaced script', () => {
    expect(joinWords(['大家好，', '今天', '我们', 'vlog', '很', '好'])).toBe(
      '大家好，今天我们 vlog 很好',
    );
    expect(joinWords(['Hola', 'a', 'todos,'])).toBe('Hola a todos,');
  });

  it('groups whisper token pieces into words, timing split pieces by their letters', () => {
    // As whisper.cpp gives them, one token a segment (-ml 1).
    const spaced = groupPieces([
      piece('', 0, 0.04),
      piece(' rec', 1.3, 1.49),
      piece('or', 1.49, 1.67),
      piece('rer', 1.67, 1.8),
      piece(' el', 1.8, 1.92),
      piece(',', 1.92, 2),
    ]);
    expect(spaced.map((w) => [w.text.trim(), w.start_seconds, w.end_seconds])).toEqual([
      ['recorrer', 1.3, 1.8],
      ['el,', 1.8, 2],
    ]);
    // A contraction or a number in several tokens stays one word.
    const english = groupPieces([
      piece(' don', 0.1, 0.3),
      piece("'t", 0.3, 0.4),
      piece(' 20', 0.5, 0.7),
      piece('26', 0.7, 0.9),
      piece('.', 0.9, 0.95),
    ]);
    expect(english.map((w) => [w.text, w.start_seconds, w.end_seconds])).toEqual([
      ["don't", 0.1, 0.4],
      ['2026.', 0.5, 0.95],
    ]);
    const chinese = groupPieces([
      piece('大家好', 0.08, 1.12),
      piece(',', 1.12, 1.33),
      piece('今天', 1.33, 1.62),
      piece('我们', 1.62, 1.92),
      piece('城', 2.52, 2.66),
      piece('市', 2.66, 2.82),
    ]);
    // One piece, two words: 大家 takes two of its three letters' time.
    expect(chinese.map((w) => [w.text, w.start_seconds, w.end_seconds])).toEqual([
      ['大家', 0.08, 0.773],
      ['好,', 0.773, 1.33],
      ['今天', 1.33, 1.62],
      ['我们', 1.62, 1.92],
      ['城市', 2.52, 2.82],
    ]);
  });

  it('puts letters split between whisper tokens back together', () => {
    // नमस्ते as whisper.cpp writes it: the first token ends inside न (E0 A4 A8).
    const bytes = Buffer.from(' नमस्ते दोस्तों', 'utf8');
    const raw = [
      bytes.subarray(0, 3),
      bytes.subarray(3, 10),
      bytes.subarray(10, 19),
      bytes.subarray(19),
    ];
    const pieces = decodePieces(raw.map((b, i) => piece(b.toString('latin1'), i, i + 1)));
    expect(pieces.map((p) => p.text).join('')).toBe(' नमस्ते दोस्तों');
    expect(pieces.every((p) => !p.text.includes('\uFFFD'))).toBe(true);
    // A piece left with only its space still starts the next word.
    expect(groupPieces(pieces).map((w) => w.text)).toEqual(['नमस्ते', 'दोस्तों']);
  });

  it('times the words of Chinese text as written from what was heard', () => {
    const heard = [
      // Heard as transcripts group them.
      piece('大家', 0.08, 0.773),
      piece('好,', 0.773, 1.33),
      piece('今天', 1.33, 1.62),
      piece('我们', 1.62, 1.92),
      piece('去', 1.92, 2.07),
      piece('逛', 2.07, 2.52),
      piece('城市', 2.52, 2.82),
      piece('的', 2.82, 2.97),
      piece('市场。', 2.97, 3.38),
    ].map((p) => ({ ...p, confidence: 0.9 }));
    const out = alignWords('大家好，今天我们去逛城市的市场。', heard);
    expect(out.map((w) => w.text).join('')).toBe('大家好，今天我们去逛城市的市场。');
    expect(out).toHaveLength(9);
    expect(out[0]).toMatchObject({ text: '大家', start_seconds: 0.08 });
    expect(out[6]).toMatchObject({ text: '城市', start_seconds: 2.52, end_seconds: 2.82 });
    expect(out.at(-1)).toMatchObject({ text: '市场。', end_seconds: 3.38 });
  });
});
