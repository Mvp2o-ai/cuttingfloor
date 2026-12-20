// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// One version of a score as a playable graph: cf-music's processors (dsp.h, sources.h) wired the
// way cf-music's Tracktion Edit wires them, so the samples match a cf-music render.
//
// What Tracktion does, reproduced here (tracktion_engine at the commit the Dockerfile pins):
//  - A track's node: the tracks whose output is this track, summed (or silence), then its
//    plugins in order. cf-music's order: aux return (when the track receives sends), clips,
//    devices (instruments, then effects), pre-gain sends, the fader (FaderFx), post-gain sends.
//    A track with no sound source, no input track and no return makes no node at all.
//  - Every sum (a group's inputs, an aux return with its sends, the master) delays its shorter
//    inputs so all arrive with the longest input's latency (SummingNode's LatencyNodes).
//  - A plugin is told the time of its block minus the latency up to and including itself
//    (PluginNode's automationAdjustmentTime), so cf-music's processors see `pos = g - lat`.
//  - An aux send passes its input on; the return adds input x gain, the gain read once per
//    128-sample block (GainNode: its SmoothedValue is reset to the new value, so it steps):
//    gain = volumeFaderPositionToGain (decibelsToVolumeFaderPosition (level_db)), in float.
//  - The master: float sum of the top-level tracks, master devices, then the master volume
//    plugin at 0 dB, centre, linear pan law: both channels x the same float near 1.
//  - The renderer plays from 0 and drops the graph's total latency from the front.
// Blocks are 128 samples of the graph clock g, as cf-music renders them.
#pragma once

#include "model.h"

#ifdef CF_LIVE_STRETCH
#include "signalsmith-stretch/signalsmith-stretch.h"
#endif

#include <atomic>
#include <cstring>

namespace cflive
{
using cf::Audio;
using cf::Processor;

constexpr int blockSize = 128;
constexpr size_t maxVoices = 192;  // per instrument; the oldest is let go past this
constexpr size_t maxClipsPlaying = 64;

//==============================================================================
/** Tracktion's fader-position conversions (tracktion_AudioUtilities.cpp), in float as there. */
inline float decibelsToVolumeFaderPosition (float db) { return (db > -100.0f) ? std::exp ((db - 6.0f) * (1.0f / 20.0f)) : 0.0f; }
inline float volumeFaderPositionToGain (float pos) { return (pos > 0.0f) ? std::pow (10.0f, ((20.0f * logf (pos)) + 6.0f) * (1.0f / 20.0f)) : 0.0f; }
/** An aux send's gain for a level in dB: the parameter's range clips the position to [0, 1]. */
inline float sendGain (double db) { return volumeFaderPositionToGain (std::clamp (decibelsToVolumeFaderPosition ((float) db), 0.0f, 1.0f)); }

//==============================================================================
/** Content and media the host has handed over. Changed only on the control thread; graphs keep
    shared pointers to the audio they play, so dropping an asset never pulls it from a graph. */
struct Assets
{
    struct Instrument
    {
        json::Value doc;                                   // zones.json
        std::vector<std::shared_ptr<const Audio>> audio;  // per zone, in the doc's order; null until given
    };
    Manifest manifest;
    std::map<std::string, Instrument> instruments;
    std::map<std::string, std::shared_ptr<const Audio>> media;
};

/** A zones.json entry as cf-music reads it (cf::readZone). */
inline cf::Zone zoneOf (const json::Value& zv, bool exact)
{
    return cf::readZone ([&] (const char* key, int i, double fallback) {
        const auto& v = i < 0 ? zv[key] : zv[key][(size_t) i];
        return v.isNumber() ? v.asNumber() : fallback;
    }, exact, zv["trigger"].isString() && zv["trigger"].str == "release");
}

//==============================================================================
/** cf-music's LimiterFx with its running maximum in a fixed ring instead of a std::deque (whose
    blocks are allocated and freed as the window slides). Same arithmetic, same samples. */
struct LiveLimiter : cf::LimiterFx
{
    std::array<int64_t, taps + 1> qi {};
    std::array<double, taps + 1> qv {};
    size_t qHead = 0, qSize = 0;

    using cf::LimiterFx::LimiterFx;

    void prepare (double s) override { cf::LimiterFx::prepare (s); qHead = 0; qSize = 0; }

    void process (float* L, float* R, int n, int64_t pos) override
    {
        constexpr size_t cap = taps + 1;
        const int lat = latency();
        for (int i = 0; i < n; ++i)
        {
            const int64_t c = count++;
            const auto at = (size_t) (c % taps);
            histL[at] = histL[at + taps] = L[i];
            histR[at] = histR[at + taps] = R[i];
            delayL[ring (c, delayL.size())] = L[i];
            delayR[ring (c, delayR.size())] = R[i];
            const int64_t m = c - half;
            const double tm = (double) (pos + i - half) / sr;
            const double ceil = cf::dbToGain (ceiling.at (tm));
            const double level = std::max (std::abs ((double) L[i]), std::abs ((double) R[i]));
            while (qSize > 0 && qv[(qHead + qSize - 1) % cap] <= level) --qSize;
            qi[(qHead + qSize) % cap] = c;
            qv[(qHead + qSize) % cap] = level;
            ++qSize;
            while (qi[qHead] <= c - taps) { qHead = (qHead + 1) % cap; --qSize; }
            const double bound = qv[qHead] * reach * readHigh;
            const double tp = bound <= ceil ? 0.0 : std::max (truePeak (histL, c), truePeak (histR, c));
            need[ring (m, need.size())] = tp > ceil ? ceil / tp : 1.0;
            const int64_t j = m - span - look;
            double h = 1.0;
            for (int64_t k = j - span; k <= m; ++k)
                if (k >= 0) h = std::min (h, need[ring (k, need.size())]);
            const size_t slot = ring (j, held.size());
            boxSum += h - held[slot];
            held[slot] = h;
            const double box = boxSum / (double) (look + 1);
            const double tj = (double) (pos + i - lat) / sr;
            const double rc = std::exp (-1.0 / (std::max (release.at (tj), 0.01) * 0.001 * sr));
            env = std::min (box, env + (1.0 - env) * (1.0 - rc));
            L[i] = (float) (j >= 0 ? delayL[ring (j, delayL.size())] * env : 0.0);
            R[i] = (float) (j >= 0 ? delayR[ring (j, delayR.size())] * env : 0.0);
        }
    }
};

//==============================================================================
/** Splits [a, a + n) of absolute content time at the loop's end: f (offset, count, local, wrapped)
    for each piece, local being the position in the loop (negative before the first pass). */
template <typename F>
inline void loopPieces (int64_t a, int n, int64_t loop, F&& f)
{
    int off = 0;
    while (off < n)
    {
        const int64_t abs = a + off;
        int64_t local = abs;
        bool wrapped = false;
        if (abs >= 0)
        {
            const int64_t pass = abs / loop;
            local = abs - pass * loop;
            wrapped = local == 0 && pass > 0;
        }
        const int count = (int) std::min<int64_t> (n - off, loop - local);
        f (off, count, local, wrapped);
        off += count;
    }
}

/** Gates on note starts, in a graph's absolute content time: only [startFrom, stopAt) start. */
struct Window
{
    int64_t startFrom = INT64_MIN, stopAt = INT64_MAX;
    bool allows (int64_t abs) const { return abs >= startFrom && abs < stopAt; }
};

/** Plays an instrument's note list in the loop: cf::Instrument::process, with the loop's wrap
    (the note list starts over; sounding voices carry on, moved back one loop), the gate on note
    starts, and a fixed voice capacity (reserved at build; the oldest voice goes past it). */
struct Player
{
    virtual ~Player() = default;
    virtual void process (float* L, float* R, int n, int64_t abs, int64_t loop, const Window& w) = 0;
    virtual bool idle() const = 0;
};

template <typename Inst>
struct InstrumentPlayer : Player
{
    Inst* inst;
    explicit InstrumentPlayer (Inst* i) : inst (i) { inst->voices.reserve (maxVoices); }

