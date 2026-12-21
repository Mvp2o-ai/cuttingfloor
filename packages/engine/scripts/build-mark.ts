/**
 * Builds the cuttingfloor mark (packages/engine/assets/mark/mark.png): the words "Cutting Floor AI"
 * in warm white with a soft dark shadow, drawn as HTML and rendered to an alpha PNG by headless
 * Chrome. burnMark sets it, translucent, in the top right corner of every marked picture. The image
 * never runs this; it ships what this wrote.
 *
 *   node packages/engine/scripts/build-mark.ts --font-dir <dir with Archivo_600SemiBold.ttf>
 *     [--chrome <path>] [--work <dir>]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    'font-dir': { type: 'string' },
    chrome: {
      type: 'string',
      default:
        process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    },
    work: { type: 'string' },
  },
});
const fontDir = values['font-dir'];
if (!fontDir) throw new Error('--font-dir is required (Archivo SemiBold TTF)');

const OUT = new URL('../assets/mark/', import.meta.url).pathname;
const work = values.work ?? mkdtempSync(join(tmpdir(), 'cf-mark-'));
mkdirSync(OUT, { recursive: true });
mkdirSync(work, { recursive: true });

// The brand's warm white ink. Drawn opaque and large; burnMark scales it down and sets its
// opacity. The shadow is what keeps it readable on bright footage, so it is wide and soft, and
// the canvas leaves it room on every side (mark.ts MARK is this size).
const INK = '#F7F4EE';
const WIDTH = 740;
const HEIGHT = 160;
const page = join(work, 'mark.html');
writeFileSync(
  page,
  `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Archivo; font-weight: 600; src: url("${pathToFileURL(join(fontDir, 'Archivo_600SemiBold.ttf')).href}"); }
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; background: transparent; overflow: hidden; }
div { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-family: Archivo; font-weight: 600; font-size: 92px; letter-spacing: -0.01em; color: ${INK}; white-space: nowrap;
  text-shadow: 0 2px 3px rgba(0,0,0,0.55), 0 0 16px rgba(0,0,0,0.45), 0 0 30px rgba(0,0,0,0.25); }
</style><div>Cutting Floor AI</div>`,
);
execFileSync(values.chrome, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--default-background-color=00000000',
  '--virtual-time-budget=3000',
  `--window-size=${WIDTH},${HEIGHT}`,
  `--screenshot=${join(OUT, 'mark.png')}`,
  pathToFileURL(page).href,
]);
if (!values.work) rmSync(work, { recursive: true, force: true });
console.log(`wrote ${join(OUT, 'mark.png')} (${WIDTH}x${HEIGHT})`);
