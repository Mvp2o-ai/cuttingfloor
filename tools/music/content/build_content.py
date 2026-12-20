#!/usr/bin/env python3
"""Renders the music engine's named instruments and drum kits into multisample sets.

    build_content.py <music-content.json> <out-dir> [--probe-kits]

For each SoundFont instrument in music-content.json: FluidSynth plays every zone (a note every
`step` semitones from `low` to `high`, at each of `velocities`) and the result is cut into one
FLAC per zone. Decaying sounds run until they fall 70 dB under their peak (at most
`max_seconds`); sustained sounds are held and get a loop with a baked crossfade, so the engine's
sampler can hold them for any length. Drum kits render every pitch in their `pitches` list and
fail the build if one comes out silent. kit_909 is synthesised here; kit_lofi is kit_acoustic
through a lo-fi chain. An instrument or kit with an `sfz` source is read from a recorded SFZ
library instead (see sfz_zones). Each folder gets zones.json, which cf-music reads.

--probe-kits prints which GM drum pitches (35-81) each SoundFont kit sounds, for filling in
`pitches`.

Runs at image build on the build machine's own architecture; nothing here runs at render time.
"""
import hashlib
import io
import json
import math
import os
import re
import struct
import subprocess
import sys
import tempfile
from fractions import Fraction

import numpy as np
from scipy.io import wavfile
from scipy.signal import lfilter, resample_poly

SR = 48000
GAP_SECONDS = 0.5
FLOOR_DB = -70.0


def midi_file(events, path):
    """events: [(seconds, bytes)], one track at 1000 ticks per second (tempo 1 s per beat)."""
    events = sorted(events, key=lambda e: e[0])
    track = bytearray()
    # 1,000,000 us per quarter at 1000 ticks per quarter: one tick is one millisecond.
    track += b"\x00\xff\x51\x03" + (1_000_000).to_bytes(3, "big")
    last = 0
    for t, msg in events:
        tick = int(round(t * 1000))
        delta = tick - last
        last = tick
        out = [delta & 0x7F]
        delta >>= 7
        while delta:
            out.insert(0, 0x80 | (delta & 0x7F))
            delta >>= 7
        track += bytes(out) + msg
    track += b"\x00\xff\x2f\x00"
    with open(path, "wb") as f:
        f.write(b"MThd" + struct.pack(">IHHH", 6, 0, 1, 1000))
        f.write(b"MTrk" + struct.pack(">I", len(track)) + track)


def fluid_render(sf2, events, seconds):
    """Plays events through FluidSynth with no reverb or chorus; returns float32 [n, 2]."""
    with tempfile.TemporaryDirectory() as tmp:
        mid = os.path.join(tmp, "in.mid")
        raw = os.path.join(tmp, "out.raw")
        # A final event keeps the file running past the last note.
        midi_file(events + [(seconds, b"\xb0\x79\x00")], mid)
        subprocess.run(
            ["fluidsynth", "-ni", "-q", "-g", "1.0", "-R", "0", "-C", "0", "-r", str(SR),
             "-o", "synth.polyphony=1024", "-o", "synth.cpu-cores=1",
             "-F", raw, "-T", "raw", "-O", "float", "-E", "little", sf2, mid],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        data = np.fromfile(raw, dtype="<f4").reshape(-1, 2)
    return data.astype(np.float64)


def select(channel, bank, program):
    return [(0.0, bytes([0xB0 | channel, 0x00, bank >> 7 & 0x7F])),
            (0.0, bytes([0xB0 | channel, 0x20, bank & 0x7F])),
            (0.0, bytes([0xC0 | channel, program]))]


def slots(sf2, source, notes, hold, channel=0):
    """Each (pitch, velocity) in its own slot: note on, held `hold` s, then all sound off.
    Returns the audio of each slot from its note on."""
    bank, program = source["bank"], source["program"]
    events = select(channel, bank, program)
    slot = hold + GAP_SECONDS
    starts = []
    for i, (pitch, vel) in enumerate(notes):
        t = 0.25 + i * slot
        starts.append(t)
        events.append((t, bytes([0x90 | channel, pitch, vel])))
        events.append((t + hold, bytes([0x80 | channel, pitch, 0])))
        # All sound off: no release tail runs into the next slot.
        events.append((t + hold + 0.001, bytes([0xB0 | channel, 0x78, 0])))
    audio = fluid_render(sf2, events, 0.25 + len(notes) * slot + 0.5)
    out = []
    for t in starts:
        a = int(round(t * SR))
        out.append(audio[a:a + int(round(hold * SR))].copy())
    return out


def trim_start(x):
    """Drops what comes before the first sample above -100 dBFS (FluidSynth starts notes on its
    64-sample blocks, so a slot can open with a little silence)."""
    loud = np.nonzero(np.abs(x).max(axis=1) > 1e-5)[0]
    return x[loud[0]:] if len(loud) else x[:0]


def fade_out(x, seconds):
    n = min(len(x), int(seconds * SR))
    if n > 0:
        x[-n:] *= np.linspace(1.0, 0.0, n)[:, None]
    return x


def decay_cut(x, max_seconds):
    """Cut where the sound has fallen 70 dB under its peak for good, with a 10 ms fade; at most
    max_seconds (then a 300 ms fade)."""
    if not len(x):
        return x
    level = np.abs(x).max(axis=1)
    peak = level.max()
    if peak <= 0:
        return x[:0]
    above = np.nonzero(level > peak * 10 ** (FLOOR_DB / 20))[0]
    end = min(above[-1] + 1, int(max_seconds * SR))
    x = x[:end].copy()
    return fade_out(x, 0.3 if end >= int(max_seconds * SR) else 0.01)


def loop_bake(x, loop_start, loop_end, xfade):
    """Bakes a crossfade into the samples before loop_end so that jumping from loop_end back to
    loop_start continues smoothly; returns x cut at loop_end."""
    a, b, n = int(loop_start * SR), int(loop_end * SR), int(xfade * SR)
    x = x[:b].copy()
    w = np.sin(np.linspace(0, math.pi / 2, n))[:, None]
    x[b - n:b] = x[b - n:b] * np.cos(np.linspace(0, math.pi / 2, n))[:, None] + x[a - n:a] * w
    return x, a, b


def write_flac(path, x):
    """24-bit FLAC; mono when both channels are the same."""
    mono = np.max(np.abs(x[:, 0] - x[:, 1])) <= 1e-6 * max(1e-9, np.max(np.abs(x)))
    data = x[:, :1] if mono else x
    pcm = np.clip(np.round(data * 8388608.0), -8388608, 8388607).astype("<i4")
    # Little-endian 24-bit: drop each int32's top byte.
    raw = pcm.view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    subprocess.run(
        ["flac", "-s", "-8", "-f", "--force-raw-format", "--endian=little", "--sign=signed",
         f"--channels={data.shape[1]}", "--bps=24", f"--sample-rate={SR}", "--no-seektable",
         "-o", path, "-"],
        input=raw, check=True)
    return 1 if mono else 2


# The content file's peak_db: the level every instrument's and kit's loudest note is recorded at.
# -12 dBFS leaves room for chords and for several parts at gain 0 before anything goes over full
# scale: an agent cannot hear clipping, and a render that clipped cannot be turned back down.
PEAK_DB = -12.0


def normalise(zones, peak_db=None):
    """One gain for the whole instrument so that its loudest zone peaks at peak_db: instruments
    sit at comparable levels and keep the SoundFont's balance between their own notes. Zones
    that share audio (a take borrowed from another layer) keep sharing it."""
    if peak_db is None:
        peak_db = PEAK_DB
    # Release samples follow the notes they end: the gain is set by what the notes play.
    peak = max(float(np.max(np.abs(z["audio"]))) for z in zones
               if len(z["audio"]) and z.get("trigger") != "release")
    gain = 10 ** (peak_db / 20) / peak
    scaled = {}
    for z in zones:
        key = id(z["audio"])
        if key not in scaled:
            scaled[key] = z["audio"] * gain
        z["audio"] = scaled[key]
    return 20 * math.log10(gain)


def velocity_ranges(velocities):
    """Each layer covers the velocities nearest to it."""
    out = []
    for i, v in enumerate(velocities):
        lo = 1 if i == 0 else (velocities[i - 1] + v) // 2 + 1
        hi = 127 if i == len(velocities) - 1 else (v + velocities[i + 1]) // 2
        out.append((v, lo, hi))
    return out


def save(out_dir, name, zones, extra):
    folder = os.path.join(out_dir, name)
    os.makedirs(folder, exist_ok=True)
    listed = []
    written = {}
    for z in zones:
        file = z.get("file") or f"{z['root']:03d}-{z['vel']:03d}.flac"
        # A take borrowed from another layer names that layer's file: written once.
        if file not in written:
            written[file] = write_flac(os.path.join(folder, file), z["audio"])
        entry = {k: z[k] for k in ("root", "lo", "hi", "vel", "vlo", "vhi")}
        entry.update(file=file, channels=written[file], frames=len(z["audio"]))
        for k in ("loop", "seq", "rand", "trigger", "rt_decay"):
            if z.get(k):
                entry[k] = z[k]
        listed.append(entry)
    doc = {"name": name, "sample_rate": SR, "zones": listed, **extra}
    with open(os.path.join(folder, "zones.json"), "w") as f:
        json.dump(doc, f, indent=1, sort_keys=True)
    size = sum(os.path.getsize(os.path.join(folder, f)) for f in written)
    print(f"{name}: {len(listed)} zones, {len(written)} files, {size / 1e6:.1f} MB", flush=True)


def instrument(sf2, name, spec, out_dir):
    roots = list(range(spec["low"], spec["high"] + 1, spec["step"]))
    if roots[-1] != spec["high"]:
        roots.append(spec["high"])
    hold = spec["max_seconds"] + (1.0 if spec["sustain"] else 0.0)
    notes = [(r, v) for r in roots for (v, _, _) in velocity_ranges(spec["velocities"])]
    audio = slots(sf2, spec["source"], notes, hold)
    zones = []
    layers = {v: (lo, hi) for (v, lo, hi) in velocity_ranges(spec["velocities"])}
    for i, ((root, vel), x) in enumerate(zip(notes, audio)):
        x = trim_start(x)
        k = roots.index(root)
        lo = spec["low"] if k == 0 else (roots[k - 1] + root) // 2 + 1
        hi = spec["high"] if k == len(roots) - 1 else (root + roots[k + 1]) // 2
        zone = {"root": root, "lo": lo, "hi": hi, "vel": vel, "vlo": layers[vel][0],
                "vhi": layers[vel][1]}
        if spec["sustain"]:
            # Loop the steady part: from 1.5 s to the end, with a 250 ms crossfade.
            end = min(len(x), int(spec["max_seconds"] * SR)) / SR
            x, a, b = loop_bake(x, 1.5, end, 0.25)
            zone["loop"] = [a, b]
        else:
            x = decay_cut(x, spec["max_seconds"])
        if not len(x) or np.max(np.abs(x)) < 1e-4:
            sys.exit(f"{name}: zone {root} at velocity {vel} is silent")
        zone["audio"] = x
        zones.append(zone)
    gain = normalise(zones)
    save(out_dir, name, zones, {"kind": "instrument", "gain_db": round(gain, 3)})


def kit_hits(sf2, spec, pitches):
    notes = [(p, v) for p in pitches for v in spec["velocities"]]
    audio = slots(sf2, spec["source"], notes, spec["max_seconds"] + 0.5, channel=9)
    out = {}
    for (p, v), x in zip(notes, audio):
        out[(p, v)] = decay_cut(trim_start(x), spec["max_seconds"])
    return out


def kit_zones(hits, spec):
    layers = velocity_ranges(spec["velocities"])
    zones = []
    for (p, v), x in sorted(hits.items()):
        _, vlo, vhi = next(layer for layer in layers if layer[0] == v)
        if not len(x) or np.max(np.abs(x)) < 1e-4:
            sys.exit(f"kit pitch {p} at velocity {v} is silent")
        zones.append({"root": p, "lo": p, "hi": p, "vel": v, "vlo": vlo, "vhi": vhi,
                      "audio": x})
    return zones


def probe_kits(sf2, content):
    for name, spec in content["kits"].items():
        if "source" not in spec:
            continue
        hits = kit_hits(sf2, {**spec, "velocities": [100], "max_seconds": 1.0}, range(35, 82))
        found = [p for (p, _), x in sorted(hits.items()) if len(x) and np.max(np.abs(x)) > 1e-3]
        print(name, found)


# kit_909: synthesis -----------------------------------------------------------------------

def env_exp(n, seconds):
    t = np.arange(n) / SR
    return np.exp(-t / seconds)


def osc_sine(freq_curve):
    return np.sin(2 * np.pi * np.cumsum(freq_curve) / SR)


def onepole_hp(x, hz):
    a = math.exp(-2 * math.pi * hz / SR)
    return lfilter([a, -a], [1, -a], x)


def biquad(x, kind, hz, q):
    w = 2 * math.pi * hz / SR
    alpha = math.sin(w) / (2 * q)
    c = math.cos(w)
    if kind == "bp":
        b = [alpha, 0, -alpha]
    elif kind == "hp":
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]
    else:
        b = [(1 - c) / 2, 1 - c, (1 - c) / 2]
    a = [1 + alpha, -2 * c, 1 - alpha]
    return lfilter(b, a, x)


