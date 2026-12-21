/**
 * Builds the review copy's end plates (packages/engine/assets/mark/end-<shape>.mp4, one each for
 * landscape 1920x1080, portrait 1080x1920 and square 1080x1080) and their timing
 * (end-plate.json): an editing-room floor seen at a slight angle, warm and dimly lit, with the
 * letters of "Cutting Floor. AI editing… solved." lying scattered on it. As the voice says each
 * word, its letters lift off the floor and stream into place; the last period lands with the
 * ping. The bottom stays clear for the file's QR code, which burnMark fades in over the last
 * second (src/card-qr.ts CARD_QR). Drawn as HTML, rendered frame by frame in headless Chrome and
 * encoded with ffmpeg. The image never runs this; it ships what this wrote.
 *
 * The voice is a take with its word timings: <take>.mp3 (voice and ping, mixed) and <take>.json
 * ({ words: [{ word, start, end }], ping }); both are copied in as end-voice.mp3 and
 * end-voice.json, so the plates can be made again from the shipped take alone.
 *
 *   node packages/engine/scripts/build-end-plate.ts --font-dir <dir with Archivo_800ExtraBold.ttf>
 *     [--take <path to take .mp3, its .json beside it>] [--chrome <path>] [--work <dir>]
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { CARD_QR, type CardShape } from '../src/card-qr.ts';

const { values } = parseArgs({
  options: {
    'font-dir': { type: 'string' },
    take: { type: 'string' },
    chrome: {
      type: 'string',
      default:
        process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    },
    ffmpeg: { type: 'string', default: 'ffmpeg' },
    work: { type: 'string' },
  },
});
const fontDir = values['font-dir'];
if (!fontDir) throw new Error('--font-dir is required (Archivo ExtraBold TTF)');

const OUT = new URL('../assets/mark/', import.meta.url).pathname;
const work = values.work ?? mkdtempSync(join(tmpdir(), 'cf-plate-'));
mkdirSync(OUT, { recursive: true });
mkdirSync(work, { recursive: true });

// The take: copied in, then read back from the copy.
if (values.take) {
  copyFileSync(values.take, join(OUT, 'end-voice.mp3'));
  copyFileSync(values.take.replace(/\.mp3$/, '.json'), join(OUT, 'end-voice.json'));
}
const take = JSON.parse(readFileSync(join(OUT, 'end-voice.json'), 'utf8')) as {
  take?: string;
  words: Array<{ word: string; start: number; end: number }>;
  ping: number;
};

const FPS = 30;
/** Floor only, before the first word: the dissolve from the video lands on a still room. */
const LEAD = 0.1;
/** The QR's fade, and how long it stays after it: the plate's last second or so. */
const QR_FADE = 0.25;
const QR_HOLD = 0.8;
const ping = round3(LEAD + take.ping);
const qrIn = round3(ping + 0.15);
// Whole fifths of a second, so 25, 30, 50 and 60 fps all give whole frames.
const seconds = Math.ceil((qrIn + QR_FADE + QR_HOLD) * 5 - 1e-6) / 5;
const frames = Math.round(seconds * FPS);

// What is said, and what is on screen for each word: its punctuation rides with it, except the
// last period, which comes in alone on the ping.
const TOKENS = ['Cutting', 'Floor.', 'AI', 'editing…', 'solved', '.'];
const LINES: Record<CardShape, string[][]> = {
  landscape: [
    ['Cutting', 'Floor.'],
    ['AI', 'editing…', 'solved', '.'],
  ],
  portrait: [['Cutting'], ['Floor.'], ['AI', 'editing…'], ['solved', '.']],
  square: [
    ['Cutting', 'Floor.'],
    ['AI', 'editing…'],
    ['solved', '.'],
  ],
};
const CANVASES: Record<CardShape, { width: number; height: number; size: number }> = {
  landscape: { width: 1920, height: 1080, size: 150 },
  portrait: { width: 1080, height: 1920, size: 190 },
  square: { width: 1080, height: 1080, size: 132 },
};
if (take.words.length !== TOKENS.length - 1) {
  throw new Error(`The take has ${take.words.length} words; the plate says ${TOKENS.length - 1}`);
}
/** When each token's letters lift and land, in plate seconds. */
const timing = TOKENS.map((token, i) => {
  const w = take.words[i];
  if (!w) return { token, from: ping - 0.62, to: ping, last: true };
  return { token, from: LEAD + w.start - 0.12, to: LEAD + w.end + 0.18, last: false };
});

