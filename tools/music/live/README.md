# cf-live: the live score player

Plays a cuttingfloor score live, in a loop, while the agent keeps editing it: each new version
of the score is taken at the next bar line, or ramped in when only levels and device params
changed. It is the engine of the studio view (an MCP Apps view; the browser's AudioWorklet).
It sounds as `cf-music` renders: the same processors (`../src/dsp.h`, `../src/sources.h`, not
changed for this), wired as cf-music's Tracktion Edit wires them.

- `include/cf_live.h`: the C API (control thread + audio thread).
- `src/`: `json.h` (std-only JSON reader), `model.h` (the render project and its checks, as
  `../src/project.h`), `graph.h` (devices and the latency-compensated graph), `engine.*` (versions,
  swaps, ramps, lock-free hand-over), `capi.cpp`, `cli.cpp` (`cf-live render`).
- `worklet/`: `processor.js` (the AudioWorkletProcessor), `assemble.mjs`, `smoke.mjs`.
- `test/rttest.cpp`: fails if `render` allocates or frees memory.
- Tests against cf-music: `packages/engine/test/music-live.test.ts`.

## Builds

All in the Dockerfile (Docker is the only requirement):

| Stage | Makes | Into the image |
| --- | --- | --- |
| `music-live` | `cf-live` CLI; runs `cf-live-rttest` with and without the content | `/usr/local/bin/cf-live` |
| `music-live-web` | `cf-live-worklet.js` (plain JS, wasm2js, no eval), `cf-live-worklet-wasm.js` + `cf-live.wasm`; runs `smoke.mjs` | `/usr/share/cuttingfloor/live/` |

Natively (any C++20 compiler, macOS clang included):
`cmake -S tools/music/live -B build && cmake --build build`. With `-DSTRETCH_ROOT` and
`-DLINEAR_ROOT` (Signalsmith Stretch and Linear, the commits the Dockerfile pins) clips can be
stretched (`stretch_to`); without them such a clip is refused.

## The feed (what `cf_live_prepare` reads)

```json
{ "version": 1, "track_id": "sc_…", "score_id": "sc_…", "revision": 7, "updated_at": "…",
  "loop": { "from_beats": 0, "until_beats": 16, "from_seconds": 0, "until_seconds": 10.9 },
  "bars": [0, 2.72, 5.45, 8.18],
  "project": { "…": "cf-music's render project for the loop (times from the loop's start)" },
  "instruments": { "grand_piano": { "zones_url": "…" }, "pluck": { "synth": { "…": "preset" } } },
  "media": { "m_…": { "url": "…", "duration": 3.2 } } }
```

- `project` is the engine project cf-music renders (`checkMusicProject`'s output, every device
  param present); fields the TypeScript schema defaults may be left out. A clip's (or a
  sampler's) `file` is a media id. A note with a negative start (sounding into the loop from
  before it) is never started: the loop's wrap carries it.
- The loop is `until_seconds - from_seconds` long; `bars` are bar lines in seconds from the
  loop's start (0 is always one). Without `loop`, the project's `until` is the loop.
- `instruments[name].zones_url` is the instrument's `zones.json`; each zone's FLAC is at its
  `file_url`. Both live under the feed's link: they answer while the link does (410 once it
  expires), only for instruments the track's latest version plays, and come with
  `Cache-Control: no-store`. A player fetches the zones it plays and keeps them decoded in
  memory, never as files.
- `instruments[name].synth` is a synth preset's params: cf-music plays a preset from the
  content manifest rather than the device's params, and these take the manifest's place. A
  built-in manifest (made from `packages/schema/src/device-content.json`) knows which names are
  named instruments, kits and presets; `cf_live_set_manifest` replaces it.

## The C API

Control thread: `cf_live_create`, `cf_live_set_manifest`, `cf_live_prepare`, `cf_live_missing`,
`cf_live_add_instrument`, `cf_live_add_zone`, `cf_live_add_media`, `cf_live_commit`,
`cf_live_start`, `cf_live_stop`, `cf_live_collect`, `cf_live_drop_unused`, `cf_live_status`.
Audio thread: `cf_live_render` only. Details are in `include/cf_live.h`. In short:

1. `prepare (feed)` reads and checks a version (errors are JSON: `{code, message, path}`).
2. `missing()` says what it lacks: `{"instruments": {"<name>": null | [zone indices]},
   "media": [ids]}` (`null`: the instrument's `zones.json` itself; then the indices of the zones
   its notes play, as cf-music loads only those).
3. `add_instrument (name, zones.json)`, `add_zone (name, index, L, R, frames, rate)`,
   `add_media (id, L, R, frames, rate)`: planar float PCM, copied. Audio plays at its own rate
   through cf-music's Hermite reader (the content is 48 kHz FLAC; cf-music plays it so at any
   output rate), and a clip is resampled at load as cf-music's `clipAudio` does.
4. `commit()`: 0 a new graph (taken at a bar line), 1 values only (ramped), 2 nothing changed.
   A part whose audio has not arrived is silent; `add_*` returns 1 when the committed version
   was waiting for it, and a commit then brings it in at the next bar line.
5. `start()` plays from the loop's start (whatever played fades over 10 ms); `stop (seconds)`
   fades out and stops.

### What the player does

- **Looping.** The loop plays `[0, loop)` and wraps. Notes and clips that ring past the loop's
  end keep sounding into the next pass (their voices carry on, moved back one loop); every
  effect keeps its state over the wrap; automation starts over. Two passes are the same samples
  as cf-music rendering the project played twice in a row (tested: bit-identical).
- **Structural change** (anything but the values below, including automation, tempo, loop
  length and bar lines): the new version's graph is built off the audio thread and takes over
  at the first bar line that no processor of the playing graph has reached and that the new
  one can still be started before (it starts its latency early, in silence). From that bar line
  the old graph starts no note or clip; the new one starts only those at or after it (at the
  same bar number of its own bar lines). The old graph plays on under the new one, its held
  notes and effect tails ringing out, until it is silent (all voices ended and its output under
  -120 dBFS for 100 ms), and at most 8 s (then it fades out over 50 ms). A version equivalent
  to the playing one swaps in with no audible trace (tested: -137 dB null). A version arriving
  while another waits for its bar line replaces it; one arriving after the waiting one has
  begun (its latency early) follows it at the bar line after.
- **Values only** (track gain and pan, send levels, any automatable device param, and `alone`,
  which live plays as a gate on each part's own notes and clips): the playing graph ramps each
  changed value linearly (in the param's own unit, dB for levels) over 20 ms, from wherever
  the next sample is; nothing restarts. A value that is automated is the automation's; a
  change to it does nothing.
- **Real time.** `render` never allocates, frees, locks or throws: voices (192 per instrument,
  the oldest let go past that) and clip slots are reserved at build; graphs and ramps cross
  between threads through lock-free single-producer single-consumer rings; retired graphs are
  freed by the control thread (`cf_live_collect`). cf-music's `LimiterFx` keeps its running
  maximum in a `std::deque`, which allocates as its window slides; live uses `LiveLimiter`, the
  same arithmetic on a fixed ring (`graph.h`), and `dsp.h` stays as it is.
- **Output.** The output runs behind the graph by the graph's latency (the limiter's 224
  samples and the like, all paths aligned as Tracktion aligns them); `cf_live_status` reports
  it and positions are of the output.
- **Determinism.** The same feeds and calls give the same samples: noise is seeded per device
  and note as in cf-music, and processing runs in 128-sample blocks of the graph's own clock
  whatever the host's block size.
- **Takes.** Where a band of an instrument has several takes (round robins, random alternates,
  zones.json `seq` and `rand`), each note's take is chosen from the note list before anything
  plays (`cf::Sampler::plan`, shared with cf-music): a band's notes are counted in the list's
  order, the count picks the round-robin turn and seeds the random draw. So live chooses what
  cf-music chooses for the same project, and every pass of the loop plays the same takes (the
  loop is one render of the project, over and over); `missing` asks only for the chosen takes.
- **Keys (sidechain).** A send whose `to` is a compressor's device id feeds that compressor's
  detector instead of a track: a tap (`cf::KeyTapFx`) at the send's place in the source chain adds
  the signal at the send's level into the compressor's `cf::KeyBus`, by content position, and the
  compressor takes each position once. cf-music also gives the compressor's track a silent aux
  send from the source (-100 dB, so exactly zero), which orders the graph and aligns the two as
  any send is aligned; live builds the same silent send. A compressor on the master needs none.
- **Impulse responses.** A convolution's response is content `ir_<name>` (one zone, its gain in
  zones.json `gain_db`), asked for and supplied like a named instrument's zones; until it arrives
  the device passes its dry sound and the graph is incomplete.