def metal(n, rng):
    """The 808/909 metallic source: six detuned square waves."""
    t = np.arange(n) / SR
    freqs = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0]
    return sum(np.sign(np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi))) for f in freqs) / 6


def synth_909(pitch, rng):
    n = int(1.2 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)

    def tom(f0, f1, decay):
        freq = f1 + (f0 - f1) * np.exp(-t / 0.05)
        return osc_sine(freq) * env_exp(n, decay) + 0.05 * biquad(noise, "lp", 3000, 0.7) * env_exp(n, 0.02)

    if pitch in (35, 36):
        base = 50 if pitch == 35 else 55
        freq = base + 190 * np.exp(-t / 0.035)
        body = osc_sine(freq) * env_exp(n, 0.32)
        click = biquad(noise, "hp", 1200, 0.7) * env_exp(n, 0.004) * 0.5
        return np.tanh(1.6 * (body + click))
    if pitch == 37:
        x = biquad(noise, "bp", 1700, 4) * env_exp(n, 0.012) * 3 + osc_sine(np.full(n, 500.0)) * env_exp(n, 0.01)
        return x
    if pitch in (38, 40):
        tone = (osc_sine(np.full(n, 180.0)) * 0.6 + osc_sine(np.full(n, 330.0)) * 0.4) * env_exp(n, 0.08)
        snappy = biquad(noise, "hp", 1800 if pitch == 38 else 2500, 0.7) * env_exp(n, 0.13 if pitch == 38 else 0.09)
        return 0.7 * tone + 0.6 * snappy
    if pitch == 39:
        bursts = np.zeros(n)
        for k, start in enumerate((0.0, 0.011, 0.022, 0.032)):
            s = int(start * SR)
            decay = 0.006 if k < 3 else 0.12
            bursts[s:] += env_exp(n - s, decay)
        return biquad(noise, "bp", 1100, 1.6) * bursts * 1.6
    if pitch in (42, 44):
        x = biquad(onepole_hp(metal(n, rng) + 0.3 * noise, 6000), "bp", 10000, 1.0)
        return x * env_exp(n, 0.035 if pitch == 42 else 0.05) * 2.5
    if pitch == 46:
        x = biquad(onepole_hp(metal(n, rng) + 0.3 * noise, 6000), "bp", 10000, 1.0)
        return x * env_exp(n, 0.32) * 2.5
    if pitch in (49, 57):
        m = int(2.5 * SR)
        noise2 = rng.standard_normal(m)
        x = onepole_hp(metal(m, rng) * 0.6 + noise2 * 0.6, 4500)
        return biquad(x, "lp", 14000, 0.7) * env_exp(m, 0.9 if pitch == 49 else 0.7)
    if pitch in (51, 59):
        m = int(2.5 * SR)
        x = biquad(onepole_hp(metal(m, rng) + 0.15 * rng.standard_normal(m), 3000), "bp", 7000, 1.2)
        return x * env_exp(m, 0.8) * 1.5
    toms = {41: (180, 70, 0.32), 43: (200, 85, 0.3), 45: (230, 100, 0.28), 47: (260, 120, 0.26),
            48: (300, 140, 0.24), 50: (340, 165, 0.22)}
    if pitch in toms:
        return tom(*toms[pitch])
    raise ValueError(pitch)


def kit_909(spec):
    rng = np.random.default_rng(909)
    zones = []
    for p in spec["pitches"]:
        x = synth_909(p, rng)
        stereo = np.stack([x, x], axis=1)
        zones.append({"root": p, "lo": p, "hi": p, "vel": 127, "vlo": 1, "vhi": 127,
                      "audio": decay_cut(stereo, spec["max_seconds"])})
    return zones


