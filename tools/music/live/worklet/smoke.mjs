// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// Runs each worklet module as an AudioWorkletGlobalScope would (a bare context: no fetch, no
// window, no process), plays a small score for a second and fails unless it sounds, the status
// reports the revision, and the WASM and plain-JS builds give the same samples.
// node smoke.mjs <dir with the worklet files>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const dir = process.argv[2];
const feed = JSON.stringify({
  version: 1,
  revision: 3,
  loop: { from_beats: 0, until_beats: 4, from_seconds: 0, until_seconds: 1 },
  bars: [0, 0.5],
  project: {
    sample_rate: 48000,
    from: 0,
    until: 1,
    tracks: [
      {
        id: 'p1',
        gain_db: -6,
        pan: 0,
        output: 'master',
        devices: [
          { id: 'd1', name: 'pluck', params: { gain_db: 0, attack_ms: 1, release_ms: 120 } },
          {
            id: 'd2',
            name: 'reverb',
            params: { size: 0.5, decay_seconds: 1.5, damping: 0.3, wet: 0.3, dry: 1 },
          },
        ],
        sends: [],
        clips: [{ file: 'm_tone', at: 0.5, from: 0, gain_db: -12 }],
        notes: [
          { start: 0, length: 0.3, pitch: 60, velocity: 100 },
          { start: 0.5, length: 0.3, pitch: 67, velocity: 100 },
        ],
      },
    ],
    master: {
      devices: [{ id: 'm1', name: 'limiter', params: { ceiling_dbtp: -1, release_ms: 50 } }],
    },
    automation: [],
  },
  instruments: {},
  media: { m_tone: { url: 'x', duration: 0.25 } },
});

async function play(file, wasm) {
  const messages = [];
  let Processor = null;
  const context = {
    console,
    sampleRate: 48000,
    Math,
    Date,
    Promise,
    JSON,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { postMessage: (m) => messages.push(m), onmessage: null };
      }
    },
    registerProcessor: (name, cls) => {
      if (name === 'cf-live') Processor = cls;
    },
    setTimeout,
    clearTimeout,
    TextDecoder: undefined,
  };
  if (wasm) context.WebAssembly = WebAssembly;
  vm.createContext(context);
  vm.runInContext(readFileSync(join(dir, file), 'utf8'), context, { filename: file });
  if (!Processor) throw new Error(`${file}: registered no 'cf-live' processor`);
  const p = new Processor({
    processorOptions: {
      sampleRate: 48000,
      ...(wasm ? { wasm: readFileSync(join(dir, 'cf-live.wasm')) } : {}),
    },
  });
  for (let i = 0; i < 200 && !messages.some((m) => m.type === 'ready'); i++)
    await new Promise((r) => setTimeout(r, 10));
  if (!messages.some((m) => m.type === 'ready'))
    throw new Error(`${file}: never ready ${JSON.stringify(messages)}`);
  const send = (m) => p.port.onmessage({ data: m });
  send({ type: 'prepare', feed });
  const prepared = messages.find((m) => m.type === 'prepared');
  if (!prepared?.ok || prepared.revision !== 3 || prepared.missing_media[0] !== 'm_tone')
    throw new Error(`${file}: prepared ${JSON.stringify(prepared)}`);
  send({ type: 'commit' });
  send({ type: 'start' });
  const tone = new Float32Array(12000).map(
    (_, i) => 0.3 * Math.sin((2 * Math.PI * 330 * i) / 48000),
  );
  send({ type: 'media', id: 'm_tone', pcm: [tone] });
  const out = [];
  for (let b = 0; b < 750; b++) {
    const l = new Float32Array(128),
      r = new Float32Array(128);
    p.process([], [[l, r]]);
    out.push(l, r);
  }
  const errors = messages.filter((m) => m.type === 'error');
  if (errors.length) throw new Error(`${file}: ${JSON.stringify(errors)}`);
  const status = messages.filter((m) => m.type === 'status').at(-1);
  if (status?.playing_rev !== 3 || !status.playing)
    throw new Error(`${file}: status ${JSON.stringify(status)}`);
  let peak = 0;
  for (const x of out) for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (!(peak > 0.01 && peak < 1)) throw new Error(`${file}: peak ${peak}`);
  return { out, peak };
}

const js = await play('cf-live-worklet.js', false);
const wasm = await play('cf-live-worklet-wasm.js', true);
let diff = 0;
for (let i = 0; i < js.out.length; i++)
  for (let k = 0; k < 128; k++) diff = Math.max(diff, Math.abs(js.out[i][k] - wasm.out[i][k]));
if (diff > 1e-6) throw new Error(`the builds differ by ${diff}`);
console.log(JSON.stringify({ ok: true, peak: js.peak, js_vs_wasm_max_diff: diff }));
