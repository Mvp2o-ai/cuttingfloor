// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// Makes the two worklet modules from the Emscripten builds and processor.js:
//   cf-live-worklet.js       plain JS (wasm2js), self-contained: for hosts whose CSP has no
//                            'wasm-unsafe-eval'
//   cf-live-worklet-wasm.js  WASM glue; the page passes cf-live.wasm's bytes
//   cf-live.wasm
// node assemble.mjs <emscripten build dir> <out dir>
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [build, out] = process.argv.slice(2);
if (!build || !out) throw new Error('usage: node assemble.mjs <build dir> <out dir>');
mkdirSync(out, { recursive: true });
const processor = readFileSync(new URL('./processor.js', import.meta.url), 'utf8');
const header = (what) =>
  `// cf-live ${what}: cuttingfloor's live score player (tools/music/live), an AudioWorklet module\n` +
  `// that registers the processor 'cf-live'. AGPL-3.0; see tools/music/live/README.md.\n`;
writeFileSync(
  join(out, 'cf-live-worklet.js'),
  `${header('(plain JS)')}${readFileSync(join(build, 'cf-live-asm.js'), 'utf8')}\n${processor}`,
);
writeFileSync(
  join(out, 'cf-live-worklet-wasm.js'),
  `${header('(WASM)')}var CF_LIVE_NEEDS_WASM = true;\n${readFileSync(join(build, 'cf-live.js'), 'utf8')}\n${processor}`,
);
copyFileSync(join(build, 'cf-live.wasm'), join(out, 'cf-live.wasm'));
