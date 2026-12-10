import { barToBeats, beatsToBar, beatsToSeconds, secondsToBeats } from '@cuttingfloor/core';
import type { ScoreDoc } from '@cuttingfloor/schema';
import type { Grid } from './sound-axes.ts';

// A score's length and its bar and beat lines in seconds, for pictures drawn on the spectrogram's
// axes (sound-axes.ts).

/** Where a score's music ends, in beats: the last region's end or the last note's, whichever is later. */
export function scoreEndBeats(doc: ScoreDoc): number {
  let end = 0;
  for (const part of doc.parts) {
    for (const region of part.regions) {
      if (region.type === 'notes') {
        end = Math.max(end, region.start + region.length);
        for (const n of doc.sources[region.source]?.notes ?? []) {
          if (n.at >= region.offset && n.at < region.offset + region.length) {
            end = Math.max(end, region.start + (n.at - region.offset) + n.length);
          }
        }
      } else if (region.fit_beats) {
        end = Math.max(end, region.start + region.fit_beats);
      } else {
        const startS = beatsToSeconds(doc.tempo, region.start);
        end = Math.max(end, secondsToBeats(doc.tempo, startS + (region.until - region.from)));
      }
    }
  }
  return end;
}

/** The bar and beat lines of a score over [fromBeats, untilBeats), in seconds (beats are the meter's own unit). */
export function scoreGrid(
  doc: ScoreDoc,
  fromBeats: number,
  untilBeats: number,
): Grid & { barBeats: number[] } {
  const meters = [...doc.meter].sort((a, b) => a.bar - b.bar);
  const bars: Grid['bars'] = [];
  const barBeats: number[] = [];
  const beats: number[] = [];
  let bar = beatsToBar(doc.meter, fromBeats).bar;
  for (;;) {
    const at = barToBeats(doc.meter, bar);
    if (at >= untilBeats - 1e-9) break;
    const meter = meters.findLast((m) => m.bar <= bar) ?? meters[0];
    if (!meter) break;
    const unit = 4 / meter.unit;
    for (let k = 0; k < meter.beats; k++) {
      const b = at + k * unit;
      if (b >= fromBeats - 1e-9 && b < untilBeats - 1e-9) beats.push(beatsToSeconds(doc.tempo, b));
    }
    if (at >= fromBeats - 1e-9) {
      bars.push({ bar, seconds: beatsToSeconds(doc.tempo, at) });
      barBeats.push(at);
    }
    bar += 1;
  }
  return { bars, beats, barBeats };
}
