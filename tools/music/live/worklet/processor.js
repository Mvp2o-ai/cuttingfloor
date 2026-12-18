// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// cf-live's AudioWorkletProcessor ('cf-live'), appended to an Emscripten build of the core
// (createCfLive). The message protocol is in ../README.md.
/* global AudioWorkletProcessor, registerProcessor, sampleRate, createCfLive, CF_LIVE_NEEDS_WASM */

const MAX_FRAMES = 4096;
const ERR_LEN = 8192;
const STATUS_EVERY_SECONDS = 0.1;

class CfLiveProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = options?.processorOptions || {};
    this.rate = opts.sampleRate || sampleRate;
    this.M = null;
    this.h = 0;
    this.queue = [];
    this.sinceStatus = 0;
    this.port.onmessage = (e) => this.receive(e.data);
    // The WASM build waits for the module's bytes (processorOptions.wasm, or an init message):
    // a worklet scope has no fetch. The plain-JS build starts at once.
    if (opts.wasm) this.boot(opts.wasm);
    else if (typeof CF_LIVE_NEEDS_WASM === 'undefined') this.boot(null);
  }

  boot(wasm) {
    if (this.booting) return;
    this.booting = true;
    const moduleArg = {
      print: () => {},
      printErr: (text) => this.port.postMessage({ type: 'error', message: String(text) }),
    };
    if (wasm) {
      moduleArg.instantiateWasm = (imports, done) => {
        WebAssembly.instantiate(wasm, imports).then(
          (r) => done(r.instance, r.module),
          (err) =>
            this.port.postMessage({
              type: 'error',
              message: `wasm: ${err?.message ? err.message : err}`,
            }),
        );
        return {};
      };
    }
    createCfLive(moduleArg).then(
      (M) => {
        this.M = M;
        this.h = M._cf_live_create(this.rate, 128);
        if (!this.h) throw new Error('cf_live_create failed');
        this.err = M._malloc(ERR_LEN);
        this.bufL = M._malloc(MAX_FRAMES * 4);
        this.bufR = M._malloc(MAX_FRAMES * 4);
        this.stat = M._malloc(40);
        const queued = this.queue;
        this.queue = [];
        for (const m of queued) this.handle(m);
        this.port.postMessage({ type: 'ready' });
      },
      (err) =>
        this.port.postMessage({
          type: 'error',
          message: `start: ${err?.message ? err.message : err}`,
        }),
    );
  }

  receive(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'init') {
      if (m.wasm) this.boot(m.wasm);
      return;
    }
    if (!this.M) {
      this.queue.push(m);
      return;
    }
    this.handle(m);
  }

  // Strings in and out of the core's memory.
  withString(text, f) {
    const M = this.M;
    const len = M.lengthBytesUTF8(text);
    const p = M._malloc(len + 1);
    M.stringToUTF8(text, p, len + 1);
    try {
      return f(p, len);
    } finally {
      M._free(p);
    }
  }

  error() {
    const text = this.M.UTF8ToString(this.err);
    try {
      return JSON.parse(text);
    } catch {
      return { code: 'engine_error', message: text, path: '' };
    }
  }

  // Planar float PCM into the core: copied there, the core keeps its own copy.
  withPcm(channels, f) {
    const M = this.M;
    const left = channels[0];
    const right = channels.length > 1 ? channels[1] : null;
    const frames = left.length;
    const pl = M._malloc(frames * 4);
    const pr = right ? M._malloc(frames * 4) : 0;
    M.HEAPF32.set(left, pl >> 2);
    if (right) M.HEAPF32.set(right.subarray(0, frames), pr >> 2);
    try {
      return f(pl, pr, frames);
    } finally {
      M._free(pl);
      if (pr) M._free(pr);
    }
  }

  missing() {
    const M = this.M;
    const n = M._cf_live_missing(this.h, 0, 0);
    const p = M._malloc(n + 1);
    M._cf_live_missing(this.h, p, n + 1);
    const text = M.UTF8ToString(p);
    M._free(p);
    return JSON.parse(text);
  }

  commit() {
    const r = this.M._cf_live_commit(this.h, this.err, ERR_LEN);
    if (r < 0) {
      this.port.postMessage({ type: 'error', message: this.error().message, error: this.error() });
      return null;
    }
    return ['swap', 'ramp', 'none'][r];
  }

  handle(m) {
    const M = this.M;
    const h = this.h;
    try {
      switch (m.type) {
        case 'prepare': {
          const feed = typeof m.feed === 'string' ? m.feed : JSON.stringify(m.feed);
          let revision = null;
          try {
            revision = JSON.parse(feed).revision ?? null;
          } catch {}
          const r = this.withString(feed, (p, len) =>
            M._cf_live_prepare(h, p, len, this.err, ERR_LEN),
          );
          if (r < 0) {
            const error = this.error();
            this.port.postMessage({
              type: 'prepared',
              revision,
              ok: false,
              error: error.message,
              path: error.path,
            });
            break;
          }
          const missing = this.missing();
          this.port.postMessage({
            type: 'prepared',
            revision,
            ok: true,
            missing: Object.keys(missing.instruments),
            missing_zones: missing.instruments,
            missing_media: missing.media,
          });
          break;
        }
        case 'instrument': {
          const zones = typeof m.zones === 'string' ? m.zones : JSON.stringify(m.zones);
          const r = this.withString(m.name, (pn) =>
            this.withString(zones, (pz, len) =>
              M._cf_live_add_instrument(h, pn, pz, len, this.err, ERR_LEN),
            ),
          );
          if (r < 0) {
            this.port.postMessage({ type: 'error', message: this.error().message });
            break;
          }
          let again = false;
          const pcm = m.pcm || [];
          for (let i = 0; i < pcm.length; i++) {
            if (!pcm[i]?.length || !pcm[i][0].length) continue;
            const rate = m.rate || this.rate;
            const added = this.withString(m.name, (pn) =>
              this.withPcm(pcm[i], (pl, pr, frames) =>
                M._cf_live_add_zone(h, pn, i, pl, pr, frames, rate),
              ),
            );
            again = again || added === 1;
          }
          if (again) this.commit();
          break;
        }
        case 'media': {
          if (!m.pcm?.length) break;
          const rate = m.rate || this.rate;
          const added = this.withString(String(m.id), (pi) =>
            this.withPcm(m.pcm, (pl, pr, frames) =>
              M._cf_live_add_media(h, pi, pl, pr, frames, rate),
            ),
          );
          if (added === 1) this.commit();
          break;
        }
        case 'commit': {
          const result = this.commit();
          if (result) this.port.postMessage({ type: 'committed', result });
          break;
        }
        case 'start': {
          if (M._cf_live_start(h, this.err, ERR_LEN) < 0)
            this.port.postMessage({ type: 'error', message: this.error().message });
          break;
        }
        case 'stop':
          M._cf_live_stop(h, Number(m.fade_seconds) || 0);
          break;
        case 'drop_unused':
          M._cf_live_drop_unused(h);
          break;
        default:
          this.port.postMessage({ type: 'error', message: `unknown message type ${m.type}` });
      }
    } catch (err) {
      this.port.postMessage({
        type: 'error',
        message: String(err?.message ? err.message : err),
      });
    }
    M._cf_live_collect(h);
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out?.length) return true;
    const frames = out[0].length;
    if (!this.M) {
      for (const ch of out) ch.fill(0);
      return true;
    }
    const M = this.M;
    M._cf_live_render(this.h, this.bufL, this.bufR, frames);
    const heap = M.HEAPF32;
    out[0].set(heap.subarray(this.bufL >> 2, (this.bufL >> 2) + frames));
    if (out.length > 1) out[1].set(heap.subarray(this.bufR >> 2, (this.bufR >> 2) + frames));
    this.sinceStatus += frames;
    if (this.sinceStatus >= this.rate * STATUS_EVERY_SECONDS) {
      this.sinceStatus = 0;
      const s = this.stat;
      M._cf_live_status(this.h, s, s + 8, s + 16, s + 24, s + 28);
      const i32 = M.HEAP32;
      const int64 = (p) => i32[p >> 2] + i32[(p >> 2) + 1] * 4294967296;
      this.port.postMessage({
        type: 'status',
        playing_rev: int64(s),
        pending_rev: int64(s + 8),
        position: M.HEAPF64[(s + 16) >> 3],
        latency: i32[(s + 24) >> 2],
        playing: i32[(s + 28) >> 2] === 1,
      });
      M._cf_live_collect(this.h);
    }
    return true;
  }
}

registerProcessor('cf-live', CfLiveProcessor);
