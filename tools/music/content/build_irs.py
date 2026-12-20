#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only OR MIT
"""The convolution device's impulse responses (packages/schema/src/ir-content.json).

    build_irs.py <ir-content.json> <out dir> [--sources <dir>]

For each response: reads its source files out of their Zenodo archives (HTTP range requests on
the zip: only the files used are downloaded; with --sources, from <dir>/<archive path> instead),
or, for a source with a `dir`, from that folder of tools/music/content/irs (the folder `irs`
beside this script), checks each file's SHA-256, makes a stereo pair as the entry's `stereo`
says, low-passes it where `lowpass_hz` says (a measurement's noise above its sweep), trims the
travel time before the first sound, carries each octave band's decay on past the measurement's noise floor
(extend_tail), fades the last 5%, measures its T30, stores it as 24-bit FLAC at -1 dBFS peak and
writes the gain to unit energy into zones.json. Fails if the measured decay is more than 20% from the
content file's decay_seconds. Writes <out>/irs.json, <out>/ir_<name>/{zones.json, ir.flac} and
<out>/licences/impulse-responses-ATTRIBUTION.txt.
"""

import hashlib
import io
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import urllib.request
import zipfile

import numpy as np


class RemoteFile(io.RawIOBase):
    """A file over HTTP, read by range requests (for zipfile)."""

    def __init__(self, url):
        req = urllib.request.Request(url, method='HEAD')
        with urllib.request.urlopen(req, timeout=120) as r:
            self.size = int(r.headers['Content-Length'])
            self.url = r.url
        self.pos = 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def readinto(self, b):
        if self.pos >= self.size or len(b) == 0:
            return 0
        end = min(self.size, self.pos + len(b)) - 1
        for attempt in range(5):
            try:
                req = urllib.request.Request(self.url, headers={'Range': f'bytes={self.pos}-{end}'})
                with urllib.request.urlopen(req, timeout=300) as r:
                    data = r.read()
                break
            except OSError:
                if attempt == 4:
                    raise
        b[: len(data)] = data
        self.pos += len(data)
        return len(data)


def read_source(source, path, sha256, local):
    if 'dir' in source:
        here = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'irs', source['dir'])
        data = open(os.path.join(here, path), 'rb').read()
    elif local:
        data = open(os.path.join(local, path), 'rb').read()
    else:
        z = zipfile.ZipFile(io.BufferedReader(RemoteFile(source['archive']), buffer_size=1 << 20))
        data = z.read(path)
    digest = hashlib.sha256(data).hexdigest()
    if digest != sha256:
        sys.exit(f'{path}: SHA-256 {digest}, expected {sha256}')
    return data


def read_wav(data):
    """A WAV's samples as float64 [frames, channels]: PCM 16/24/32-bit or 32-bit float."""
    if data[:4] != b'RIFF' or data[8:12] != b'WAVE':
        sys.exit('not a WAV file')
    at = 12
    fmt = None
    while at + 8 <= len(data):
        cid, size = data[at:at + 4], struct.unpack('<I', data[at + 4:at + 8])[0]
        body = data[at + 8:at + 8 + size]
        if cid == b'fmt ':
            tag, channels, rate = struct.unpack('<HHI', body[:8])
            bits = struct.unpack('<H', body[14:16])[0]
            if tag == 0xFFFE:
                tag = struct.unpack('<H', body[24:26])[0]
            fmt = (tag, channels, rate, bits)
        elif cid == b'data':
            tag, channels, rate, bits = fmt
            if tag == 3 and bits == 32:
                x = np.frombuffer(body, dtype='<f4').astype(np.float64)
            elif tag == 1 and bits == 16:
                x = np.frombuffer(body, dtype='<i2') / 32768.0
            elif tag == 1 and bits == 32:
                x = np.frombuffer(body, dtype='<i4') / 2147483648.0
            elif tag == 1 and bits == 24:
                b = np.frombuffer(body, dtype=np.uint8).reshape(-1, 3).astype(np.int32)
                v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
                v = np.where(v >= 1 << 23, v - (1 << 24), v)
                x = v / 8388608.0
            else:
                sys.exit(f'unsupported WAV format {tag}/{bits}')
            return x.reshape(-1, channels), rate
        at += 8 + size + (size % 2)
    sys.exit('no data in WAV')