    bool idle() const override { return inst->voices.empty(); }

    void wrap (int64_t loop)
    {
        inst->next = 0;
        for (auto& v : inst->voices)
        {
            v.start -= loop;
            if constexpr (std::is_same_v<Inst, cf::Sampler>)
                if (v.choked >= 0) v.choked -= loop;
        }
    }

    void piece (float* L, float* R, int n, int64_t pos, int64_t base, const Window& w)
    {
        auto& in = *inst;
        const int64_t end = pos + n;
        while (in.next < in.notes.size())
        {
            const auto s = (int64_t) std::llround (in.notes[in.next].start * in.sr);
            if (s >= end) break;
            if (s < 0 || ! w.allows (base + s)) { ++in.next; continue; }
            const int at = (int) std::max<int64_t> (0, s - pos);
            if (at > 0) in.renderAll (L, R, at, pos);
            typename std::remove_reference_t<decltype (in.voices)>::value_type v;
            if (in.start (v, in.next, s))
            {
                in.started (in.next);
                if (in.voices.size() >= maxVoices) in.voices.erase (in.voices.begin());
                in.voices.push_back (std::move (v));
            }
            ++in.next;
            L += at; R += at; n -= at; pos += at;
        }
        in.renderAll (L, R, n, pos);
    }

    void process (float* L, float* R, int n, int64_t abs, int64_t loop, const Window& w) override
    {
        loopPieces (abs, n, loop, [&] (int off, int count, int64_t local, bool wrapped) {
            if (wrapped) wrap (loop);
            piece (L + off, R + off, count, local, abs + off - local, w);
        });
    }
};

/** A track's audio clips (cf::Clips), each started at its place as the loop passes it and
    played to its end, past the loop's wrap too. */
struct ClipPlayer : Player
{
    std::vector<cf::Clip> clips;  // sorted by `at`
    size_t next = 0;
    struct Playing { size_t clip; int64_t at; };
    std::vector<Playing> playing;

    ClipPlayer() { playing.reserve (maxClipsPlaying); }
    bool idle() const override { return playing.empty(); }

    void process (float* L, float* R, int n, int64_t abs, int64_t loop, const Window& w) override
    {
        loopPieces (abs, n, loop, [&] (int off, int count, int64_t local, bool wrapped) {
            if (wrapped)
            {
                next = 0;
                for (auto& p : playing) p.at -= loop;
            }
            const int64_t base = abs + off - local, end = local + count;
            while (next < clips.size() && clips[next].at < end)
            {
                if (w.allows (base + clips[next].at))
                {
                    if (playing.size() >= maxClipsPlaying) playing.erase (playing.begin());
                    playing.push_back ({ next, clips[next].at });
                }
                ++next;
            }
            for (size_t k = 0; k < playing.size();)
            {
                const auto& c = clips[playing[k].clip];
                const int64_t at = playing[k].at;
                const int64_t a = std::max (local, at);
                const int64_t b = std::min ({ end, at + c.audio->frames(), c.stop });
                const float* l = c.audio->channel (0);
                const float* r = c.audio->channel (1);
                for (int64_t q = a; q < b; ++q)
                {
                    L[off + q - local] += (float) (l[q - at] * c.gain);
                    R[off + q - local] += (float) (r[q - at] * c.gain);
                }
                if (at + c.audio->frames() <= end || c.stop <= end) playing.erase (playing.begin() + (long) k);
                else ++k;
            }
        });
    }
};

//==============================================================================
/** Delays a stereo signal by d samples (a LatencyNode). */
struct Delay
{
    int d = 0;
    std::vector<float> l, r;
    size_t mask = 0, w = 0;

    void setup (int samples)
    {
        d = samples;
        size_t size = 1;
        while (size < (size_t) d + blockSize + 1) size <<= 1;
        l.assign (size, 0.0f);
        r.assign (size, 0.0f);
        mask = size - 1;
        w = 0;
    }

    /** out += in, d samples late. */
    void add (const float* inL, const float* inR, int n, float* outL, float* outR)
    {
        if (d == 0)
        {
            for (int i = 0; i < n; ++i) { outL[i] += inL[i]; outR[i] += inR[i]; }
            return;
        }
        for (int i = 0; i < n; ++i)
        {
            l[w] = inL[i]; r[w] = inR[i];
            const size_t at = (w - (size_t) d) & mask;
            outL[i] += l[at]; outR[i] += r[at];
            w = (w + 1) & mask;
        }
    }

