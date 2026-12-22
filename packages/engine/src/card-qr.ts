import { writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';

// The QR code that fades in over the last second of a review copy's end plate: it opens the link
// burnMark is given (the file's watch page). Dark modules on the brand's warm white, with the
// cut-square mark on a dark badge in the middle (error correction H carries the modules the badge
// covers). Drawn straight to a PPM, which ffmpeg overlays on the plate, so no image library is
// needed.

export type CardShape = 'landscape' | 'portrait' | 'square';

/**
 * Where the code sits on each end plate, in the plate's own pixels (1920x1080, 1080x1920,
 * 1080x1080; scripts/build-end-plate.ts keeps the words above it): the square's left, top and
 * side, centred near the bottom, above the strip a phone app's own buttons cover on a tall frame.
 */
export const CARD_QR: Record<CardShape, { x: number; y: number; size: number }> = {
  landscape: { x: 840, y: 788, size: 240 },
  portrait: { x: 390, y: 1380, size: 300 },
  square: { x: 435, y: 818, size: 210 },
};

/** Each plate's own size (scripts/build-end-plate.ts), which CARD_QR is measured in. */
const PLATE_SIZE: Record<CardShape, { w: number; h: number }> = {
  landscape: { w: 1920, h: 1080 },
  portrait: { w: 1080, h: 1920 },
  square: { w: 1080, h: 1080 },
};

/** The fewest pixels a module takes on the output, so a phone camera still reads it. */
const MIN_MODULE_PX = 3;
/** Quiet zone around the code, in modules. */
const QUIET = 2;

/**
 * Where the code goes on an output of `width`x`height`, once the plate is fitted to it: centred
 * on the plate's QR box, its bottom on the box's bottom, at whole pixels per module (at least
 * MIN_MODULE_PX), so it scans at small sizes too. Error correction H with the badge where that
 * fits; else M with no badge, a smaller code.
 */
export function qrSpot(
  shape: CardShape,
  width: number,
  height: number,
  text: string,
): { x: number; y: number; size: number; level: 'H' | 'M' } {
  const plate = PLATE_SIZE[shape];
  const box = CARD_QR[shape];
  const s = Math.min(width / plate.w, height / plate.h);
  const side = box.size * s;
  const cx = (width - plate.w * s) / 2 + (box.x + box.size / 2) * s;
  const bottom = (height - plate.h * s) / 2 + (box.y + box.size) * s;
  const modules = (level: 'H' | 'M') =>
    QRCode.create(text, { errorCorrectionLevel: level }).modules.size + 2 * QUIET;
  let level: 'H' | 'M' = 'H';
  let n = modules('H');
  if (Math.floor(side / n) < MIN_MODULE_PX) {
    level = 'M';
    n = modules('M');
  }
  const size = Math.max(MIN_MODULE_PX, Math.floor(side / n)) * n;
  const x = Math.round(Math.min(Math.max(0, cx - size / 2), width - size));
  const y = Math.round(Math.min(Math.max(0, bottom - size), height - size));
  return { x, y, size, level };
}

const BG = [0x08, 0x0a, 0x09] as const;
const INK = [0xf7, 0xf4, 0xee] as const;
const GREEN = [0x2b, 0xd6, 0x65] as const;

/**
 * Writes the code for `text` as a `size`-pixel square PPM: two modules of quiet zone around it,
 * and at level H the brand's badge in the middle (level M carries no badge).
 */
export async function writeCardQr(
  text: string,
  size: number,
  path: string,
  level: 'H' | 'M' = 'H',
): Promise<void> {
  const qr = QRCode.create(text, { errorCorrectionLevel: level });
  const n = qr.modules.size;
  const quiet = QUIET;
  const cell = size / (n + 2 * quiet);
  // The badge: about a fifth of the code's side, centred, on whole modules.
  const badge = Math.round(n / 5) | 1;
  const b0 = (n - badge) / 2;
  const pixels = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mx = x / cell - quiet;
      const my = y / cell - quiet;
      let colour: readonly number[] = INK;
      const inCode = mx >= 0 && my >= 0 && mx < n && my < n;
      if (level === 'H' && inCode && mx >= b0 && my >= b0 && mx < b0 + badge && my < b0 + badge) {
        // The mark, as in the brand's 32-unit square: a green triangle top left, an ink one
        // bottom right, on the dark badge.
        const u = ((mx - b0) / badge) * 32;
        const v = ((my - b0) / badge) * 32;
        colour = BG;
        if (u >= 4.4 && v >= 4.4 && u + v <= 28.8) colour = GREEN;
        else if (u <= 27.6 && v <= 27.6 && u + v >= 35.2) colour = INK;
      } else if (inCode && qr.modules.get(Math.floor(my), Math.floor(mx))) {
        colour = BG;
      }
      pixels.set(colour, (y * size + x) * 3);
    }
  }
  await writeFile(path, Buffer.concat([Buffer.from(`P6\n${size} ${size}\n255\n`), pixels]));
}