# The 808 kit and 808 bass: synthesis after the TR-808's voice circuits -------------------------
#
# Figures from Roland's TR-808 service notes and tuning chart and from Werner, Abel and Smith's
# circuit analyses (DAFx-14, "A physically-informed, circuit-bendable, digital model of the Roland
# TR-808 bass drum circuit"; ICMC-SMC 2014, "The TR-808 cymbal"):
# - Bass drum: a bridged-T network rung by a 1 ms trigger pulse, near 49.5 Hz (the chart's 56 Hz).
#   An envelope raises its centre frequency more than an octave for about 6 ms (a crisp attack,
#   too short to hear as pitch), then a retrigger pulse rings it at its own pitch; leakage gives
#   the "pitch sigh", about 16% sharp at first, settling over some 300 ms. Decay is how much of
#   its output is fed back: from a thud to several seconds.
# - Snare: two bridged-T networks (about 238 and 476 Hz) mixed by Tone, and white noise through
#   a high-pass, enveloped (Snappy).
# - Toms 90, 135 and 185 Hz and congas 185, 250 and 400 Hz: bridged-Ts, the toms with noise.
# - Rim shot: bridged-Ts at 455 and 1667 Hz through a high-pass; claves 2.5 kHz.
# - Clap: white noise through a band-pass, enveloped by a sawtooth of quick repeated attacks, then
#   a longer "reverb" tail; maracas: high-passed noise.
# - Hi-hats, cymbal and cowbell: six Schmitt-trigger square oscillators (205.3, 304.4, 369.6,
#   522.7, 540 and 800 Hz; duty about 48%). The cowbell is 540 and 800 Hz through a band-pass;
#   the hats and cymbal are all six through band-passes near 3.44 and 7.1 kHz, the cymbal in
#   three bands with their own envelopes, the top one through a resonant high-pass near 10.5 kHz.
# Each sound has an accent layer (velocity 127: louder, driven harder into the output stage) and
# a normal one; the noise and free-running oscillators differ on every hit, so those sounds have
# four takes.

R808_OSC = (205.3, 304.4, 369.6, 522.7, 540.0, 800.0)


def square(freq, n, rng, duty=0.4798):
    t = np.arange(n) / SR
    phase = (freq * t + rng.uniform()) % 1.0
    return np.where(phase < duty, 1.0, -1.0)


def bridged_t(n, freq, decay, attack_shift=2.2, sigh=0.0, sigh_seconds=0.09, rng=None):
    """A bridged-T rung by the trigger pulse: a decaying sine whose frequency sits attack_shift
    times higher for the first 6 ms, then `sigh` above its own and settling (sigh_seconds)."""
    t = np.arange(n) / SR
    f = freq * (1 + sigh * np.exp(-t / sigh_seconds))
    attack = t < 0.006
    f = np.where(attack, freq * attack_shift, f)
    phase = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(phase) * np.exp(-t / decay)
    # The attack ring: higher Q, gone by the retrigger.
    ring = np.sin(2 * np.pi * freq * attack_shift * t) * np.exp(-t / 0.0025) * 0.35
    # The 1 ms trigger pulse's edges, through the output's tone low-pass.
    pulse = np.zeros(n)
    pulse[0] = 1.0
    pulse[int(0.001 * SR)] = -0.6
    a = math.exp(-2 * math.pi * 3000 / SR)
    pulse = lfilter([1 - a], [1, -a], pulse) * 6
    return body + ring + pulse * 0.15


def r808_voice(pitch, rng, accent, bass_hz=None, decay=None):
    """One 808 sound, mono; accent drives the output stage harder."""
    n = int(6.5 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)

    def tom(freq, decay, with_noise):
        x = bridged_t(n, freq, decay, attack_shift=1.5, sigh=0.08, sigh_seconds=0.04)
        if with_noise:
            x += 0.18 * biquad(noise, "lp", 2500, 0.7) * env_exp(n, 0.03)
        return x

    if pitch == "bass":
        # The bass drum on a held note: in tune within a tenth of a second, decaying for seconds.
        x = bridged_t(n, bass_hz, decay, sigh=0.12, sigh_seconds=0.03)
    elif pitch in (35, 36):
        x = bridged_t(n, 49.5, 0.9 if pitch == 35 else 0.22, sigh=0.16)
    elif pitch == 37:
        x = (np.sin(2 * np.pi * 455 * t) * 0.8 + np.sin(2 * np.pi * 1667 * t) * 0.5) * env_exp(n, 0.006)
        x = biquad(x, "hp", 300, 0.7)
    elif pitch in (38, 40):
        snappy = 0.55 if pitch == 38 else 0.8
        body = (np.sin(2 * np.pi * 238 * t) * env_exp(n, 0.07) + 0.6 * np.sin(2 * np.pi * 476 * t)
                * env_exp(n, 0.045))
        x = body + snappy * onepole_hp(biquad(noise, "hp", 1800, 0.7), 1800) * env_exp(n, 0.06) * 1.4
    elif pitch == 39:
        saw = np.zeros(n)
        for start in (0.0, 0.0105, 0.021):
            s = int(start * SR)
            saw[s:s + int(0.0105 * SR)] = np.linspace(1, 0.15, int(0.0105 * SR))
        s = int(0.0315 * SR)
        tail = np.zeros(n)
        tail[s:] = env_exp(n - s, 0.11)
        x = biquad(noise, "bp", 1000, 1.3) * saw * 2.2 + biquad(noise, "bp", 1000, 2.0) * tail * 2.0
    elif pitch in (41, 43):
        x = tom(90, 0.26, True)
    elif pitch in (45, 47):
        x = tom(135, 0.22, True)
    elif pitch in (48, 50):
        x = tom(185, 0.2, True)
    elif pitch == 64:
        x = tom(185, 0.12, False)
    elif pitch == 63:
        x = tom(250, 0.1, False)
    elif pitch == 62:
        x = tom(400, 0.08, False)
    elif pitch == 75:
        x = np.sin(2 * np.pi * 2500 * t) * env_exp(n, 0.02)
    elif pitch == 70:
        rise = np.minimum(1.0, t / 0.004)
        x = onepole_hp(biquad(noise, "hp", 5000, 0.7), 5000) * rise * env_exp(n, 0.022) * 2
    elif pitch == 56:
        bank = square(540, n, rng) + square(800, n, rng)
        x = biquad(bank, "bp", 2640, 2.5)
        x = x * (0.6 * env_exp(n, 0.012) + 0.4 * env_exp(n, 0.11)) * 1.6
    elif pitch in (42, 44, 46):
        bank = sum(square(f, n, rng) for f in R808_OSC) / 6
        x = biquad(biquad(bank, "bp", 7100, 3.0), "hp", 6000, 0.9)
        x = x * env_exp(n, {42: 0.016, 44: 0.024, 46: 0.2}[pitch]) * 4
    elif pitch in (49, 57):
        bank = sum(square(f, n, rng) for f in R808_OSC) / 6
        low = biquad(bank, "bp", 3440, 3.0)
        high = biquad(bank, "bp", 7100, 3.0)
        long = 1.0 if pitch == 49 else 1.6
        x = (biquad(low, "hp", 2000, 0.7) * env_exp(n, 0.12)
             + biquad(high, "hp", 5000, 0.7) * env_exp(n, 0.4 * long)
             + biquad(biquad(high, "hp", 10500, 1.6), "hp", 10500, 0.7) * env_exp(n, 0.9 * long) * 1.5) * 3
    else:
        raise ValueError(pitch)
    drive = 1.8 if accent else 1.2
    return np.tanh(drive * x) / np.tanh(drive) * (1.0 if accent else 0.63)


def kit_808(spec):
    """The kit: every pitch at the spec's velocities (the top one the accent), with four takes
    where noise or free-running oscillators make each hit differ."""
    rng = np.random.default_rng(808)
    layers = velocity_ranges(spec["velocities"])
    # The bridged-T sounds with no noise ring the same on every hit.
    same_every_hit = {35, 36, 37, 62, 63, 64, 75}
    zones = []
    for p in spec["pitches"]:
        takes = 1 if p in same_every_hit else int(spec["takes"])
        for vel, vlo, vhi in layers:
            for k in range(takes):
                x = r808_voice(p, rng, accent=vel == layers[-1][0])
                stereo = np.stack([x, x], axis=1)
                zone = {"root": p, "lo": p, "hi": p, "vel": vel, "vlo": vlo, "vhi": vhi,
                        "audio": decay_cut(stereo, spec["max_seconds"]),
                        "file": f"{p:03d}-{vel:03d}" + (f"-{k + 1}" if k else "") + ".flac"}
                if takes > 1:
                    zone["seq"] = [k + 1, takes]
                zones.append(zone)
    return zones