    void inPlace (float* L, float* R, int n)
    {
        if (d == 0) return;
        for (int i = 0; i < n; ++i)
        {
            l[w] = L[i]; r[w] = R[i];
            const size_t at = (w - (size_t) d) & mask;
            L[i] = l[at]; R[i] = r[at];
            w = (w + 1) & mask;
        }
    }
};

/** A param a version may change, wherever its copies live, and whose clock it runs on. */
struct ParamRef
{
    Param* param;
    int lat;  // the latency of the processor that reads it: its clock is g - lat
};

/** A 20 ms ramp from a param's value now to its new value, as an automation curve the processor
    reads (so filters recompute while it moves). The curve is written twice, one loop apart, so a
    ramp the loop's wrap cuts through carries on after it. */
struct Ramp
{
    ParamRef ref;
    double to = 0;
    Curve curve;   // 4 points, sized off the audio thread
    int64_t left = 0;
    bool active = false;
};

struct ParamUpdate
{
    uint64_t graph = 0;   // the graph it is for (Graph::serial)
    int64_t revision = 0;
    std::vector<Ramp> ramps;
};

//==============================================================================
struct Graph
{
    double sr = 48000;
    uint64_t serial = 0;
    int64_t revision = 0;
    int64_t loop = 0;                // samples
    std::vector<int64_t> bars;       // samples from the loop's start
    int latency = 0;                 // the whole graph's: output = content g - latency
    bool incomplete = false;         // some part is silent for want of content or media
    float masterGain = 1;

    // Audio-thread state.
    int64_t g = 0;
    Window window;

    std::vector<std::unique_ptr<Processor>> owned;
    std::vector<std::unique_ptr<Player>> players;
    std::shared_ptr<const void> keep;              // the version whose automation curves params point at
    std::map<std::string, std::vector<ParamRef>> params;

    struct Stage
    {
        enum Kind { effect, sendTap } kind = effect;
        Processor* proc = nullptr;
        int lat = 0;
        int send = -1;
    };
    struct SendTap
    {
        Param level;
        int lat = 0;
        float gain = 0;
        std::vector<float> l, r;
    };
    struct Input
    {
        int from;  // track index, or send index for a return
        Delay delay;
    };
    struct Track
    {
        std::string id;
        bool exists = true;
        std::vector<Input> inputs;    // tracks whose output is this
        bool hasReturn = false;
        Delay returnDelay;            // the track's own input, to the return's latency
        std::vector<Input> returns;   // sends to this track
        int srcLat = 0;
        std::vector<Player*> sources;
        Param gate { 1.0, nullptr };
        std::vector<Stage> chain;
        int outLat = 0;
        int output = -1;              // track index, or -1 for the master
        std::vector<float> l, r, sl, sr;
    };
    std::vector<Track> tracks;
    std::vector<int> order;
    std::vector<SendTap> sends;
    std::vector<Input> masterInputs;
    std::vector<Stage> masterChain;
    std::vector<float> ml, mr;

    bool idle() const
    {
        for (auto& p : players) if (! p->idle()) return false;
        return true;
    }

    /** Position in the loop of output sample content (g - latency), in samples. */
    int64_t outputContent() const { return g - latency; }

    static int64_t local (int64_t abs, int64_t loop) { return abs < 0 ? abs : abs % loop; }

    void runEffect (Processor* p, float* L, float* R, int n, int lat)
    {
        loopPieces (g - lat, n, loop, [&] (int off, int count, int64_t pos, bool) {
            p->process (L + off, R + off, count, pos);
        });
    }

    void runChain (std::vector<Stage>& chain, float* L, float* R, int n)
    {
        for (auto& st : chain)
        {
            if (st.kind == Stage::effect) runEffect (st.proc, L, R, n, st.lat);
            else
            {
                auto& s = sends[(size_t) st.send];
                // SendControl sets the send's level at the start of each block; GainNode applies it.
                if (g % blockSize == 0 || s.gain < 0)
                    s.gain = sendGain (s.level.at ((double) local (g - (g % blockSize) - s.lat, loop) / sr));
                for (int i = 0; i < n; ++i) { s.l[(size_t) i] = L[i] * s.gain; s.r[(size_t) i] = R[i] * s.gain; }
            }
        }
    }

    /** Renders n samples (at most a block, never across a block boundary of g) into L and R. */
    void process (float* outL, float* outR, int n)
    {
        for (int ti : order)
        {
            auto& t = tracks[(size_t) ti];
            if (! t.exists) continue;
            float* L = t.l.data();
            float* R = t.r.data();
            std::fill (L, L + n, 0.0f);
            std::fill (R, R + n, 0.0f);
            for (auto& in : t.inputs)
                in.delay.add (tracks[(size_t) in.from].l.data(), tracks[(size_t) in.from].r.data(), n, L, R);
            if (t.hasReturn)
            {
                t.returnDelay.inPlace (L, R, n);
                for (auto& in : t.returns)
                    in.delay.add (sends[(size_t) in.from].l.data(), sends[(size_t) in.from].r.data(), n, L, R);
            }
            if (! t.sources.empty())
            {
                const int64_t a = g - t.srcLat;
                if (t.gate.curve == nullptr && t.gate.base == 1.0)
                    for (auto* p : t.sources) p->process (L, R, n, a, loop, window);
                else
                {
                    float* SL = t.sl.data();
                    float* SR = t.sr.data();
                    std::fill (SL, SL + n, 0.0f);
                    std::fill (SR, SR + n, 0.0f);
                    for (auto* p : t.sources) p->process (SL, SR, n, a, loop, window);
                    for (int i = 0; i < n; ++i)
                    {
                        const double gv = t.gate.at ((double) local (a + i, loop) / sr);
                        L[i] += (float) (SL[i] * gv);
                        R[i] += (float) (SR[i] * gv);
                    }
                }
            }
            runChain (t.chain, L, R, n);
        }
        float* L = ml.data();
        float* R = mr.data();
        std::fill (L, L + n, 0.0f);
        std::fill (R, R + n, 0.0f);
        for (auto& in : masterInputs)
            in.delay.add (tracks[(size_t) in.from].l.data(), tracks[(size_t) in.from].r.data(), n, L, R);
        runChain (masterChain, L, R, n);
        for (int i = 0; i < n; ++i) { outL[i] = L[i] * masterGain; outR[i] = R[i] * masterGain; }
        g += n;
    }
};

//==============================================================================
/** Builds a graph from a checked project and the assets: main.cpp's makeDevice, makeSynth and
    clipAudio, and the Edit it makes, on the std-only model. Throws ProjectError. */
struct Builder
{
    const Project& project;
    const Assets& assets;
    const Manifest& manifest;
    double sr;
    Graph& graph;
    /** Media and instrument names the project needs that the assets lack. */
    std::set<std::string> missingMedia, missingInstruments;
    std::map<std::string, std::set<size_t>> missingZones;
    /** Each keyed compressor's bus, by device id (main.cpp's keyBuses). */
    std::map<std::string, std::shared_ptr<cf::KeyBus>> keyBuses;

    void reg (const std::string& key, Param* p, int lat) { graph.params[key].push_back ({ p, lat }); }