def stereo(spec, sources):
    kind = spec['kind']
    if kind == 'files':
        return np.stack([s[:, 0] for s in sources], axis=1)
    x = sources[0]
    if kind == 'channels':
        return x[:, spec['channels']]
    if kind == 'ambisonic_cardioids':
        # ACN order, SN3D: W, Y, Z, X. Aim the pair either side of the direct sound's direction
        # (the first 2 ms from the strongest sample).
        w, y, xx = x[:, 0], x[:, 1], x[:, 3]
        peak = int(np.argmax(np.abs(w)))
        win = slice(max(0, peak - 48), peak + 96)
        az = math.atan2(float(np.dot(w[win], y[win])), float(np.dot(w[win], xx[win])))
        half = math.radians(spec['half_angle_deg'])
        cardioid = lambda a: 0.5 * (w + math.cos(a) * xx + math.sin(a) * y)
        return np.stack([cardioid(az + half), cardioid(az - half)], axis=1)
    sys.exit(f'unknown stereo kind {kind}')


BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]


def band_masks(nfft, rate):
    """Octave-band masks on the rfft bins that sum to 1 (raised-cosine crossovers in log
    frequency, the lowest band down to 0 Hz and the highest up to Nyquist)."""
    f = np.fft.rfftfreq(nfft, 1 / rate)
    lf = np.log2(np.maximum(f, 1e-9))
    edges = [math.log2(b) for b in BANDS]
    masks = []
    for i in range(len(BANDS)):
        m = np.ones_like(f)
        if i > 0:  # rise across the edge with the band below
            a = (edges[i - 1] + edges[i]) / 2
            t = np.clip((lf - a) / 1.0 + 0.5, 0, 1)
            m *= np.sin(t * math.pi / 2) ** 2
        if i < len(BANDS) - 1:
            a = (edges[i] + edges[i + 1]) / 2
            t = np.clip((lf - a) / 1.0 + 0.5, 0, 1)
            m *= np.cos(t * math.pi / 2) ** 2
        masks.append(m)
    return masks


def envelope_db(x, rate):
    n = rate // 20  # 50 ms
    env = np.convolve(x ** 2, np.ones(n) / n, mode='same')
    return 10 * np.log10(env + 1e-30)