- **Release zones.** A zone with `"trigger": "release"` (key-off noise, a damper, a release
  tail) is played by the note's own voice from the note's end, `rt_decay` dB quieter per second
  the note was held, chosen by `plan` as takes are; so it rings over the loop's wrap and a choke
  stops it with the note.

## The worklet

Two modules, the same processor name `cf-live`:

- `cf-live-worklet-wasm.js` + `cf-live.wasm`: a worklet scope has no `fetch`, so the page passes
  the `.wasm` bytes, `processorOptions.wasm` (an ArrayBuffer), or as the first message
  `{type: 'init', wasm}`. Messages sent before it is ready are queued.
- `cf-live-worklet.js`: plain JS (wasm2js), self-contained, for hosts whose CSP has no
  `'wasm-unsafe-eval'`. It compiles nothing at run time (no `eval`, no `new Function`).

```js
await ctx.audioWorklet.addModule(url);
const node = new AudioWorkletNode(ctx, 'cf-live', {
  numberOfInputs: 0, outputChannelCount: [2],
  processorOptions: { sampleRate: ctx.sampleRate, wasm /* WASM build only */ },
});
```

Page to worklet (`node.port.postMessage`):

| Message | Does |
| --- | --- |
| `{type: 'prepare', feed}` | reads a version (a JSON string or object); replies `prepared` |
| `{type: 'instrument', name, zones, pcm, rate?}` | `zones`: zones.json (string or object); `pcm[i]`: `[Float32Array per channel]` for zone `i` in zones order, or `null` for a zone not sent; `rate` defaults to the context's |
| `{type: 'media', id, pcm, rate?}` | `pcm`: `[Float32Array per channel]` |
| `{type: 'commit'}` | replies `committed` |
| `{type: 'start'}`, `{type: 'stop', fade_seconds}` | |
| `{type: 'drop_unused'}` | forgets content and media no version uses |

Worklet to page:

| Message | When |
| --- | --- |
| `{type: 'ready'}` | the core is running |
| `{type: 'prepared', revision, ok: true, missing: [instrument names], missing_zones: {name: null or [indices]}, missing_media: [ids]}` | after `prepare` |
| `{type: 'prepared', revision, ok: false, error, path}` | a version that does not check |
| `{type: 'committed', result: 'swap' or 'ramp' or 'none'}` | after `commit` |
| `{type: 'status', playing_rev, pending_rev, position, latency, playing}` | about every 100 ms |
| `{type: 'error', message}` | anything that failed |

When an `instrument` or `media` message brings audio the committed version was waiting for, the
worklet commits again itself, so the part joins at the next bar line.