const fontUrl = pathToFileURL(join(fontDir, 'Archivo_800ExtraBold.ttf')).href;
const browser = await puppeteer.launch({
  executablePath: values.chrome,
  headless: true,
  args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none'],
});
try {
  for (const [shape, canvas] of Object.entries(CANVASES) as Array<
    [CardShape, (typeof CANVASES)[CardShape]]
  >) {
    const dir = join(work, shape);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage();
    await page.setViewport({ width: canvas.width, height: canvas.height, deviceScaleFactor: 1 });
    const html = join(work, `${shape}.html`);
    writeFileSync(html, scene(shape));
    await page.goto(pathToFileURL(html).href);
    await page.evaluate(
      (cfg) => (window as unknown as { setup: (c: unknown) => Promise<void> }).setup(cfg),
      {
        lines: LINES[shape],
        timing,
        ping,
        size: canvas.size,
        qrTop: CARD_QR[shape].y,
        seed: shape,
      },
    );
    for (let f = 0; f < frames; f++) {
      await page.evaluate(
        (t) => (window as unknown as { at: (t: number) => Promise<void> }).at(t),
        f / FPS,
      );
      await page.screenshot({
        path: join(dir, `${String(f).padStart(4, '0')}.png`) as `${string}.png`,
      });
    }
    await page.close();
    const out = join(OUT, `end-${shape}.mp4`);
    execFileSync(values.ffmpeg, [
      '-v',
      'error',
      '-y',
      '-framerate',
      String(FPS),
      '-i',
      join(dir, '%04d.png'),
      '-i',
      join(OUT, 'end-voice.mp3'),
      '-filter_complex',
      `[1:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(LEAD * 1000)}:all=1,apad,atrim=duration=${seconds}[a]`,
      '-map',
      '0:v',
      '-map',
      '[a]',
      '-c:v',
      'libx264',
      '-preset',
      'veryslow',
      '-crf',
      '19',
      '-tune',
      'animation',
      '-pix_fmt',
      'yuv420p',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-colorspace',
      'bt709',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-t',
      String(seconds),
      '-movflags',
      '+faststart',
      out,
    ]);
    console.log(`wrote ${out}`);
  }
} finally {
  await browser.close();
}
writeFileSync(
  join(OUT, 'end-plate.json'),
  `${JSON.stringify(
    {
      take: take.take ?? 'take',
      seconds,
      fps: FPS,
      ping,
      qr_in: qrIn,
      qr_fade: QR_FADE,
      tokens: timing.map(({ token, from, to }) => ({
        token,
        from: round3(from),
        to: round3(to),
      })),
    },
    null,
    2,
  )}\n`,
);
console.log(`end plates: ${seconds} s, ping at ${ping} s, QR from ${qrIn} s`);
if (!values.work) rmSync(work, { recursive: true, force: true });

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