def extend_tail(x, rate, seed):
    """Each octave band of each channel: where its decay sinks to 10 dB over the measurement's
    noise, the decay fitted above that point is carried on by band-limited noise (seeded, so
    the build is the same every time) down to 100 dB under the band's peak, crossfaded over
    20 ms. Returns the response and the floor (dB under the peak) it replaced."""
    rng = np.random.default_rng(seed)
    length = len(x)
    out_len = length + 12 * rate
    nfft = 1 << int(math.ceil(math.log2(out_len)))
    masks = band_masks(nfft, rate)
    out = np.zeros((out_len, x.shape[1]))
    floors = []
    xfade = rate // 50
    for c in range(x.shape[1]):
        spec = np.fft.rfft(x[:, c], nfft)
        for b, m in enumerate(masks):
            xb = np.fft.irfft(spec * m, nfft)[:length]
            env = envelope_db(xb, rate)
            top = int(np.argmax(env))
            peak = env[top]
            floor = 10 * np.log10(np.mean(xb[-length // 10:] ** 2) + 1e-30)
            floors.append(floor - peak)
            below = np.nonzero(env[top:] < floor + 10)[0]
            cut = top + int(below[0]) if len(below) else length
            # The decay rate from 5 dB under the peak to the cut.
            start = top + int(np.argmax(env[top:] < peak - 5))
            yb = np.zeros(out_len)
            if cut - start > rate // 20:
                t = np.arange(start, cut) / rate
                slope, icpt = np.polyfit(t, env[start:cut], 1)
            else:
                slope = 0.0
            stop = cut
            if slope < -3 and cut < length:
                level_at = icpt + slope * cut / rate  # dB (power), the fit at the cut
                stop = min(out_len, cut + int((peak - 100 - level_at) / slope * rate))
            if stop <= cut + xfade:
                yb[:length] = xb  # no usable decay to carry on: keep it as measured
            else:
                noise = np.fft.irfft(np.fft.rfft(rng.standard_normal(nfft)) * m, nfft)[: stop - cut + xfade]
                noise /= math.sqrt(np.mean(noise ** 2))
                tt = (np.arange(len(noise)) - xfade) / rate
                synth = noise * 10 ** ((level_at + slope * tt) / 20)
                a = cut - xfade
                yb[:a] = xb[:a]
                ramp = 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, xfade))
                yb[a:cut] = xb[a:cut] * (1 - ramp) + synth[:xfade] * ramp
                yb[cut:stop] = synth[xfade: xfade + stop - cut]
            out[:, c] += yb
    level = np.max(np.abs(out), axis=1)
    last = int(np.nonzero(level > np.max(level) * 10 ** (-100 / 20))[0][-1]) + 1
    return out[:last], float(np.median(floors))


def lowpass(x, rate, hz):
    """Zero-phase low-pass: a raised-cosine fall over the 2 kHz above hz."""
    X = np.fft.rfft(x, axis=0)
    f = np.fft.rfftfreq(len(x), 1 / rate)
    t = np.clip((f - hz) / 2000, 0, 1)
    return np.fft.irfft(X * (0.5 + 0.5 * np.cos(np.pi * t))[:, None], len(x), axis=0)


def shape(x, rate, seed):
    """Trims the travel time, carries the tail on past the noise floor (extend_tail) and fades
    the last 5%; returns the response, its T30 (s) and the floor it replaced (dB)."""
    level = np.max(np.abs(x), axis=1)
    peak = float(np.max(level))
    onset = int(np.argmax(level > 0.1 * peak))
    x = x[max(0, onset - rate // 1000):]
    x, floor_db = extend_tail(x, rate, seed)
    fade = max(1, len(x) // 20)
    x[-fade:] *= (0.5 + 0.5 * np.cos(np.linspace(0, math.pi, fade)))[:, None]
    p = np.sum(x ** 2, axis=1)
    sch = np.cumsum(p[::-1])[::-1]
    sch_db = 10 * np.log10(sch / sch[0] + 1e-30)
    t5 = int(np.argmax(sch_db < -5))
    t35 = int(np.argmax(sch_db < -35))
    t30 = 2 * (t35 - t5) / rate if t35 > t5 else float('nan')
    return x, t30, floor_db


def write_flac(path, x, rate):
    q = np.clip(np.round(x * 8388608.0), -8388608, 8388607).astype(np.int32)
    raw = q.reshape(-1).astype('<i4').view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    wav = path[:-5] + '.wav'
    with open(wav, 'wb') as f:
        data = len(raw)
        f.write(b'RIFF' + struct.pack('<I', 36 + data) + b'WAVEfmt ')
        f.write(struct.pack('<IHHIIHH', 16, 1, 2, rate, rate * 6, 6, 24))
        f.write(b'data' + struct.pack('<I', data) + raw)
    if shutil.which('flac'):
        # The PCM as raw little-endian 24-bit: flac takes it without a WAV header to question.
        subprocess.run(['flac', '-8', '--silent', '--force', '--no-seektable', '--force-raw-format',
                        '--endian=little', '--sign=signed', '--channels=2', '--bps=24',
                        f'--sample-rate={rate}', '-o', path, '-'], input=raw, check=True)
        os.remove(wav)
        return os.path.basename(path)
    return os.path.basename(wav)


def main():
    args = sys.argv[1:]
    local = None
    if '--sources' in args:
        i = args.index('--sources')
        local = args[i + 1]
        del args[i:i + 2]
    content = json.load(open(args[0]))
    out = args[1]
    rate = content['sample_rate']
    os.makedirs(os.path.join(out, 'licences'), exist_ok=True)
    manifest = {}
    credits = [
        'Impulse responses of the convolution device (cuttingfloor music engine)',
        '',
        'Each response below is an adaptation of a recording published under a Creative Commons',
        'Attribution licence; the licence texts are in this folder. Changes made: a stereo pair',
        'taken (or decoded) from the recording as stated, low-passed where stated, the travel time',
        'before the first sound trimmed; in each octave band, past the point where its decay comes within 10 dB of the',
        'measurement noise, the fitted decay carried on with band-limited noise; the end faded,',
        'the level scaled, and stored as 24-bit FLAC. The adaptations are shared under the same',
        'licence as their source.',
        'No endorsement by the creators is implied. The recordings are provided as-is, without',
        'warranties (see the licence texts).',
        '',
    ]
    for name, spec in content['irs'].items():
        source = content['sources'][spec['source']]
        loaded = []
        for f in spec['files']:
            x, r = read_wav(read_source(source, f['path'], f['sha256'], local))
            if r != rate:
                sys.exit(f'{name}: {f["path"]} is {r} Hz, not {rate}')
            loaded.append(x)
        x = stereo(spec['stereo'], loaded)
        if 'lowpass_hz' in spec:
            x = lowpass(x, rate, spec['lowpass_hz'])
        x, t30, floor_db = shape(x, rate, seed=sum(name.encode()))
        stated = spec['decay_seconds']
        if not (abs(t30 - stated) <= 0.2 * stated):
            sys.exit(f'{name}: measured T30 {t30:.2f} s, the content file says {stated} s')
        energy = float(np.mean(np.sum(x ** 2, axis=0)))
        store = 10 ** (-1 / 20) / float(np.max(np.abs(x)))
        unit = 1 / math.sqrt(energy)
        folder = os.path.join(out, f'ir_{name}')
        os.makedirs(folder, exist_ok=True)
        file = write_flac(os.path.join(folder, 'ir.flac'), x * store, rate)
        zones = {'gain_db': round(20 * math.log10(unit / store), 6), 'zones': [{'file': file}]}
        json.dump(zones, open(os.path.join(folder, 'zones.json'), 'w'), indent=1)
        manifest[name] = {
            'seconds': round(len(x) / rate, 3),
            'decay_seconds': round(t30, 2),
            'floor_db': round(floor_db, 1),
            'licence': source['licence'],
        }
        print(f'{name}: {len(x) / rate:.2f} s, T30 {t30:.2f} s, floor {floor_db:.1f} dB', flush=True)
        doi = f' (doi:{source["doi"]})' if 'doi' in source else ''
        files = ', '.join(f['path'] + (f' ({f["url"]})' if 'url' in f else '') for f in spec['files'])
        credits += [
            f'ir_{name}: {spec["description"]}',
            f'  From: {source["title"]}, by {source["creators"]}',
            f'  {source["record"]}{doi}, licence {source["licence"]} ({source["licence_file"]})',
            f'  Files: {files}',
            f'  Stereo: {spec["stereo"]["note"]}',
            f'  Please cite: {source["citation"]}',
            '',
        ]
    json.dump({'sample_rate': rate, 'irs': manifest}, open(os.path.join(out, 'irs.json'), 'w'), indent=1)
    open(os.path.join(out, 'licences', 'impulse-responses-ATTRIBUTION.txt'), 'w').write('\n'.join(credits))


if __name__ == '__main__':
    main()