    std::shared_ptr<const Audio> media (const std::string& id)
    {
        auto it = assets.media.find (id);
        if (it == assets.media.end()) { missingMedia.insert (id); return nullptr; }
        return it->second;
    }

    static cf::FilterType filterType (const std::string& s) { return s == "highpass" ? cf::FilterType::highpass : s == "bandpass" ? cf::FilterType::bandpass : cf::FilterType::lowpass; }
    static int slopeOf (const json::Value& v) { return v.isString() ? std::atoi (v.str.c_str()) : (int) v.asNumber(); }

    /** Every note of the track, sorted (cf-music's playedNotes for a track that sounds: live
        gates a track's sources rather than dropping its notes). */
    static std::vector<Note> playedNotes (const TrackDef& t, const Project& p)
    {
        std::vector<Note> notes;
        for (auto& n : t.notes)
        {
            if (p.tailDb && n.start >= p.until) continue;
            notes.push_back (n);
        }
        std::stable_sort (notes.begin(), notes.end(), [] (const Note& a, const Note& b) { return a.start < b.start; });
        return notes;
    }

    /** A track whose notes are not all playable yet plays none of them until they are. */
    std::unique_ptr<cf::Synth> makeSynth (const Device& d, const json::Value& params, bool preset, uint32_t seed, int lat)
    {
        auto s = std::make_unique<cf::Synth>();
        s->seed = seed;
        auto num = [&] (const std::string& key) -> Param {
            if (! preset) return d.p (key);
            const json::Value* v = &params;
            size_t at = 0;
            while (at <= key.size())
            {
                const auto dot = key.find ('.', at);
                const auto part = key.substr (at, dot == std::string::npos ? std::string::npos : dot - at);
                const auto br = part.find ('[');
                if (br != std::string::npos)
                {
                    v = &(*v)[part.substr (0, br)];
                    v = &(*v)[(size_t) std::atoi (part.c_str() + br + 1)];
                }
                else v = &(*v)[part];
                if (dot == std::string::npos) break;
                at = dot + 1;
            }
            return { v->asNumber(), nullptr };
        };
        const auto& oscs = params["oscillators"];
        for (size_t i = 0; i < oscs.size(); ++i)
        {
            const auto w = oscs[i]["wave"].asString();
            cf::Oscillator o;
            o.wave = w == "saw" ? cf::Wave::saw : w == "square" ? cf::Wave::square : w == "triangle" ? cf::Wave::triangle : w == "noise" ? cf::Wave::noise : cf::Wave::sine;
            o.octave = (int) oscs[i]["octave"].asNumber();
            const auto k = "oscillators[" + std::to_string (i) + "].";
            o.detune = num (k + "detune_cents");
            o.level = num (k + "level");
            s->oscs.push_back (o);
        }
        const auto& filter = params["filter"];
        if (filter.isObject())
        {
            s->hasFilter = true;
            s->filterType = filterType (filter["type"].asString());
            s->filterSlope = filter.has ("slope_db_per_octave") ? slopeOf (filter["slope_db_per_octave"]) : 12;
            s->cutoff = num ("filter.cutoff_hz");
            s->resonance = num ("filter.resonance");
        }
        s->ampA = num ("amp_envelope.attack_ms");
        s->ampD = num ("amp_envelope.decay_ms");
        s->ampS = num ("amp_envelope.sustain");
        s->ampR = num ("amp_envelope.release_ms");
        if (params["filter_envelope"].isObject())
        {
            s->hasFilterEnv = true;
            s->fA = num ("filter_envelope.attack_ms");
            s->fD = num ("filter_envelope.decay_ms");
            s->fS = num ("filter_envelope.sustain");
            s->fR = num ("filter_envelope.release_ms");
            s->fAmount = num ("filter_envelope.amount_octaves");
        }
        s->glide = num ("glide_ms");
        if (preset)
        {
            s->ampA = d.p ("attack_ms");
            s->ampR = d.p ("release_ms");
            s->gain = d.p ("gain_db");
            reg ("device:" + d.id + ":attack_ms", &s->ampA, lat);
            reg ("device:" + d.id + ":release_ms", &s->ampR, lat);
            reg ("device:" + d.id + ":gain_db", &s->gain, lat);
        }
        else
        {
            s->gain = d.p ("gain_db");
            const std::string k = "device:" + d.id + ":";
            for (size_t i = 0; i < s->oscs.size(); ++i)
            {
                const auto o = "oscillators[" + std::to_string (i) + "].";
                reg (k + o + "detune_cents", &s->oscs[i].detune, lat);
                reg (k + o + "level", &s->oscs[i].level, lat);
            }
            if (s->hasFilter) { reg (k + "filter.cutoff_hz", &s->cutoff, lat); reg (k + "filter.resonance", &s->resonance, lat); }
            reg (k + "amp_envelope.attack_ms", &s->ampA, lat);
            reg (k + "amp_envelope.decay_ms", &s->ampD, lat);
            reg (k + "amp_envelope.sustain", &s->ampS, lat);
            reg (k + "amp_envelope.release_ms", &s->ampR, lat);
            if (s->hasFilterEnv)
            {
                reg (k + "filter_envelope.attack_ms", &s->fA, lat);
                reg (k + "filter_envelope.decay_ms", &s->fD, lat);
                reg (k + "filter_envelope.sustain", &s->fS, lat);
                reg (k + "filter_envelope.release_ms", &s->fR, lat);
                reg (k + "filter_envelope.amount_octaves", &s->fAmount, lat);
            }
            reg (k + "glide_ms", &s->glide, lat);
            reg (k + "gain_db", &s->gain, lat);
        }
        return s;
    }

    void checkRange (const Device& d, const Audio& a)
    {
        const double length = (double) a.frames() / a.rate;
        const double from = d.numbers.at ("source_in_seconds").value;
        if (from >= length) fail (d.path + ".params.source_in_seconds", fmt (from) + " s is past the end of the file (" + fmt (length) + " s)");
        if (d.numbers.count ("source_out_seconds"))
        {
            const double until = d.numbers.at ("source_out_seconds").value;
            if (until <= from) fail (d.path + ".params.source_out_seconds", "must be after source_in_seconds");
            if (until > length + 1.0 / a.rate) fail (d.path + ".params.source_out_seconds", fmt (until) + " s is past the end of the file (" + fmt (length) + " s)");
        }
        if (d.params["loop"].asBool() && d.params["one_shot"].asBool()) fail (d.path + ".params", "loop and one_shot cannot both be true");
        const auto& slices = d.params["slices"];
        if (slices.isArray())
        {
            std::set<double> notes;
            for (size_t i = 0; i < slices.size(); ++i)
            {
                const auto sp = d.path + ".params.slices[" + std::to_string (i) + "]";
                const double a0 = slices[i]["source_in_seconds"].asNumber(), b0 = slices[i]["source_out_seconds"].asNumber();
                if (b0 <= a0) fail (sp + ".source_out_seconds", "must be after source_in_seconds");
                if (b0 > length + 1.0 / a.rate) fail (sp + ".source_out_seconds", fmt (b0) + " s is past the end of the file (" + fmt (length) + " s)");
                if (! notes.insert (slices[i]["note"].asNumber()).second) fail (sp + ".note", "two slices on one note");
            }
        }
    }