def bass_808(spec):
    """The 808 bass drum with its long decay, tuned to every note from low to high."""
    rng = np.random.default_rng(808)
    zones = []
    for note in range(spec["low"], spec["high"] + 1):
        hz = 440 * 2 ** ((note - 69) / 12)
        x = r808_voice("bass", rng, accent=True, bass_hz=hz, decay=spec["decay_seconds"])
        stereo = np.stack([x, x], axis=1)
        zones.append({"root": note, "lo": note, "hi": note, "vel": 127, "vlo": 1, "vhi": 127,
                      "audio": decay_cut(stereo, spec["max_seconds"])})
    return zones


def lofi(x):
    """26.04 kHz sample-and-hold, 12 bits, tanh saturation, one-pole 9 kHz low-pass."""
    n = len(x)
    held = np.floor(np.arange(n) * 26040 / SR) * SR / 26040
    idx = np.minimum(np.round(held).astype(int), n - 1)
    y = x[idx]
    y = np.round(y * 2047) / 2047
    y = np.tanh(y * 1.6) / np.tanh(1.6)
    a = math.exp(-2 * math.pi * 9000 / SR)
    return lfilter([1 - a], [1, -a], y, axis=0)


# SFZ libraries: recorded multisamples ---------------------------------------------------------
#
# An instrument or kit with an `sfz` source is read from a pinned SFZ library (the Dockerfile
# fetches it). The library is played as a sampler would play it with its controllers at their
# defaults: for every key range and velocity band where the same regions sound, those regions'
# samples are mixed (each with its volume, pan, tune and velocity curve) into one zone. Where a
# band has round robins (seq_length, seq_position) or random alternates (lorand, hirand), each
# take is its own zone: the regions that sound on that turn or in that share of the random range,
# mixed with those that sound every time. Takes of one band share its key range and velocity
# band and carry "seq": [position, length] and "rand": [from, to]; the engines choose one per
# note (src/sources.h, Sampler::plan). A kit with "alternate_layers": n gives a drum with no
# recorded takes its n velocity layers either side as further takes of each band (played at the
# note's velocity, as any layer is), as drum samplers vary a repeated hit. Release-triggered
# regions (key-off noise, release tails) become zones of their own, "trigger": "release", which
# the engines play when a note ends.

NOTE_NAMES = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}


def sfz_key(value):
    """A MIDI key from a number or a note name (C4 = 60)."""
    v = str(value).strip()
    if v.lstrip("-").isdigit():
        return int(v)
    m = re.fullmatch(r"([a-gA-G])([#b]?)(-?\d+)", v)
    if not m:
        sys.exit(f"not a key: {value}")
    shift = {"#": 1, "b": -1, "": 0}[m.group(2)]
    return NOTE_NAMES[m.group(1).lower()] + shift + 12 * (int(m.group(3)) + 1)


def sfz_text(path, defines, root=None):
    """The file's text with comments removed, #include files (relative to the main file's
    folder, `root`) inlined where they stand and each #define name replaced by the value it has
    at that point."""
    root = root or os.path.dirname(path)
    text = open(path, encoding="utf-8", errors="replace").read()
    text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
    out = []
    for line in text.splitlines():
        line = line.split("//")[0]
        # A line may hold several #defines ("#define $A 1   #define $B 27").
        m = re.match(r"\s*#define\s+(\$\w+)\s+(\S+)", line)
        if m:
            while m:
                defines[m.group(1)] = m.group(2)
                line = line[m.end():]
                m = re.match(r"\s*#define\s+(\$\w+)\s+(\S+)", line)
            if not line.strip():
                continue
        # Includes can sit mid-line ("<group> #include "a.txt" lovel=1"): expand in order, so a
        # define made in an include holds for the rest of the line.
        parts = re.split(r'#include\s+"([^"]+)"', line)
        for i, part in enumerate(parts):
            if i % 2:
                out.append(sfz_text(os.path.join(root, part.replace("\\", "/")), defines, root))
            else:
                for name in sorted(defines, key=len, reverse=True):
                    part = part.replace(name, defines[name])
                out.append(part)
    return "\n".join(out)


def sfz_regions(path, defines=None):
    """Every <region> with the opcodes it inherits (control, global, master, group), and the
    control's default controller values."""
    text = sfz_text(path, dict(defines or {}))
    marks = list(re.finditer(r"<(\w+)>|([A-Za-z0-9_$]+)=", text))
    order = ["global", "master", "group"]
    # A region inherits the levels as they stood where it was declared: replay in order.
    regions, current, curves = [], None, []
    levels = {"control": {}, "global": {}, "master": {}, "group": {}}
    for i, m in enumerate(marks):
        if m.group(1):
            header = m.group(1)
            if header in levels:
                for h in order[order.index(header):] if header in order else []:
                    levels[h] = {}
                current = levels[header]
            elif header == "region":
                current = dict(levels["global"])
                current.update(levels["master"])
                current.update(levels["group"])
                regions.append(current)
            elif header == "curve":
                current = {}
                curves.append(current)
            else:
                current = None
            continue
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        value = text[m.end():end].strip()
        # A path runs to the next opcode or header and may hold spaces.
        if m.group(2) not in ("sample", "default_path"):
            value = value.split()[0] if value.split() else ""
        if current is not None:
            current[m.group(2)] = value
    control = levels["control"]
    cc = {}
    for k, v in control.items():
        if k.startswith("set_cc"):
            cc[int(k[6:])] = float(v)
        elif k.startswith("set_hdcc"):
            cc[int(k[8:])] = float(v) * 127
    # The library's own curves (<curve>: curve_index and points vNNN), which its opcodes'
    # _curveccN name by index.
    shapes = {}
    for c in curves:
        if "curve_index" in c:
            points = sorted((int(k[1:]), float(v)) for k, v in c.items() if re.fullmatch(r"v\d+", k))
            xs = [p for p, _ in points]
            ys = [v for _, v in points]
            if not xs or xs[0] != 0:
                xs, ys = [0] + xs, [0.0] + ys
            if xs[-1] != 127:
                xs, ys = xs + [127], ys + [1.0]
            shapes[int(c["curve_index"])] = (xs, ys)
    base = os.path.join(os.path.dirname(path), control.get("default_path", "").replace("\\", "/"))
    for r in regions:
        r["_curves"] = shapes
        r["_path"] = os.path.normpath(os.path.join(base, r.get("sample", "").replace("\\", "/")))
    return regions, cc


def sfz_plays(r, cc, keyswitch, trigger="attack"):
    """Whether a region sounds on a note-on (trigger "attack") or a note-off ("release") with the
    controllers at their defaults, on some turn of its round robin or in some share of the random
    range."""
    on_release = r.get("trigger", "attack") == "release"
    if on_release != (trigger == "release"):
        return False
    if not on_release and r.get("trigger", "attack") not in ("attack", "first"):
        return False
    if "sample" not in r or r["sample"].startswith("*"):
        return False
    # A position past the length never comes round.
    if int(r.get("seq_position", 1)) > int(r.get("seq_length", 1)):
        return False
    if float(r.get("lorand", 0)) >= float(r.get("hirand", 1)):
        return False
    if int(r.get("lochan", 1)) > 1:
        return False
    if any(k.startswith(("on_locc", "on_hicc")) for k in r):
        return False
    if "sw_last" in r:
        chosen = keyswitch if keyswitch is not None else sfz_key(r.get("sw_default", r["sw_last"]))
        if sfz_key(r["sw_last"]) != chosen:
            return False
    for k, v in r.items():
        m = re.fullmatch(r"(lo|hi)cc(\d+)", k)
        if m:
            value = cc.get(int(m.group(2)), 0)
            if (m.group(1) == "lo" and value < float(v)) or (m.group(1) == "hi" and value > float(v)):
                return False
    return True


def sfz_range(r, lo_key, hi_key, default_lo, default_hi):
    if lo_key == "lokey" and "key" in r:
        k = sfz_key(r["key"])
        return k, k
    return (sfz_key(r[lo_key]) if lo_key in r else default_lo,
            sfz_key(r[hi_key]) if hi_key in r else default_hi)