/** The page: the floor, the letters on it, the light; setup() lays them out, at(t) poses them. */
function scene(shape: CardShape): string {
  const { width, height } = CANVASES[shape];
  return `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Archivo; font-weight: 800; src: url("${fontUrl}"); }
html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; background: #0b0806; }
#stage { position: absolute; inset: 0; overflow: hidden; perspective: ${Math.round(Math.max(width, height) * 1.25)}px; perspective-origin: 50% 40%; }
#world { position: absolute; inset: 0; transform-style: preserve-3d; }
#world > * { position: absolute; transform-origin: 50% 50%; backface-visibility: visible; }
.ch { font-family: Archivo; font-weight: 800; color: #F4EEE3; white-space: pre; line-height: 1; }
.sh { font-family: Archivo; font-weight: 800; color: #000; white-space: pre; line-height: 1; filter: blur(6px); }
#light { position: absolute; inset: 0; pointer-events: none;
  background:
    radial-gradient(ellipse 60% 55% at 50% 42%, rgba(255,184,110,0.16), rgba(255,184,110,0) 70%),
    radial-gradient(ellipse 85% 80% at 50% 45%, rgba(8,5,3,0) 35%, rgba(8,5,3,0.88) 100%); }
#measure { position: absolute; left: 0; top: 0; visibility: hidden; font-family: Archivo; font-weight: 800; white-space: pre; line-height: 1; }
</style>
<div id="stage"><div id="world"></div></div><div id="light"></div><div id="measure"></div>
<script>
const W = ${width}, H = ${height};
const TILT = 50;                    // degrees the floor leans back from facing the camera
const DEPTH = Math.max(W, H) * 0.42; // how far behind the screen the floor's centre sits
const INK = '#F4EEE3', GREEN = '#2BD665';
let letters = [];
let ping = 0;

function rng(seed) {
  let a = 0;
  for (const c of seed) a = (Math.imul(a ^ c.charCodeAt(0), 2654435761) + 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The floor: warm dark planks running away from the camera, seams and grain, and offcuts of
// film lying about; drawn once to a canvas.
function floorTexture(rand, side) {
  const c = document.createElement('canvas');
  c.width = c.height = side;
  const g = c.getContext('2d');
  g.fillStyle = '#2a1b12';
  g.fillRect(0, 0, side, side);
  const plank = 150;
  for (let x = 0; x < side; x += plank) {
    const tone = 0.75 + rand() * 0.4;
    g.fillStyle = 'rgb(' + [56 * tone, 37 * tone, 24 * tone].map(Math.round).join(',') + ')';
    g.fillRect(x, 0, plank, side);
    // Grain: long faint streaks along the plank.
    for (let i = 0; i < 26; i++) {
      const gx = x + rand() * plank;
      g.strokeStyle = rand() < 0.5 ? 'rgba(20,11,6,0.22)' : 'rgba(110,72,44,0.10)';
      g.lineWidth = 0.6 + rand() * 2.2;
      g.beginPath();
      g.moveTo(gx, 0);
      for (let y = 0; y <= side; y += 200) g.lineTo(gx + Math.sin(y / (300 + rand() * 400) + i) * 5, y);
      g.stroke();
    }
    // Board ends, staggered.
    for (let y = rand() * 900; y < side; y += 700 + rand() * 900) {
      g.fillStyle = 'rgba(10,6,3,0.75)';
      g.fillRect(x, y, plank, 3);
    }
    g.fillStyle = 'rgba(8,5,3,0.85)';
    g.fillRect(x, 0, 3, side);
  }
  // Offcuts of film: dark strips with sprocket holes and a frame or two caught in the light.
  for (let i = 0; i < 16; i++) {
    const len = 320 + rand() * 620;
    const wid = 58;
    g.save();
    g.translate(side * (0.12 + rand() * 0.76), side * (0.12 + rand() * 0.76));
    g.rotate(rand() * Math.PI * 2);
    g.fillStyle = 'rgba(18,12,8,0.92)';
    g.fillRect(-len / 2, -wid / 2, len, wid);
    g.fillStyle = 'rgba(205,150,90,0.30)';
    for (let x = -len / 2 + 8; x < len / 2 - 12; x += 22) {
      g.fillRect(x, -wid / 2 + 5, 10, 7);
      g.fillRect(x, wid / 2 - 12, 10, 7);
    }
    for (let x = -len / 2 + 10; x < len / 2 - 60; x += 66) {
      g.fillStyle = 'rgba(' + [150 + rand() * 80, 100 + rand() * 50, 60 + rand() * 30].map(Math.round).join(',') + ',0.16)';
      g.fillRect(x, -wid / 2 + 16, 58, wid - 32);
    }
    g.restore();
  }
  return c.toDataURL('image/png');
}

/** The floor's frame: pushed back, then leaned away; things on it are in its plane. */
function onFloor(px, py, pz, rz, rx) {
  return 'translateZ(' + (-DEPTH) + 'px) rotateX(' + TILT + 'deg) translate3d(' + px + 'px,' + py + 'px,' + pz + 'px) rotateZ(' + rz + 'deg) rotateX(' + rx + 'deg)';
}
/** A point on the screen plane (from the centre) in the floor's coordinates. */
function floorPoint(x, y) {
  const p = new DOMMatrix().rotateSelf(-TILT, 0, 0).transformPoint(new DOMPoint(x, y, DEPTH));
  return p;
}
function place(el, w, h) {
  el.style.left = (W / 2 - w / 2) + 'px';
  el.style.top = (H / 2 - h / 2) + 'px';
}

window.setup = async (cfg) => {
  await document.fonts.load('800 100px Archivo');
  await document.fonts.ready;
  ping = cfg.ping;
  const rand = rng(cfg.seed);
  const world = document.getElementById('world');
  const side = Math.round(Math.max(W, H) * 3.2);
  const floor = document.createElement('div');
  floor.style.width = floor.style.height = side + 'px';
  floor.style.background = 'url(' + floorTexture(rand, 2600) + ') 0 0 / ' + (side / 2) + 'px ' + (side / 2) + 'px repeat';
  place(floor, side, side);
  floor.style.transform = onFloor(0, -side * 0.18, 0, 0, 0);
  world.appendChild(floor);

  // Lay the words out flat to find where each letter ends up: fitted to the width, the block
  // centred above the QR's place.
  const measure = document.getElementById('measure');
  let size = cfg.size;
  const fit = () => {
    measure.style.fontSize = size + 'px';
    measure.innerHTML = cfg.lines.map((l) => '<div>' + l.map((tok) => '<span>' + tok + '</span>').join(' ').replace(/<\\/span> <span>\\.<\\/span>/g, '</span><span>.</span>') + '</div>').join('');
    return measure.getBoundingClientRect().width;
  };
  while (fit() > W * 0.86) size -= 2;
  const top = H * 0.07, bottom = cfg.qrTop - H * 0.05;
  const lineEls = [...measure.children];
  const order = cfg.timing.map((t) => t.token);
  const tokenEls = [];
  for (const line of lineEls) {
    line.style.textAlign = 'center';
    line.style.width = W + 'px';
  }
  measure.style.width = W + 'px';
  for (const line of lineEls) for (const span of line.children) tokenEls.push(span);
  const tokenEl = (tok) => tokenEls.find((s) => s.textContent === tok && !s.dataset.used);
  const tokens = order.map((tok, i) => {
    const s = tokenEl(tok);
    s.dataset.used = '1';
    return { el: s, timing: cfg.timing[i] };
  });
  const dyAll = (top + bottom) / 2 - measure.getBoundingClientRect().height / 2 - measure.getBoundingClientRect().top;

  const sz = size;
  for (const { el, timing } of tokens) {
    const chars = [...el.textContent];
    const range = document.createRange();
    const node = el.firstChild;
    let offset = 0;
    chars.forEach((ch, k) => {
      range.setStart(node, offset);
      range.setEnd(node, offset + ch.length);
      offset += ch.length;
      const r = range.getBoundingClientRect();
      const fx = r.left + r.width / 2 - W / 2;
      const fy = r.top + dyAll + r.height / 2 - H / 2;
      const final = floorPoint(fx, fy);
      // Where it lies: anywhere on the lit part of the floor, turned any way.
      const lie = { x: (rand() - 0.5) * W * 1.05, y: (rand() * 0.95 - 0.6) * H * 0.85, z: 0 };
      const rz = (rand() - 0.5) * 340;
      const n = chars.length;
      // Within a word the letters leave one after another, roughly with the voice.
      const span = Math.max(0.12, timing.to - timing.from - 0.55);
      // Every letter is in place before the ping, so the period is the last to land.
      const latest = ping - 0.06 - (n - 1 - k) * 0.035;
      const to = timing.last ? timing.to : Math.min(latest, timing.to + (k / n) * 0.12);
      const from = timing.last
        ? timing.from
        : Math.min(timing.from + (k / Math.max(1, n - 1)) * span, to - 0.42);
      const el2 = document.createElement('div');
      el2.className = 'ch';
      el2.textContent = ch;
      el2.style.fontSize = sz + 'px';
      if (timing.last) el2.style.color = GREEN;
      const shadow = document.createElement('div');
      shadow.className = 'sh';
      shadow.textContent = ch;
      shadow.style.fontSize = sz + 'px';
      world.appendChild(shadow);
      world.appendChild(el2);
      const w = r.width, h = r.height;
      place(el2, w, h);
      place(shadow, w, h);
      shadow.style.transform = onFloor(lie.x + 6, lie.y + 10, 0.5, rz, 0);
      const lift = { x: lie.x + (final.x - lie.x) * 0.08, y: lie.y + (final.y - lie.y) * 0.08, z: lie.z + 70 + rand() * 60 };
      const anim = el2.animate(
        [
          { transform: onFloor(lie.x, lie.y, lie.z + 1, rz, 0), easing: 'cubic-bezier(.25,.6,.35,1)', offset: 0 },
          { transform: onFloor(lift.x, lift.y, lift.z, rz * 0.7, -TILT * 0.35), easing: 'cubic-bezier(.45,0,.12,1)', offset: 0.28 },
          { transform: onFloor(final.x, final.y, final.z, 0, -TILT), offset: 1 },
        ],
        { duration: (to - from) * 1000, delay: from * 1000, fill: 'both' },
      );
      anim.pause();
      letters.push({ el: el2, shadow, anim, from, to, last: timing.last });
    });
  }
  measure.remove();
};

window.at = async (t) => {
  for (const l of letters) {
    l.anim.currentTime = t * 1000;
    const p = Math.min(1, Math.max(0, (t - l.from) / (l.to - l.from)));
    // The shadow stays on the floor and thins out as its letter leaves.
    l.shadow.style.opacity = String(0.6 * Math.max(0, 1 - p * 3));
    // On the floor the letters are in the room's dim light; in place they catch the lamp.
    l.el.style.filter = 'brightness(' + (0.55 + 0.45 * Math.min(1, p * 1.4)) + ')';
    if (l.last) {
      const since = t - ping;
      const glow = since >= 0 ? Math.exp(-since * 4) : 0;
      l.el.style.textShadow = glow > 0.01 ? '0 0 ' + (10 + 40 * glow) + 'px rgba(43,214,101,' + (0.9 * glow) + ')' : 'none';
    } else {
      l.el.style.textShadow = p >= 1 ? '0 6px 18px rgba(0,0,0,0.55)' : 'none';
    }
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
};
</script>`;
}