    /** A convolution whose response has not arrived: passes its input at `dry` (the response
        silent) until it does. */
    std::unique_ptr<Processor> passThrough (cf::ConvolutionFx& x)
    {
        auto p = std::make_unique<cf::ConvolutionFx> (std::move (x));
        p->ir = { std::vector<float> (1, 0.0f), std::vector<float> (1, 0.0f) };
        return p;
    }

    /** One device's processor (nullptr: an instrument that cannot play yet), its params
        registered at the latency `lat` of the clock it reads. */
    std::unique_ptr<Processor> makeDevice (const Device& d, const TrackDef* track, uint32_t seed, int lat)
    {
        const auto notes = track != nullptr ? playedNotes (*track, project) : std::vector<Note> {};
        const std::string k = "device:" + d.id + ":";
        switch (d.def->kind)
        {
            case DeviceKind::synth:
            {
                const auto& names = manifest.presetNames;
                const bool preset = std::find (names.begin(), names.end(), d.name) != names.end();
                auto s = makeSynth (d, preset ? manifest.presets[d.name] : d.params, preset, seed, lat);
                s->notes = notes;
                return s;
            }
            case DeviceKind::sampler:
            {
                auto s = std::make_unique<cf::Sampler>();
                auto a = media (d.str ("file"));
                if (a == nullptr) return nullptr;
                checkRange (d, *a);
                s->oneShot = d.params["one_shot"].asBool();
                s->attack = d.p ("attack_ms");
                s->release = d.p ("release_ms");
                s->gain = d.p ("gain_db");
                reg (k + "attack_ms", &s->attack, lat);
                reg (k + "release_ms", &s->release, lat);
                reg (k + "gain_db", &s->gain, lat);
                const auto& slices = d.params["slices"];
                if (slices.isArray())
                {
                    for (size_t i = 0; i < slices.size(); ++i)
                    {
                        cf::Zone z;
                        z.audio = a;
                        z.exact = true;
                        z.root = slices[i]["note"].asNumber();
                        z.from = (int64_t) std::llround (slices[i]["source_in_seconds"].asNumber() * a->rate);
                        z.until = std::min (a->frames(), (int64_t) std::llround (slices[i]["source_out_seconds"].asNumber() * a->rate));
                        s->zones.push_back (z);
                    }
                }
                else
                {
                    cf::Zone z;
                    z.audio = a;
                    z.root = d.numbers.at ("root_note").value;
                    z.lo = -1e9; z.hi = 1e9;
                    z.from = (int64_t) std::llround (d.numbers.at ("source_in_seconds").value * a->rate);
                    z.until = d.numbers.count ("source_out_seconds") ? std::min (a->frames(), (int64_t) std::llround (d.numbers.at ("source_out_seconds").value * a->rate)) : a->frames();
                    if (d.params["loop"].asBool()) { z.loopFrom = z.from; z.loopUntil = z.until; }
                    s->zones.push_back (z);
                }
                s->notes = notes;
                s->plan();
                return s;
            }
            case DeviceKind::named:
            case DeviceKind::kit:
            {
                auto it = assets.instruments.find (d.name);
                if (it == assets.instruments.end()) { missingInstruments.insert (d.name); return nullptr; }
                const auto& doc = it->second.doc;
                auto s = std::make_unique<cf::Sampler>();
                s->layered = true;
                s->oneShot = d.def->kind == DeviceKind::kit;
                s->gain = d.p ("gain_db");
                reg (k + "gain_db", &s->gain, lat);
                if (s->oneShot) { s->attack = { 0, nullptr }; s->release = { 0, nullptr }; }
                else
                {
                    s->attack = d.p ("attack_ms");
                    s->release = d.p ("release_ms");
                    reg (k + "attack_ms", &s->attack, lat);
                    reg (k + "release_ms", &s->release, lat);
                }
                for (auto& g : doc["choke_groups"].arr)
                {
                    std::vector<int> group;
                    for (auto& p : g.arr) group.push_back ((int) p.asNumber());
                    s->chokeGroups.push_back (group);
                }
                for (auto& zv : doc["zones"].arr) s->zones.push_back (zoneOf (zv, s->oneShot));
                s->notes = notes;
                s->plan();
                // Only the zones these notes play (each note's take chosen as cf-music chooses it).
                bool ready = true;
                for (auto i : s->used())
                {
                    auto audio = i < it->second.audio.size() ? it->second.audio[i] : nullptr;
                    if (audio == nullptr) { missingZones[d.name].insert (i); ready = false; continue; }
                    s->zones[i].audio = audio;
                    s->zones[i].until = std::min (s->zones[i].until, audio->frames());
                }
                if (! ready) return nullptr;
                return s;
            }
            case DeviceKind::gain: { auto g = std::make_unique<cf::GainFx>(); g->gain = d.p ("gain_db"); reg (k + "gain_db", &g->gain, lat); return g; }
            case DeviceKind::filter:
            {
                auto f = std::make_unique<cf::FilterFx>();
                f->type = filterType (d.str ("type"));
                f->slope = slopeOf (d.params["slope_db_per_octave"]);
                f->cutoff = d.p ("cutoff_hz");
                f->resonance = d.p ("resonance");
                reg (k + "cutoff_hz", &f->cutoff, lat);
                reg (k + "resonance", &f->resonance, lat);
                return f;
            }
            case DeviceKind::eq:
            {
                auto e = std::make_unique<cf::EqFx>();
                const auto& bands = d.params["bands"];
                for (size_t i = 0; i < bands.size(); ++i)
                {
                    const auto t = bands[i]["type"].asString();
                    const auto b = "bands[" + std::to_string (i) + "].";
                    cf::EqBand band;
                    band.type = t == "low_shelf" ? cf::BandType::lowShelf : t == "high_shelf" ? cf::BandType::highShelf : t == "lowpass" ? cf::BandType::lowpass : t == "highpass" ? cf::BandType::highpass : cf::BandType::peak;
                    band.slope = slopeOf (bands[i]["slope_db_per_octave"]);
                    band.hz = d.p (b + "hz"); band.gain = d.p (b + "gain_db"); band.q = d.p (b + "q");
                    e->bands.push_back (band);
                }
                for (size_t i = 0; i < e->bands.size(); ++i)
                {
                    const auto b = k + "bands[" + std::to_string (i) + "].";
                    reg (b + "hz", &e->bands[i].hz, lat); reg (b + "gain_db", &e->bands[i].gain, lat); reg (b + "q", &e->bands[i].q, lat);
                }
                return e;
            }
            case DeviceKind::compressor:
            {
                auto c = std::make_unique<cf::CompressorFx>();
                c->threshold = d.p ("threshold_db"); c->ratio = d.p ("ratio"); c->attack = d.p ("attack_ms");
                c->release = d.p ("release_ms"); c->makeup = d.p ("makeup_db");
                c->knee = d.p ("knee_db"); c->mix = d.p ("mix"); c->rms = d.p ("rms_ms");
                c->useRms = d.str ("detector") == "rms";
                reg (k + "threshold_db", &c->threshold, lat); reg (k + "ratio", &c->ratio, lat); reg (k + "attack_ms", &c->attack, lat);
                reg (k + "release_ms", &c->release, lat); reg (k + "makeup_db", &c->makeup, lat);
                reg (k + "knee_db", &c->knee, lat); reg (k + "mix", &c->mix, lat); reg (k + "rms_ms", &c->rms, lat);
                if (d.numbers.count ("key_highpass_hz"))
                {
                    c->keyFilter = true;
                    c->keyHz = d.p ("key_highpass_hz");
                    reg (k + "key_highpass_hz", &c->keyHz, lat);
                }
                auto bus = keyBuses.find (d.id);
                if (bus != keyBuses.end()) c->key = bus->second;
                return c;
            }
            case DeviceKind::transient:
            {
                auto x = std::make_unique<cf::TransientFx>();
                x->attackAmount = d.p ("attack"); x->sustainAmount = d.p ("sustain");
                reg (k + "attack", &x->attackAmount, lat); reg (k + "sustain", &x->sustainAmount, lat);
                return x;
            }
            case DeviceKind::width:
            {
                auto x = std::make_unique<cf::WidthFx>();
                x->width = d.p ("width");
                reg (k + "width", &x->width, lat);
                if (d.numbers.count ("mono_below_hz"))
                {
                    x->lowMono = true;
                    x->monoHz = d.p ("mono_below_hz");
                    reg (k + "mono_below_hz", &x->monoHz, lat);
                }
                return x;
            }
            case DeviceKind::convolution:
            {
                auto x = std::make_unique<cf::ConvolutionFx>();
                x->wet = d.p ("wet"); x->dry = d.p ("dry");
                x->predelayMs = d.numbers.at ("predelay_ms").value;
                reg (k + "wet", &x->wet, lat); reg (k + "dry", &x->dry, lat);
                // The response is content the host supplies as instrument ir_<name>, one zone.
                const auto name = "ir_" + d.str ("ir");
                auto it = assets.instruments.find (name);
                if (it == assets.instruments.end()) { missingInstruments.insert (name); return passThrough (*x); }
                auto audio = it->second.audio.empty() ? nullptr : it->second.audio[0];
                if (audio == nullptr) { missingZones[name].insert (0); return passThrough (*x); }
                const auto& g = it->second.doc["gain_db"];
                x->ir = cf::impulseAt (*audio, sr, g.isNumber() ? g.asNumber() : 0.0);
                return x;
            }
            case DeviceKind::limiter:
            {
                auto l = std::make_unique<LiveLimiter> (sr);
                l->ceiling = d.p ("ceiling_dbtp"); l->release = d.p ("release_ms");
                const int own = l->latency();
                reg (k + "ceiling_dbtp", &l->ceiling, lat + own); reg (k + "release_ms", &l->release, lat + own);
                return l;
            }
            case DeviceKind::reverb:
            {
                auto r = std::make_unique<cf::ReverbFx>();
                r->size = d.p ("size"); r->decay = d.p ("decay_seconds"); r->damping = d.p ("damping"); r->wet = d.p ("wet"); r->dry = d.p ("dry");
                reg (k + "size", &r->size, lat); reg (k + "decay_seconds", &r->decay, lat); reg (k + "damping", &r->damping, lat);
                reg (k + "wet", &r->wet, lat); reg (k + "dry", &r->dry, lat);
                return r;
            }
            case DeviceKind::delay:
            {
                auto x = std::make_unique<cf::DelayFx>();
                x->time = d.p ("time_ms"); x->feedback = d.p ("feedback"); x->wet = d.p ("wet");
                reg (k + "time_ms", &x->time, lat); reg (k + "feedback", &x->feedback, lat); reg (k + "wet", &x->wet, lat);
                return x;
            }
            case DeviceKind::chorus:
            {
                auto x = std::make_unique<cf::ChorusFx>();
                x->rate = d.p ("rate_hz"); x->depth = d.p ("depth"); x->wet = d.p ("wet");
                reg (k + "rate_hz", &x->rate, lat); reg (k + "depth", &x->depth, lat); reg (k + "wet", &x->wet, lat);
                return x;
            }
            case DeviceKind::saturation:
            {
                auto x = std::make_unique<cf::SaturationFx>();
                x->drive = d.p ("drive_db"); x->wet = d.p ("wet");
                const int own = x->latency();
                reg (k + "drive_db", &x->drive, lat + own); reg (k + "wet", &x->wet, lat + own);
                return x;
            }
        }
        fail (d.path, "device " + d.name + " cannot be built", "engine_error");
    }