def xfade(value, lo, hi, fading_in):
    """SFZ crossfade gain (power curve) at value for a fade between lo and hi."""
    if hi <= lo:
        return 1.0 if (value >= hi if fading_in else value <= lo) else 0.0
    t = min(1.0, max(0.0, (value - lo) / (hi - lo)))
    return math.sqrt(t if fading_in else 1 - t)


def cc_curve(r, opcode, n, value):
    """A controller's value (0-127) through the opcode's curve (one the library defines, else
    SFZ's built-in curves 0-6) as 0-1 or -1-1."""
    x = value / 127
    shape = int(r.get(f"{opcode}_curvecc{n}", 0))
    if shape in r.get("_curves", {}):
        xs, ys = r["_curves"][shape]
        return float(np.interp(value, xs, ys))
    return {0: x, 1: 2 * x - 1, 2: 1 - x, 3: 1 - 2 * x, 4: x * x, 5: math.sqrt(x),
            6: math.sqrt(1 - x)}.get(shape, x)


def sfz_gain(r, vel, cc):
    """A region's amplitude at a velocity: volume, amplitude, velocity tracking and curve,
    velocity and controller crossfades."""
    cc = {**cc, 131: vel}
    db = float(r.get("volume", 0))
    for k, v in r.items():
        m = re.fullmatch(r"(volume|gain)_?(?:on)?cc(\d+)", k)
        if m:
            db += float(v) * cc_curve(r, m.group(1), m.group(2), cc.get(int(m.group(2)), 0))
    g = 10 ** (db / 20) * float(r.get("amplitude", 100)) / 100
    for k, v in r.items():
        m = re.fullmatch(r"amplitude_?(?:on)?cc(\d+)", k)
        if m:
            g *= float(v) / 100 * cc_curve(r, "amplitude", m.group(1), cc.get(int(m.group(1)), 0))
    track = float(r.get("amp_veltrack", 100))
    for k, v in r.items():
        m = re.fullmatch(r"amp_veltrack_?(?:on)?cc(\d+)", k)
        if m:
            track += float(v) * cc_curve(r, "amp_veltrack", m.group(1), cc.get(int(m.group(1)), 0))
    points = sorted((int(k[13:]), float(v)) for k, v in r.items() if re.fullmatch(r"amp_velcurve_\d+", k))
    if points:
        xs = [0] + [p for p, _ in points] + ([127] if points[-1][0] != 127 else [])
        ys = [0.0] + [a for _, a in points] + ([1.0] if points[-1][0] != 127 else [])
        curve = float(np.interp(vel, xs, ys))
    else:
        curve = (vel / 127) ** 2
    g *= 1 - track / 100 + track / 100 * curve if track >= 0 else 1 + track / 100 * (1 - curve)
    if "xfin_lovel" in r or "xfin_hivel" in r:
        g *= xfade(vel, float(r.get("xfin_lovel", 0)), float(r.get("xfin_hivel", 0)), True)
    if "xfout_lovel" in r or "xfout_hivel" in r:
        g *= xfade(vel, float(r.get("xfout_lovel", 127)), float(r.get("xfout_hivel", 127)), False)
    for k, v in r.items():
        m = re.fullmatch(r"xf(in|out)_locc(\d+)", k)
        if m:
            n = m.group(2)
            hi = float(r.get(f"xf{m.group(1)}_hicc{n}", 127))
            g *= xfade(cc.get(int(n), 0), float(v), hi, m.group(1) == "in")
    return g


_SAMPLES = {}


def read_pcm_wav(path):
    """A PCM WAV whose data chunk ends part-way through a frame (some libraries ship a few):
    its whole frames, as int32 (16- and 24-bit) [n, channels]."""
    raw = open(path, "rb").read()
    i, fmt, data = 12, None, None
    while i + 8 <= len(raw):
        cid, size = raw[i:i + 4], struct.unpack("<I", raw[i + 4:i + 8])[0]
        if cid == b"fmt ":
            fmt = struct.unpack("<HHIIHH", raw[i + 8:i + 24])
        elif cid == b"data":
            data = raw[i + 8:i + 8 + size]
        i += 8 + size + (size & 1)
    tag, channels, rate, _, align, bits = fmt
    if tag != 1 or bits not in (16, 24):
        sys.exit(f"{path}: unreadable WAV")
    data = data[:len(data) - len(data) % align]
    width = bits // 8
    b = np.frombuffer(data, dtype=np.uint8).reshape(-1, width)
    out = np.zeros((len(b), 4), dtype=np.uint8)
    out[:, 4 - width:] = b
    pcm = out.view("<i4").reshape(-1, channels)
    return rate, pcm


def read_sample(path):
    """A WAV or FLAC as float64 [n, 2] and its rate."""
    if path not in _SAMPLES:
        if path.lower().endswith(".flac"):
            wav = subprocess.run(["flac", "-d", "-s", "-c", path], check=True, capture_output=True).stdout
            rate, data = wavfile.read(io.BytesIO(wav))
        else:
            try:
                rate, data = wavfile.read(path)
            except ValueError:
                rate, data = read_pcm_wav(path)
        if data.dtype.kind == "i":
            data = data.astype(np.float64) / float(2 ** (8 * data.dtype.itemsize - 1))
        elif data.dtype == np.uint8:
            data = (data.astype(np.float64) - 128) / 128
        else:
            data = data.astype(np.float64)
        if data.ndim == 1:
            data = np.stack([data, data], axis=1)
        _SAMPLES.clear() if len(_SAMPLES) > 64 else None
        _SAMPLES[path] = (data[:, :2], rate)
    return _SAMPLES[path]


def sfz_value(r, opcode, cc):
    """An opcode's value with what the controllers add at their values (opcode_ccN,
    opcode_onccN, through their curves)."""
    value = float(r.get(opcode, 0))
    for k, v in r.items():
        m = re.fullmatch(rf"{opcode}_?(?:on)?cc(\d+)", k)
        if m:
            value += float(v) * cc_curve(r, opcode, m.group(1), cc.get(int(m.group(1)), 0))
    return value


def sfz_offset(r, cc):
    """Where a region's playback starts in its sample, in the sample's frames: its offset with
    the controllers at their values, as a library's pre-roll control sets it (Black And Blue
    Basses skip a finger's 20 ms run-up at their Preroll control's default)."""
    return max(0, int(round(sfz_value(r, "offset", cc))))


def sfz_voice(r, root, vel, cc):
    """A region's sample as heard when a note plays it, at 48 kHz, pitched so that `root` plays
    it at the region's own pitch (tune and transpose applied), with its gain and pan. Started
    part-way into the recording (an offset), it fades in over the region's ampeg_attack, as a
    sampler's amplitude envelope opens."""
    cc = {**cc, 131: vel}  # SFZ's extended controller 131: the note's velocity
    data, rate = read_sample(r["_path"])
    start = sfz_offset(r, cc)
    end = int(r["end"]) + 1 if "end" in r else len(data)
    x = data[start:end].copy()
    fade = int(round(sfz_value(r, "ampeg_attack", cc) * rate)) if start else 0
    if fade > 0:
        n = min(fade, len(x))
        x[:n] *= (np.arange(n) / fade)[:, None]
    keycenter = sfz_key(r.get("pitch_keycenter", r.get("key", "60")))
    track = float(r.get("pitch_keytrack", 100)) / 100
    cents = (root - keycenter) * 100 * track + float(r.get("transpose", 0)) * 100 + float(r.get("tune", 0))
    # Tuning a controller sets (tune_ccN, tune_onccN), at the controller's default.
    for k, v in r.items():
        m = re.fullmatch(r"tune_(?:on)?cc(\d+)", k)
        if m:
            cents += float(v) * cc_curve(r, "tune", m.group(1), cc.get(int(m.group(1)), 0))
    # A recorded note measured off its key (the instrument's "retune"): brought to it.
    cents += r.get("_retune", 0.0)
    # Played back at 48 kHz, `ratio` input frames per output frame.
    ratio = Fraction(2 ** (cents / 1200) * rate / SR).limit_denominator(1000)
    if ratio != 1:
        x = resample_poly(x, ratio.denominator, ratio.numerator, axis=0)
    pan = float(r.get("pan", 0))
    for k, v in r.items():
        m = re.fullmatch(r"pan_?(?:on)?cc(\d+)", k)
        if m:
            pan += float(v) * cc_curve(r, "pan", m.group(1), cc.get(int(m.group(1)), 0))
    pan = max(-100.0, min(100.0, pan)) / 100
    if pan:
        angle = (pan + 1) * math.pi / 4
        x = x * np.array([math.cos(angle), math.sin(angle)]) * math.sqrt(2)
    fil = r.get("fil_type", "lpf_2p")
    if fil in ("lpf_1p", "lpf_2p", "hpf_1p", "hpf_2p") and "cutoff" in r:
        # The filter a region's tone controls set, at their defaults (cc 131 is the velocity).
        cents = sum(float(v) * cc_curve(r, "cutoff", m.group(1), vel if m.group(1) == "131"
                                        else cc.get(int(m.group(1)), 0))
                    for k, v in r.items() for m in [re.fullmatch(r"cutoff_?(?:on)?cc(\d+)", k)] if m)
        hz = float(r["cutoff"]) * 2 ** (cents / 1200)
        if fil.startswith("hpf"):
            if hz < SR * 0.45:
                if fil == "hpf_1p":
                    x = onepole_hp(x, hz) if x.ndim == 1 else np.stack(
                        [onepole_hp(x[:, c], hz) for c in range(2)], axis=1)
                else:
                    x = np.stack([biquad(x[:, c], "hp", hz, 0.7071) for c in range(2)], axis=1)
        elif hz < SR * 0.45:
            if fil == "lpf_1p":
                a = math.exp(-2 * math.pi * hz / SR)
                x = lfilter([1 - a], [1, -a], x, axis=0)
            else:
                x = np.stack([biquad(x[:, c], "lp", hz, 0.7071) for c in range(2)], axis=1)
    return x * sfz_gain(r, vel, cc)