Send only the zones `missing_zones` lists (others `null`): a whole named instrument decoded to
float is hundreds of MB (the grand piano is 90 zones of up to 9 s), and cf-music plays only the
zones a part's notes use. The content is 48 kHz; at a 48 kHz context it plays exactly as
cf-music renders it. At another rate `decodeAudioData` resamples (the browser's resampler,
not cf-music's Hermite reader): close, not bit-exact.

## Tracktion, as measured and read

What the parity rests on (tracktion_engine at the commit the Dockerfile pins):

- Every plugin is given its block's time minus the latency up to and including itself
  (`PluginNode`'s `automationAdjustmentTime`); every sum delays its earlier inputs to the
  latest (`SummingNode`'s `LatencyNode`s); the renderer drops the total latency from the front.
- An aux send's gain is read once per 128-sample block and stepped, not ramped (`GainNode` makes
  its `SmoothedValue` jump to the new value), and is
  `volumeFaderPositionToGain (decibelsToVolumeFaderPosition (dB))` in float, clipped to the
  parameter's [0, 1] (so -100 dB and below is silence).
- The master: a float sum, the master devices, then the master volume plugin at 0 dB, centre,
  linear pan law (both channels x the same float near 1).
- A track with no sound source, input track or return makes no node (its sends with it).
- The renderer's first written block is misplaced: it drops the latency block by block but
  writes the block it drops part of from that block's start (`writeAudioBlock` makes its buffer
  from the view's channel pointers, losing the view's frame offset). The first
  `128 - latency % 128` samples of every cf-music render with latency are the graph's from
  `latency % 128` samples earlier. The live player does not do this; `cf-live render` matches it
  when it trims the latency (unless `--exact-trim`), so its output compares with cf-music
  sample for sample.

## Parity, as tested

`packages/engine/test/music-live.test.ts` (in the image's test stages) renders each fixture
with cf-music and with `cf-live render` (one loop, 128-sample blocks through `cf_live_render`):
third-octave band levels, integrated loudness and a null of the two.

| Fixture | Band levels | Loudness | Null |
| --- | --- | --- | --- |
| piano chords (grand_piano) | 0 dB | 0 LU | identical |
| kit_808 pattern | 0 dB | 0 LU | identical |
| kit_acoustic pattern | 0 dB | 0 LU | identical |
| kit_studio snares at one velocity (takes), hollowbody_guitar phrase (round robins, release zones) | 0 dB | 0 LU | identical |
| glides (synth, rhodes, kit_studio), concert_grand and hollowbody_guitar release zones | 0 dB | 0 LU | identical |
| recorded basses (release zones, retuned notes, ghost notes, a glide), bass_808 sliding, electric_bass and acoustic_bass linked | 0 dB | 0 LU | identical |
| kit_modern with kit_modern_room on a second part, kit_vintage (borrowed cymbals), kit_808_analogue takes, kit_acoustic linked | 0 dB | 0 LU | identical |
| strings and brass ensembles held past their loops, a flute line | 0 dB | 0 LU | identical |
| bass (eq, compressor, saturation), strings (chorus, delay, reverb), piano with a limiter, pluck preset; master eq, compressor, limiter | 0 dB | 0 LU | -138 dB |
| sends pre and post gain to a shared reverb, a group with filter and saturation, a delay return sending on | 0.001 dB | 0 LU | -139 dB |
| automation of gain (linear, smooth, hold), pan, a send level and a filter cutoff | 0 dB | 0 LU | identical |
| sampler slices, a looping sampler, clips (one stretched) through a limiter | 0 dB | 0 LU | -144 dB |
| mix tools: a kick keying a bass compressor (soft knee, RMS, parallel, key high-pass) through 24 samples of latency and a master compressor, a transient shaper, width (lows mono), a convolution room and plate on sends, five master devices, key level and width automated | 0 dB | 0 LU | -124 dB |

"Identical": every 24-bit sample the same. The rest differ in the float rounding of sums added
in another order. The mix tools fixture's residual is the last 130 samples of the render, where
cf-music and the live player end a render with latency differently (the same with only a
saturation on a track, before the mix tools existed); everything before them is identical.

## CPU

Desktop numbers (one core of an Apple M3 Max): the five-part band fixture above, native,
4.8% of real time. Six synth parts (two oscillators, 24 dB filter, an EQ each) sending to a
reverb and delay, with a master limiter: the WASM worklet 5.2%, the plain-JS worklet 29%.

## Third-party code

- `third_party/dr_flac.h`, `third_party/dr_wav.h` (dr_libs, commit
  dfbebc36e7a17a0f9511798c1bd77d96f0e74413): public domain (Unlicense) or MIT-0, the
  licence at the end of each file and in `third_party/dr_libs-LICENSE.txt`. Used by the CLI
  only.
- Signalsmith Stretch and Signalsmith Linear (MIT), fetched by the Dockerfile at pinned commits
  for clip stretching; their licences ship in `/usr/share/cuttingfloor/live/licences/`.