    /** A clip's audio at the output rate: cut to its source range, stretched with pitch kept,
        resampled with the Hermite reader (main.cpp's clipAudio). */
    std::shared_ptr<Audio> clipAudio (const ClipDef& c, const Audio& src)
    {
        const double length = (double) src.frames() / src.rate;
        if (c.from >= length) fail (c.path + ".from", fmt (c.from) + " s is past the end of the file (" + fmt (length) + " s)");
        if (c.until && *c.until > length + 1.0 / src.rate) fail (c.path + ".until", fmt (*c.until) + " s is past the end of the file (" + fmt (length) + " s)");
        const auto a = (int64_t) std::llround (c.from * src.rate);
        const auto b = c.until ? std::min (src.frames(), (int64_t) std::llround (*c.until * src.rate)) : src.frames();
        const int channels = src.right.empty() ? 1 : 2;
        std::vector<std::vector<float>> cut ((size_t) channels);
        for (int ch = 0; ch < channels; ++ch)
            cut[(size_t) ch].assign (src.channel (ch) + a, src.channel (ch) + b);
        const double rate = src.rate;
        if (c.stretch_to)
        {
#ifdef CF_LIVE_STRETCH
            const auto outFrames = (int) std::llround (*c.stretch_to * src.rate);
            signalsmith::stretch::SignalsmithStretch<float> stretch (0L);
            stretch.presetDefault (channels, (float) src.rate);
            std::vector<std::vector<float>> out ((size_t) channels, std::vector<float> ((size_t) outFrames));
            std::vector<float*> in ((size_t) channels), outp ((size_t) channels);
            for (int ch = 0; ch < channels; ++ch) { in[(size_t) ch] = cut[(size_t) ch].data(); outp[(size_t) ch] = out[(size_t) ch].data(); }
            if (! stretch.exact (in.data(), (int) (b - a), outp.data(), outFrames))
                fail (c.path + ".stretch_to", "the source range is too short to stretch (" + fmt ((double) (b - a) / src.rate) + " s)");
            cut = std::move (out);
#else
            fail (c.path + ".stretch_to", "this build of cf-live cannot stretch clips", "engine_error");
#endif
        }
        auto result = std::make_shared<Audio>();
        result->rate = sr;
        auto toRate = [&] (const std::vector<float>& x) {
            if (rate == sr) return x;
            const auto n = (int64_t) std::llround ((double) x.size() * sr / rate);
            std::vector<float> y ((size_t) n);
            for (int64_t i = 0; i < n; ++i) y[(size_t) i] = (float) cf::hermite (x.data(), (int64_t) x.size(), (double) i * rate / sr);
            return y;
        };
        result->left = toRate (cut[0]);
        if (channels > 1) result->right = toRate (cut[1]);
        return result;
    }