def sfz_takes(regions):
    """The takes of a band: [(seq, rand, regions)], seq (position, length) and rand (from, to)
    None where the band has none. Take k of a round robin of length L plays each region whose
    own turn it is, (k - 1) % its length + 1 == its position; a share of the random range plays
    the regions whose range covers it."""
    length = max(int(r.get("seq_length", 1)) for r in regions)
    edges = sorted({0.0, 1.0} | {min(1.0, max(0.0, float(r.get(k, d))))
                                 for r in regions for k, d in (("lorand", 0), ("hirand", 1))})
    shares = [(a, b) for a, b in zip(edges, edges[1:]) if b > a]
    out = []
    for k in range(1, length + 1):
        for a, b in shares:
            regs = [r for r in regions
                    if (k - 1) % int(r.get("seq_length", 1)) + 1 == int(r.get("seq_position", 1))
                    and float(r.get("lorand", 0)) <= a and b <= float(r.get("hirand", 1))]
            if regs:
                out.append(((k, length) if length > 1 else None,
                            (a, b) if len(shares) > 1 else None, regs))
    return out


def sustain_loop(x, max_seconds):
    """A held recorded note (a bowed, blown or sung sustain) looped so the engines can hold it for
    any length: the loop is the steady stretch before the player's own release (where its level
    falls 6 dB under the steady level for good) and at most max_seconds in, up to 3 s long, with
    a crossfade baked in (up to 250 ms). Returns the audio cut at the loop's end and [start, end]
    in frames."""
    mono = np.abs(x).max(axis=1)
    win = int(0.05 * SR)
    env = np.sqrt(np.convolve(mono ** 2, np.ones(win) / win, mode="same"))
    limit = min(len(x), int(max_seconds * SR))
    steady = float(np.median(env[int(0.5 * SR):limit])) if limit > int(0.6 * SR) else float(env.max())
    above = np.nonzero(env[:limit] >= steady * 10 ** (-6 / 20))[0]
    end = min(limit, int(above[-1]) if len(above) else limit) - int(0.05 * SR)
    start = max(int(0.4 * SR), end - int(3.0 * SR))
    if end - start < int(0.3 * SR):
        sys.exit(f"a sustained zone has {end / SR:.2f} s before its release: too short to loop")
    fade = min(int(0.25 * SR), (end - start) // 3, start)
    x, a, b = loop_bake(x, start / SR, end / SR, fade / SR)
    return x, [a, b]


def sfz_zones(spec, library_dir, kit):
    """Zones for an instrument (key ranges) or a kit (one key per pitch, by `keys`): those a
    note-on plays, then those its note-off plays (release-triggered regions: key-off noise,
    release tails), marked "trigger": "release" with the region's rt_decay (dB less per second
    the note was held)."""
    src = spec["sfz"]
    if "layers" in src:
        # An ensemble: several programs of the library sounding together on every key each plays
        # (as a sampler with them all loaded would), each at its own pan and level.
        regions, cc = [], {}
        for layer in src["layers"]:
            regs, layer_cc = sfz_regions(os.path.join(library_dir, layer["file"]), src.get("defines", {}))
            for r in regs:
                r["pan"] = str(float(r.get("pan", 0)) + float(layer.get("pan", 0)))
                r["volume"] = str(float(r.get("volume", 0)) + float(layer.get("volume", 0)))
            regions += regs
            cc.update(layer_cc)
        src = {**src, "file": "+".join(layer["file"] for layer in src["layers"])}
    else:
        regions, cc = sfz_regions(os.path.join(library_dir, src["file"]), src.get("defines", {}))
    cc.update({int(k): float(v) for k, v in src.get("cc", {}).items()})
    keyswitch = sfz_key(str(src["keyswitch"])) if "keyswitch" in src else None
    sfz_adjust(regions, src)
    if src.get("retune") and not kit:
        sfz_retune(regions, cc, keyswitch, src["file"], spec["low"], spec["high"])
    if src.get("retune_from") and not kit:
        # Notes too short or muted to measure (ghost notes, staccato) take the correction measured
        # on the same key's sustained notes in another program of the library (their median).
        other, _ = sfz_regions(os.path.join(library_dir, src["retune_from"]), src.get("defines", {}))
        sfz_adjust(other, src)
        sfz_retune(other, cc, keyswitch, src["retune_from"], spec["low"], spec["high"])
        by_key = {}
        for r in other:
            if "_retune" in r:
                by_key.setdefault(sfz_key(r["pitch_keycenter"]), []).append(r["_retune"])
        for r in regions:
            key = sfz_key(r.get("pitch_keycenter", r.get("key", "60")))
            if key in by_key:
                r["_retune"] = float(np.median(by_key[key]))
    if not kit:
        zones = sfz_trigger_zones(spec, kit, src, regions, cc, keyswitch, "attack")
        return zones + sfz_trigger_zones(spec, kit, src, regions, cc, keyswitch, "release")
    # A kit's pitch can play its key with some controllers set ("keys": {pitch: {"key", "cc"}}),
    # as a hi-hat's openness is a controller: pitches with the same settings are read together.
    groups = {}
    for p in spec["pitches"]:
        k = spec.get("keys", {}).get(str(p), p)
        own = k.get("cc", {}) if isinstance(k, dict) else {}
        groups.setdefault(json.dumps(own, sort_keys=True), []).append(p)
    zones, releases = [], []
    for own, pitches in groups.items():
        part = {**spec, "pitches": pitches,
                "keys": {q: (k["key"] if isinstance(k, dict) else k)
                         for q, k in spec.get("keys", {}).items()}}
        part_cc = {**cc, **{int(k): float(v) for k, v in json.loads(own).items()}}
        zones += sfz_trigger_zones(part, kit, src, regions, part_cc, keyswitch, "attack")
        releases += sfz_trigger_zones(part, kit, src, regions, part_cc, keyswitch, "release")
    missing = set(spec["pitches"]) - {z["root"] for z in zones}
    if missing:
        sys.exit(f"{src['file']}: no region plays pitches {sorted(missing)}")
    return zones + releases


def sfz_adjust(regions, src):
    """The source's corrections to a library's regions: key_offset (the library names its notes
    that many semitones away from where they sound, measured: every key, range and keycenter
    moves by it) and open_filter (the library's filter is wide open at its controllers' defaults
    by modulation this reader does not evaluate, ARIA's varNN opcodes: left out)."""
    offset = int(src.get("key_offset", 0))
    for r in regions:
        if offset:
            r["pitch_keycenter"] = str(sfz_key(r.get("pitch_keycenter", r.get("key", "60"))) + offset)
            for k in ("key", "lokey", "hikey"):
                if k in r:
                    r[k] = str(sfz_key(r[k]) + offset)
        if src.get("open_filter"):
            r.pop("cutoff", None)


def pitch_window(x):
    """The part of a recorded note its pitch is measured on: from 80 ms (a fifth of a short note's
    sound) after its level (RMS over 20 ms, so a click at the start does not set it) first comes
    within 20 dB of its peak (past the attack, a player's scoop into the note) until it falls
    25 dB under its peak (a damped note's few sounding cycles, not the noise after), at most
    0.82 s."""
    win = int(0.02 * SR)
    level = np.sqrt(np.convolve((x ** 2).mean(axis=1), np.ones(win) / win, mode="same"))
    peak = level.max()
    onset = int(np.argmax(level > peak * 0.1))
    loud = np.nonzero(level > peak * 10 ** (-25 / 20))[0]
    last = int(loud[-1]) if len(loud) else len(x)
    # A short note (staccato) skips a fifth of what it sounds for, not the whole 80 ms.
    start = onset + min(int(0.08 * SR), (last - onset) // 5)
    end = min(last, start + int(0.82 * SR))
    return x[start:max(end, start + int(0.1 * SR))]


def sample_pitch(x, nominal):
    """A recorded note's offset from `nominal` Hz in cents: the median over its first eight
    harmonics (each the spectrum's peak within 80 cents of k times nominal, those within 40 dB
    of the strongest), as one partial can sit off the others (a body resonance near it, the
    pitch a pluck settles to); and the level at half-integer multiples of nominal against the
    harmonics (dB), the weaker of 1.5 and 2.5 times nominal: near 0 or above, the note sounds an
    octave below nominal."""
    mono = x.mean(axis=1)
    n = 1 << max(19, int(math.ceil(math.log2(len(mono)))) + 2)
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono)), n))
    freqs = np.fft.rfftfreq(n, 1 / SR)

    def peak(centre, cents):
        a, b = np.searchsorted(freqs, [centre * 2 ** (-cents / 1200), centre * 2 ** (cents / 1200)])
        i = a + int(np.argmax(spec[a:b]))
        y0, y1, y2 = (np.log(spec[j] + 1e-30) for j in (i - 1, i, i + 1))
        d = 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2) if y0 - 2 * y1 + y2 else 0.0
        return freqs[i] + d * (freqs[1] - freqs[0]), spec[i]

    found = [(1200 * math.log2(f / (k * nominal)), m) for k in range(1, 9) if k * nominal < SR * 0.4
             for f, m in [peak(k * nominal, 80)]]
    top = max(m for _, m in found)
    off = float(np.median([c for c, m in found if m >= top * 0.01]))
    # Not at half nominal itself, where a low rumble or a body resonance can sit.
    halves = min(peak(k * nominal, 80)[1] for k in (1.5, 2.5))
    return off, 20 * math.log10(halves / top)


