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
        m = re.match(r"\s*#define\s+(\$\w+)\s+(\S+)", line)
        if m:
            defines[m.group(1)] = m.group(2)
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
    regions, current = [], None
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
            else:
                current = None
            continue
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        value = text[m.end():end].strip()
        if m.group(2) != "sample":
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
    base = os.path.join(os.path.dirname(path), control.get("default_path", "").replace("\\", "/"))
    for r in regions:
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
    """A controller's value (0-127) through the opcode's curve (SFZ's built-in curves 0-6) as 0-1
    or -1-1."""
    x = value / 127
    shape = int(r.get(f"{opcode}_curvecc{n}", 0))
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


def read_sample(path):
    """A WAV or FLAC as float64 [n, 2] and its rate."""
    if path not in _SAMPLES:
        if path.lower().endswith(".flac"):
            wav = subprocess.run(["flac", "-d", "-s", "-c", path], check=True, capture_output=True).stdout
            rate, data = wavfile.read(io.BytesIO(wav))
        else:
            rate, data = wavfile.read(path)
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


def sfz_voice(r, root, vel, cc):
    """A region's sample as heard when a note plays it, at 48 kHz, pitched so that `root` plays
    it at the region's own pitch (tune and transpose applied), with its gain and pan."""
    cc = {**cc, 131: vel}  # SFZ's extended controller 131: the note's velocity
    data, rate = read_sample(r["_path"])
    start = int(r.get("offset", 0))
    end = int(r["end"]) + 1 if "end" in r else len(data)
    x = data[start:end]
    keycenter = sfz_key(r.get("pitch_keycenter", r.get("key", "60")))
    track = float(r.get("pitch_keytrack", 100)) / 100
    cents = (root - keycenter) * 100 * track + float(r.get("transpose", 0)) * 100 + float(r.get("tune", 0))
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
    if r.get("fil_type", "lpf_2p") in ("lpf_1p", "lpf_2p") and "cutoff" in r:
        # The low-pass a region's tone controls set, at their defaults (cc 131 is the velocity).
        cents = sum(float(v) * cc_curve(r, "cutoff", m.group(1), vel if m.group(1) == "131"
                                        else cc.get(int(m.group(1)), 0))
                    for k, v in r.items() for m in [re.fullmatch(r"cutoff_?(?:on)?cc(\d+)", k)] if m)
        hz = float(r["cutoff"]) * 2 ** (cents / 1200)
        if hz < SR * 0.45:
            if r.get("fil_type", "lpf_2p") == "lpf_1p":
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


def sfz_zones(spec, library_dir, kit):
    """Zones for an instrument (key ranges) or a kit (one key per pitch, by `keys`): those a
    note-on plays, then those its note-off plays (release-triggered regions: key-off noise,
    release tails), marked "trigger": "release" with the region's rt_decay (dB less per second
    the note was held)."""
    src = spec["sfz"]
    regions, cc = sfz_regions(os.path.join(library_dir, src["file"]), src.get("defines", {}))
    cc.update({int(k): float(v) for k, v in src.get("cc", {}).items()})
    keyswitch = sfz_key(str(src["keyswitch"])) if "keyswitch" in src else None
    zones = sfz_trigger_zones(spec, kit, src, regions, cc, keyswitch, "attack")
    if kit:
        missing = set(spec["pitches"]) - {z["root"] for z in zones}
        if missing:
            sys.exit(f"{spec['sfz']['file']}: no region plays pitches {sorted(missing)}")
    return zones + sfz_trigger_zones(spec, kit, src, regions, cc, keyswitch, "release")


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
                x = decay_cut(trim_start(x), spec["max_seconds"])
                if not len(x) or np.max(np.abs(x)) < 1e-6:
                    if trigger == "release":
                        continue
                    sys.exit(f"{src['file']}: key {run['source']} at velocity {vel} is silent")
                name = ("rel-" if trigger == "release" else "") + \
                    f"{run['lo']:03d}-{run['hi']:03d}-{vel:03d}" + (f"-{n + 1}" if n else "")
                zone = {"root": root, "lo": run["lo"], "hi": run["hi"], "vel": vel, "vlo": vlo,
                        "vhi": vhi, "audio": x, "file": name + ".flac"}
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
    for name, spec in content["instruments"].items():
        if "synth" in spec or (only and name not in only):
            continue
        if "sfz" in spec:
            zones = sfz_zones(spec, libraries[spec["sfz"]["library"]]["dir"], kit=False)
            gain = normalise(zones)
            save(out_dir, name, zones, {"kind": "instrument", "gain_db": round(gain, 3)})
        else:
            instrument(sf2, name, spec, out_dir)
    choke = content["choke_groups"]
    rendered = {}
    for name, spec in content["kits"].items():
        if only and name not in only and not (name == "kit_acoustic" and "kit_lofi" in only):
            continue
        if "sfz" in spec:
            zones = sfz_zones(spec, libraries[spec["sfz"]["library"]]["dir"], kit=True)
        elif "source" in spec:
            rendered[name] = kit_hits(sf2, spec, spec["pitches"])
            zones = kit_zones(rendered[name], spec)
        elif spec.get("synthesised"):
            zones = kit_909(spec)
        else:
            base = rendered[spec["derived_from"]]
            zones = kit_zones({k: lofi(v) for k, v in base.items() if k[0] in spec["pitches"]}, spec)
        if only and name not in only:
            continue
        gain = normalise(zones)
        save(out_dir, name, zones, {"kind": "kit", "one_shot": True, "choke_groups": choke,
                                    "gain_db": round(gain, 3)})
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