    void build()
    {
        graph.sr = sr;
        const auto& P = project;
        const size_t nt = P.tracks.size();
        graph.tracks.resize (nt);
        std::map<std::string, int> index;
        for (size_t i = 0; i < nt; ++i) index[P.tracks[i].id] = (int) i;

        // Sends, in track order.
        struct SendRef { int from; const Send* send; };
        std::vector<SendRef> sendRefs;
        for (size_t i = 0; i < nt; ++i)
            for (auto& s : P.tracks[i].sends) sendRefs.push_back ({ (int) i, &s });
        graph.sends.resize (sendRefs.size());

        // The track a send feeds: its `to`, or for a key send the compressor's track ("" on the master).
        auto target = [] (const Send& s) -> const std::string& { return s.keyDevice.empty() ? s.to : s.keyTrack; };
        for (auto& r : sendRefs)
            if (! r.send->keyDevice.empty() && ! keyBuses.count (r.send->keyDevice))
                keyBuses[r.send->keyDevice] = std::make_shared<cf::KeyBus>();

        // Processing order: every track after the tracks that output or send to it.
        std::vector<int> state (nt, 0);
        std::function<void (int)> visit = [&] (int i) {
            if (state[(size_t) i]) return;
            state[(size_t) i] = 1;
            for (size_t k = 0; k < nt; ++k)
            {
                bool feeds = P.tracks[k].output == P.tracks[(size_t) i].id;
                for (auto& s : P.tracks[k].sends) feeds = feeds || target (s) == P.tracks[(size_t) i].id;
                if (feeds) visit ((int) k);
            }
            graph.order.push_back (i);
        };
        for (size_t i = 0; i < nt; ++i) visit ((int) i);

        // Whether Tracktion makes a node for each track: a sound source, an input track or a
        // return. Inputs first, so a group knows its inputs' latencies.
        // Seeds run over the enabled devices in track order, then the master's, as cf-music's.
        uint32_t seed = 1;
        std::vector<uint32_t> seeds;
        for (auto& t : P.tracks) for (auto& d : t.devices) if (d.enabled) seeds.push_back (seed++);
        std::vector<uint32_t> masterSeeds;
        for (auto& d : P.master) if (d.enabled) masterSeeds.push_back (seed++);

        size_t seedAt = 0;
        std::vector<size_t> firstSeed (nt);
        for (size_t i = 0; i < nt; ++i)
        {
            firstSeed[i] = seedAt;
            for (auto& d : P.tracks[i].devices) if (d.enabled) ++seedAt;
        }

        for (int ti : graph.order)
        {
            const auto& def = P.tracks[(size_t) ti];
            auto& t = graph.tracks[(size_t) ti];
            t.id = def.id;
            t.output = def.output == "master" ? -1 : index[def.output];
            t.l.assign (blockSize, 0.0f); t.r.assign (blockSize, 0.0f);
            t.sl.assign (blockSize, 0.0f); t.sr.assign (blockSize, 0.0f);

            // The input: the tracks whose output is this one (each already built).
            int inLat = 0;
            bool anyInput = false;
            for (size_t k = 0; k < nt; ++k)
                if (P.tracks[k].output == def.id)
                {
                    anyInput = true;
                    if (graph.tracks[k].exists) inLat = std::max (inLat, graph.tracks[k].outLat);
                }
            for (size_t k = 0; k < nt; ++k)
                if (P.tracks[k].output == def.id && graph.tracks[k].exists)
                {
                    Graph::Input in;
                    in.from = (int) k;
                    in.delay.setup (inLat - graph.tracks[k].outLat);
                    t.inputs.push_back (std::move (in));
                }
            // The return: this track's input and every send to it, to the latest of them.
            std::vector<size_t> incoming;
            for (size_t s = 0; s < sendRefs.size(); ++s)
                if (target (*sendRefs[s].send) == def.id && graph.tracks[(size_t) sendRefs[s].from].exists) incoming.push_back (s);
            bool receives = false;
            for (auto& sr2 : sendRefs) receives = receives || target (*sr2.send) == def.id;
            t.hasReturn = receives;
            int lat = inLat;
            if (t.hasReturn)
            {
                int retLat = inLat;
                for (auto s : incoming) retLat = std::max (retLat, graph.sends[s].lat);
                t.returnDelay.setup (retLat - inLat);
                for (auto s : incoming)
                {
                    Graph::Input in;
                    in.from = (int) s;
                    in.delay.setup (retLat - graph.sends[s].lat);
                    t.returns.push_back (std::move (in));
                }
                lat = retLat;
            }
            t.srcLat = lat;

            // Sources: clips, then instruments (each plays every note).
            bool generates = false;
            if (! def.clips.empty())
            {
                auto clips = std::make_unique<ClipPlayer>();
                bool ready = true;
                for (auto& c : def.clips)
                {
                    auto src = media (c.file);
                    if (src == nullptr) { ready = false; continue; }
                    cf::Clip clip;
                    clip.audio = clipAudio (c, *src);
                    clip.at = (int64_t) std::llround (c.at * sr);
                    clip.gain = cf::dbToGain (c.gain_db);
                    if (P.tailDb) clip.stop = (int64_t) std::llround (P.until * sr);
                    clips->clips.push_back (clip);
                }
                std::stable_sort (clips->clips.begin(), clips->clips.end(), [] (const cf::Clip& a, const cf::Clip& b) { return a.at < b.at; });
                if (! ready) graph.incomplete = true;
                else
                {
                    t.sources.push_back (clips.get());
                    graph.players.push_back (std::move (clips));
                }
                generates = true;
            }
            size_t si = firstSeed[(size_t) ti];
            for (auto& d : def.devices)
            {
                if (! d.enabled) continue;
                const uint32_t s = seeds[si++];
                if (! d.def->instrument())
                {
                    auto p = makeDevice (d, &def, s, lat + 0);
                    p->prepare (sr);
                    // An effect's params read the clock at its own output latency.
                    const int own = p->latency();
                    lat += own;
                    if (own > 0)
                        for (auto& [key, refs] : graph.params)
                            if (key.rfind ("device:" + d.id + ":", 0) == 0)
                                for (auto& r : refs) r.lat = lat;
                    t.chain.push_back ({ Graph::Stage::effect, p.get(), lat, -1 });
                    graph.owned.push_back (std::move (p));
                    continue;
                }
                generates = true;
                auto p = makeDevice (d, &def, s, lat);
                if (p == nullptr) { graph.incomplete = true; continue; }
                p->prepare (sr);
                if (auto* syn = dynamic_cast<cf::Synth*> (p.get()))
                    graph.players.push_back (std::make_unique<InstrumentPlayer<cf::Synth>> (syn));
                else
                    graph.players.push_back (std::make_unique<InstrumentPlayer<cf::Sampler>> (static_cast<cf::Sampler*> (p.get())));
                t.sources.push_back (graph.players.back().get());
                graph.owned.push_back (std::move (p));
            }
            t.gate = { def.sounds ? 1.0 : 0.0, nullptr };
            reg ("gate:" + def.id, &t.gate, t.srcLat);
            t.exists = generates || anyInput || t.hasReturn;

            // Sends and the fader.
            auto fader = std::make_unique<cf::FaderFx>();
            fader->gain = def.gain;
            fader->pan = def.panParam;
            fader->prepare (sr);
            auto addSends = [&] (bool before) {
                for (size_t s = 0; s < sendRefs.size(); ++s)
                {
                    if (sendRefs[s].from != ti || sendRefs[s].send->before_gain != before) continue;
                    const auto& send = *sendRefs[s].send;
                    if (! send.keyDevice.empty())
                    {
                        // The key tap (main.cpp's KeyTapFx), then a silent send to the
                        // compressor's track: the order and alignment cf-music's aux send gives.
                        auto key = std::make_unique<cf::KeyTapFx>();
                        key->level = send.level;
                        key->bus = keyBuses.at (send.keyDevice);
                        key->prepare (sr);
                        reg ("send:" + send.id, &key->level, lat);
                        t.chain.push_back ({ Graph::Stage::effect, key.get(), lat, -1 });
                        graph.owned.push_back (std::move (key));
                        if (send.keyTrack.empty()) continue;
                        auto& silent = graph.sends[s];
                        silent.level = { -100.0, nullptr };
                        silent.lat = lat;
                        silent.gain = -1;
                        silent.l.assign (blockSize, 0.0f); silent.r.assign (blockSize, 0.0f);
                        t.chain.push_back ({ Graph::Stage::sendTap, nullptr, lat, (int) s });
                        continue;
                    }
                    auto& tap = graph.sends[s];
                    tap.level = sendRefs[s].send->level;
                    tap.lat = lat;
                    tap.gain = -1;
                    tap.l.assign (blockSize, 0.0f); tap.r.assign (blockSize, 0.0f);
                    reg ("send:" + sendRefs[s].send->id, &tap.level, lat);
                    t.chain.push_back ({ Graph::Stage::sendTap, nullptr, lat, (int) s });
                }
            };
            addSends (true);
            t.chain.push_back ({ Graph::Stage::effect, fader.get(), lat, -1 });
            graph.owned.push_back (std::move (fader));
            auto* faderProc = static_cast<cf::FaderFx*> (graph.owned.back().get());
            reg ("track:" + def.id + ":gain_db", &faderProc->gain, lat);
            reg ("track:" + def.id + ":pan", &faderProc->pan, lat);
            addSends (false);
            t.outLat = lat;
            if (! t.exists)
                for (size_t s = 0; s < sendRefs.size(); ++s)
                    if (sendRefs[s].from == ti) graph.sends[s].lat = 0;
        }

        // The master: the top-level tracks, aligned, then the master devices.
        int mLat = 0;
        for (size_t i = 0; i < nt; ++i)
            if (graph.tracks[i].output < 0 && graph.tracks[i].exists) mLat = std::max (mLat, graph.tracks[i].outLat);
        for (size_t i = 0; i < nt; ++i)
            if (graph.tracks[i].output < 0 && graph.tracks[i].exists)
            {
                Graph::Input in;
                in.from = (int) i;
                in.delay.setup (mLat - graph.tracks[i].outLat);
                graph.masterInputs.push_back (std::move (in));
            }
        size_t ms = 0;
        for (auto& d : P.master)
        {
            if (! d.enabled) continue;
            auto p = makeDevice (d, nullptr, masterSeeds[ms++], mLat);
            p->prepare (sr);
            const int own = p->latency();
            mLat += own;
            if (own > 0)
                for (auto& [key, refs] : graph.params)
                    if (key.rfind ("device:" + d.id + ":", 0) == 0)
                        for (auto& r : refs) r.lat = mLat;
            graph.masterChain.push_back ({ Graph::Stage::effect, p.get(), mLat, -1 });
            graph.owned.push_back (std::move (p));
        }
        graph.ml.assign (blockSize, 0.0f);
        graph.mr.assign (blockSize, 0.0f);
        graph.latency = mLat;
        // The master volume plugin at 0 dB, centre, linear pan law.
        graph.masterGain = volumeFaderPositionToGain (decibelsToVolumeFaderPosition (0.0f));
        if (! missingInstruments.empty() || ! missingZones.empty() || ! missingMedia.empty()) graph.incomplete = true;
    }
};
}