def sfz_retune(regions, cc, keyswitch, file, low, high):
    """Measures the recorded note of every attack region in the instrument's range (low to high)
    against its key and brings it to pitch (`_retune`, cents, in place of the library's tune). A note more
    than 75 cents off, or sounding an octave below its key, fails the build: the library's note
    names are wrong there."""
    for r in regions:
        keys = sfz_range(r, "lokey", "hikey", 0, 127)
        if not sfz_plays(r, cc, keyswitch, "attack") or keys[1] < low or keys[0] > high:
            continue
        data, rate = read_sample(r["_path"])
        x = data[sfz_offset(r, cc):]
        if rate != SR:
            ratio = Fraction(rate, SR).limit_denominator(1000)
            x = resample_poly(x, ratio.denominator, ratio.numerator, axis=0)
        x = pitch_window(x)
        key = sfz_key(r.get("pitch_keycenter", r.get("key", "60")))
        # The recording itself, against its key (a transpose plays it that many semitones away);
        # the library's own tune is replaced by the measured correction.
        nominal = 440 * 2 ** ((key - 69 - float(r.get("transpose", 0))) / 12)
        off, half_db = sample_pitch(x, nominal)
        if abs(off) > 75 or half_db > -6:
            sys.exit(f"{file}: {r['sample']} sounds {off:+.0f} cents from key {key} "
                     f"(half-harmonic level {half_db:+.0f} dB)")
        r["_retune"] = -off - float(r.get("tune", 0))


def sfz_trigger_zones(spec, kit, src, regions, cc, keyswitch, trigger):
    playing = [r for r in regions if sfz_plays(r, cc, keyswitch, trigger)]
    for r in playing:
        r["_keys"] = sfz_range(r, "lokey", "hikey", 0, 127)
        r["_vels"] = sfz_range(r, "lovel", "hivel", 1, 127)
    def layers(key):
        """(vlo, vhi, regions) for each velocity band at a key: the bands are the edges of the
        velocity ranges of the regions on that key."""
        on_key = [r for r in playing if r["_keys"][0] <= key <= r["_keys"][1]]
        edges = sorted({1, 128} | {r["_vels"][0] for r in on_key} | {r["_vels"][1] + 1 for r in on_key})
        out = []
        for vlo, vnext in zip(edges, edges[1:]):
            if vlo > 127:
                break
            vhi = vnext - 1
            regs = tuple(i for i, r in enumerate(on_key) if r["_vels"][0] <= vhi <= r["_vels"][1]
                         and sfz_gain(r, vhi, cc) > 0)
            regs = tuple(playing.index(on_key[i]) for i in regs)
            if regs:
                out.append((vlo, vhi, regs))
        # Neighbouring bands the same regions play are one band.
        merged = []
        for vlo, vhi, regs in out:
            if merged and merged[-1][2] == regs and merged[-1][1] == vlo - 1:
                merged[-1] = (merged[-1][0], vhi, regs)
            else:
                merged.append((vlo, vhi, regs))
        # The lowest band reaches down to velocity 1, so no soft note goes unplayed.
        if merged:
            merged[0] = (1, merged[0][1], merged[0][2])
        return merged

    if kit:
        keys = {int(p): sfz_key(k) for p, k in spec.get("keys", {}).items()}
        cells = [(p, keys.get(p, p)) for p in spec["pitches"]]
    else:
        cells = [(k, k) for k in range(spec["low"], spec["high"] + 1)]
    # Consecutive keys with the same layers make one key range (instruments only).
    runs = []
    for pitch, source in cells:
        lay = layers(source)
        if not lay:
            continue
        if not kit and runs and runs[-1]["layers"] == lay and runs[-1]["hi"] == pitch - 1:
            runs[-1]["hi"] = pitch
        else:
            runs.append({"lo": pitch, "hi": pitch, "source": source, "layers": lay})
    zones = []
    for run in runs:
        bands = []
        for vlo, vhi, regs in run["layers"]:
            vel = vhi
            takes = []
            for n, (seq, rand, take) in enumerate(sfz_takes([playing[i] for i in regs])):
                if kit:
                    root, play_at = run["lo"], run["source"]
                else:
                    root = play_at = sfz_key(take[0].get("pitch_keycenter", run["source"]))
                parts = [sfz_voice(r, play_at, vel, cc) for r in take]
                x = np.zeros((max(len(p) for p in parts), 2))
                for p in parts:
                    x[:len(p)] += p
                x = trim_start(x)
                loop = None
                if spec.get("sustain") and trigger == "attack":
                    x, loop = sustain_loop(x, spec["max_seconds"])
                else:
                    x = decay_cut(x, spec["max_seconds"])
                if not len(x) or np.max(np.abs(x)) < 1e-6:
                    if trigger == "release":
                        continue
                    sys.exit(f"{src['file']}: key {run['source']} at velocity {vel} is silent")
                name = ("rel-" if trigger == "release" else "") + \
                    f"{run['lo']:03d}-{run['hi']:03d}-{vel:03d}" + (f"-{n + 1}" if n else "")
                zone = {"root": root, "lo": run["lo"], "hi": run["hi"], "vel": vel, "vlo": vlo,
                        "vhi": vhi, "audio": x, "file": name + ".flac"}
                if loop:
                    zone["loop"] = loop
                if trigger == "release":
                    zone["trigger"] = "release"
                    zone["rt_decay"] = max(float(r.get("rt_decay", 0)) for r in take)
                if seq:
                    zone["seq"] = list(seq)
                if rand:
                    zone["rand"] = [round(rand[0], 6), round(rand[1], 6)]
                takes.append(zone)
            if takes:
                bands.append(takes)
        around = int(spec.get("alternate_layers", 0))
        if kit and trigger == "attack" and around and all(len(t) == 1 for t in bands):
            # No recorded takes: the layers either side, nearest first, are this band's takes.
            for i, takes in enumerate(bands):
                own = takes[0]
                near = sorted((j for j in range(len(bands)) if j != i and abs(j - i) <= around),
                              key=lambda j: (abs(j - i), j))
                for j in near:
                    other = bands[j][0]
                    takes.append({**own, "vel": other["vel"], "audio": other["audio"],
                                  "file": other["file"]})
                if len(takes) > 1:
                    for k, t in enumerate(takes):
                        t["seq"] = [k + 1, len(takes)]
        for takes in bands:
            zones.extend(takes)
    return zones


ONSET_LIMIT_MS = 10


def onset_ms(x):
    """How long a zone takes to speak: milliseconds from its first frame to the first frame
    louder than a tenth of its peak (20 dB under it)."""
    level = np.abs(x).max(axis=1)
    return 1000 * int(np.argmax(level > level.max() * 0.1)) / SR


def onset_check(name, spec, zones, kit):
    """Every recorded zone a note-on plays must speak within ONSET_LIMIT_MS of the note's start,
    so a note written on the beat sounds on it. An instrument that speaks later by nature (a bow
    or a breath building the tone, a shaker's rattle) or by its recordings' lead-in declares it:
    onset_ms {typical, longest} (a kit: per pitch), the median and longest measured here, which
    its description states as "<typical> ms" and "<longest> ms". Fails on an undeclared late
    zone, a declaration where none is late, or stated numbers more than 2 ms or 15% off."""
    measured = {}
    seen = set()
    for z in zones:
        if z.get("trigger") == "release" or id(z["audio"]) in seen:
            continue
        seen.add(id(z["audio"]))
        measured.setdefault(str(z["root"]) if kit else "", []).append(onset_ms(z["audio"]))
    declared = spec.get("onset_ms", {})
    if not kit:
        declared = {"": declared} if declared else {}
    problems = []
    for key, values in sorted(measured.items()):
        typical, longest = float(np.median(values)), max(values)
        where = f"pitch {key}" if kit else "its zones"
        stated = declared.get(key)
        if longest <= ONSET_LIMIT_MS:
            if stated:
                problems.append(f"{where} speak within {ONSET_LIMIT_MS} ms (longest {longest:.1f}): "
                                f"drop its onset_ms")
            continue
        if not stated:
            problems.append(f"{where} speak {typical:.1f} ms after the note starts (longest "
                            f"{longest:.1f} ms), over {ONSET_LIMIT_MS} ms: set onset_ms "
                            f"{{\"typical\": {round(typical)}, \"longest\": {round(longest)}}} and "
                            f"state both in the description")
            continue
        for label, value in (("typical", typical), ("longest", longest)):
            if abs(stated[label] - value) > max(2.0, 0.15 * value):
                problems.append(f"{where}: onset_ms {label} says {stated[label]} ms, measured "
                                f"{value:.1f} ms")
            if f"{stated[label]} ms" not in spec["description"]:
                problems.append(f"{where}: the description does not state its {label} onset "
                                f"\"{stated[label]} ms\"")
    for key in set(declared) - set(measured):
        problems.append(f"onset_ms names pitch {key}, which the kit does not play")
    if problems:
        sys.exit(f"{name}: " + "; ".join(problems))
    every = [v for values in measured.values() for v in values]
    print(f"{name}: onset typical {np.median(every):.1f} ms, longest {max(every):.1f} ms", flush=True)


def borrowed_zones(spec, borrow, own, libraries):
    """A kit's pitches read from another library ("borrow": the drums a kit has no recording of,
    such as cymbals), kept at that library's own balance against a drum both kits have
    (level_by, a pitch): the borrowed library's loudest hit of it is set to this kit's."""
    ref = int(borrow["level_by"])
    pitches = [p for p in borrow["pitches"]] + ([ref] if ref not in borrow["pitches"] else [])
    part = {**borrow, "pitches": pitches, "max_seconds": spec["max_seconds"]}
    zones = sfz_zones(part, libraries[borrow["sfz"]["library"]]["dir"], kit=True)

    def loudest(zs):
        return max(float(np.max(np.abs(z["audio"]))) for z in zs
                   if z["root"] == ref and z.get("trigger") != "release")

    gain = loudest(own) / loudest(zones)
    scaled = {}
    out = []
    for z in zones:
        if z["root"] not in borrow["pitches"]:
            continue
        key = id(z["audio"])
        if key not in scaled:
            scaled[key] = z["audio"] * gain
        out.append({**z, "audio": scaled[key]})
    return out


def main():
    content_path, out_dir = sys.argv[1], sys.argv[2]
    content = json.load(open(content_path))
    global PEAK_DB
    PEAK_DB = float(content["peak_db"])
    sf = content["soundfont"]
    sf2 = sf["file"]
    digest = hashlib.sha256(open(sf2, "rb").read()).hexdigest()
    if digest != sf["sha256"]:
        sys.exit(f"{sf2}: sha256 {digest}, expected {sf['sha256']}")
    if "--probe-kits" in sys.argv:
        probe_kits(sf2, content)
        return
    only = os.environ.get("CF_MUSIC_ONLY", "").split(",") if os.environ.get("CF_MUSIC_ONLY") else None
    os.makedirs(out_dir, exist_ok=True)
    libraries = content.get("sfz_libraries", {})
    # A name with "same_as" plays another's content (a plain name pointed at the recorded
    # instrument): its folder is a link to that one's, checked to cover the same notes.
    aliases = {}
    for group in ("instruments", "kits"):
        for name, spec in content[group].items():
            if "same_as" in spec:
                target = content[group][spec["same_as"]]
                if "same_as" in target:
                    sys.exit(f"{name}: same_as {spec['same_as']}, itself a link")
                if group == "kits" and spec["pitches"] != target["pitches"]:
                    sys.exit(f"{name}: pitches differ from {spec['same_as']}'s")
                aliases[name] = spec["same_as"]
    gains = {}

    def needed(name, group):
        # A name levelled with another (level_with) is built with it, for its gain.
        return only is None or name in only or any(
            s.get("level_with") == name and n in only for n, s in content[group].items())

    def level(name, spec, zones):
        """The gain for a name's zones: its own (its loudest note at peak_db), or with
        level_with that of the name it is played beside (ghost notes beside the plucks, a
        kit's room mics beside its close mics), so the two keep their recorded balance."""
        if "level_with" in spec:
            gain = gains[spec["level_with"]]
            for audio in {id(z["audio"]): z["audio"] for z in zones}.values():
                audio *= 10 ** (gain / 20)
        else:
            gain = normalise(zones)
        gains[name] = gain
        return gain

    for name, spec in content["instruments"].items():
        if "synth" in spec or name in aliases or not needed(name, "instruments"):
            continue
        if "sfz" in spec or spec.get("synthesised") == "808_bass":
            if "sfz" in spec:
                zones = sfz_zones(spec, libraries[spec["sfz"]["library"]]["dir"], kit=False)
                onset_check(name, spec, zones, kit=False)
            else:
                zones = bass_808(spec)
            gain = level(name, spec, zones)
            if not only or name in only:
                save(out_dir, name, zones, {"kind": "instrument", "gain_db": round(gain, 3)})
        else:
            instrument(sf2, name, spec, out_dir)
    choke = content["choke_groups"]
    for name, spec in content["kits"].items():
        if name in aliases or not needed(name, "kits"):
            continue
        if "sfz" in spec:
            own = [p for p in spec["pitches"] if not any(p in b["pitches"] for b in spec.get("borrow", []))]
            zones = sfz_zones({**spec, "pitches": own}, libraries[spec["sfz"]["library"]]["dir"], kit=True)
            for b in spec.get("borrow", []):
                zones += borrowed_zones(spec, b, zones, libraries)
            onset_check(name, spec, zones, kit=True)
        elif "source" in spec:
            hits = kit_hits(sf2, spec, spec["pitches"])
            if spec.get("lofi"):
                hits = {k: lofi(v) for k, v in hits.items()}
            zones = kit_zones(hits, spec)
        elif spec.get("synthesised") == "808":
            zones = kit_808(spec)
        else:
            zones = kit_909(spec)
        gain = level(name, spec, zones)
        if only and name not in only:
            continue
        save(out_dir, name, zones, {"kind": "kit", "one_shot": True, "choke_groups": choke,
                                    "gain_db": round(gain, 3)})
    for name, target in aliases.items():
        if only and name not in only:
            continue
        link = os.path.join(out_dir, name)
        if os.path.lexists(link):
            os.remove(link)
        os.symlink(target, link)
        print(f"{name}: {target}'s content", flush=True)
    if only:
        return
    manifest = {
        "sample_rate": SR,
        "instruments": [n for n, s in content["instruments"].items() if "synth" not in s],
        "kits": list(content["kits"]),
        "presets": {n: s["synth"] for n, s in content["instruments"].items() if "synth" in s},
        "soundfont_sha256": sf["sha256"],
    }
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1, sort_keys=True)


if __name__ == "__main__":
    main()
