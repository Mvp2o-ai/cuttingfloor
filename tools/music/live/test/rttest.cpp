// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// Real-time safety: fails (exit 1) if cf_live_render allocates or frees memory. Global
// operator new and delete are replaced here and trapped while render runs, through loop wraps,
// a values-only change (ramps), two structural swaps at bar lines (old graphs draining and
// retired), a stop with a fade and a restart. With --content <dir>, kits and named instruments
// play too.
//
//   cf-live-rttest [--content <dir>]
#include "../include/cf_live.h"

#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <new>
#include <string>
#include <vector>
#include <fstream>
#include <sstream>

static std::atomic<bool> trap { false };
static std::atomic<long> trapped { 0 };

static void* take (size_t n)
{
    if (trap.load (std::memory_order_relaxed)) { trapped.fetch_add (1); std::fputs ("cf-live-rttest: render allocated\n", stderr); std::abort(); }
    if (void* p = std::malloc (n ? n : 1)) return p;
    throw std::bad_alloc();
}
static void give (void* p) noexcept
{
    if (p != nullptr && trap.load (std::memory_order_relaxed)) { std::fputs ("cf-live-rttest: render freed\n", stderr); std::abort(); }
    std::free (p);
}
void* operator new (size_t n) { return take (n); }
void* operator new[] (size_t n) { return take (n); }
void* operator new (size_t n, const std::nothrow_t&) noexcept { try { return take (n); } catch (...) { return nullptr; } }
void* operator new[] (size_t n, const std::nothrow_t&) noexcept { try { return take (n); } catch (...) { return nullptr; } }
void* operator new (size_t n, std::align_val_t a) { if (trap) take (n); void* p = std::aligned_alloc ((size_t) a, ((n + (size_t) a - 1) / (size_t) a) * (size_t) a); if (! p) throw std::bad_alloc(); return p; }
void operator delete (void* p) noexcept { give (p); }
void operator delete[] (void* p) noexcept { give (p); }
void operator delete (void* p, size_t) noexcept { give (p); }
void operator delete[] (void* p, size_t) noexcept { give (p); }
void operator delete (void* p, std::align_val_t) noexcept { give (p); }
void operator delete (void* p, size_t, std::align_val_t) noexcept { give (p); }

static std::string feed (int revision, double padGain, bool extraNotes, bool kits)
{
    std::ostringstream s;
    s.precision (17);
    s << R"({"version":1,"revision":)" << revision << R"(,"loop":{"from_seconds":0,"until_seconds":2},"bars":[0,0.5,1,1.5],"project":{"sample_rate":48000,"until":2,"tracks":[)";
    s << R"({"id":"pad","gain_db":)" << padGain << R"(,"pan":-0.3,"output":"master","devices":[{"id":"syn","name":"synth","params":{"oscillators":[{"wave":"saw","octave":0,"detune_cents":5,"level":0.5},{"wave":"noise","octave":0,"detune_cents":0,"level":0.05}],"filter":{"type":"lowpass","cutoff_hz":1200,"resonance":0.9,"slope_db_per_octave":"24"},"amp_envelope":{"attack_ms":20,"decay_ms":200,"sustain":0.7,"release_ms":400},"filter_envelope":{"attack_ms":5,"decay_ms":300,"sustain":0.2,"release_ms":300,"amount_octaves":2},"glide_ms":30,"gain_db":-12}},)";
    s << R"({"id":"ch","name":"chorus","params":{"rate_hz":0.8,"depth":0.5,"wet":0.4}},{"id":"sat","name":"saturation","params":{"drive_db":6,"wet":0.5}},{"id":"cmp","name":"compressor","params":{"threshold_db":-20,"ratio":3,"attack_ms":5,"release_ms":80,"makeup_db":2,"knee_db":6,"mix":0.7,"detector":"rms","rms_ms":10,"key_highpass_hz":80}},{"id":"tr","name":"transient","params":{"attack":0.5,"sustain":-0.2}},{"id":"wd","name":"width","params":{"width":1.4,"mono_below_hz":150}},{"id":"eq1","name":"eq","params":{"bands":[{"type":"low_shelf","hz":120,"gain_db":-3,"q":0.7,"slope_db_per_octave":"12"},{"type":"highpass","hz":60,"gain_db":0,"q":0.7,"slope_db_per_octave":"24"}]}}],)";
    s << R"("sends":[{"id":"s1","to":"verb","level_db":-6,"before_gain":false},{"id":"k1","to":"vcmp","level_db":0,"before_gain":true},{"id":"k2","to":"mcmp","level_db":-3,"before_gain":false}],"notes":[)";
    s << R"({"start":0,"length":1.8,"pitch":60,"velocity":100},{"start":0,"length":1.8,"pitch":64,"velocity":90},{"start":1.9,"length":0.5,"pitch":67,"velocity":90})";
    if (extraNotes) s << R"(,{"start":1.0,"length":0.4,"pitch":72,"velocity":100})";
    s << R"(],"clips":[{"file":"m_tone","at":0.25,"from":0,"gain_db":-12}]},)";
    s << R"({"id":"verb","gain_db":0,"pan":0,"output":"master","devices":[{"id":"rv","name":"reverb","params":{"size":0.7,"decay_seconds":2.5,"damping":0.4,"wet":1,"dry":0}},{"id":"dl","name":"delay","params":{"time_ms":250,"feedback":0.4,"wet":0.3}},{"id":"vcmp","name":"compressor","params":{"threshold_db":-30,"ratio":4,"attack_ms":1,"release_ms":100,"makeup_db":0,"knee_db":0,"mix":1,"detector":"peak","rms_ms":10}}],"sends":[],"notes":[],"clips":[]})";
    if (kits)
        s << R"(,{"id":"drums","gain_db":-3,"pan":0,"output":"master","devices":[{"id":"k8","name":"kit_808","params":{"gain_db":0}}],"sends":[],"notes":[{"start":0,"length":0.1,"pitch":36,"velocity":110},{"start":0.5,"length":0.1,"pitch":38,"velocity":100},{"start":1,"length":0.1,"pitch":42,"velocity":90},{"start":1.25,"length":0.1,"pitch":46,"velocity":90},{"start":1.5,"length":0.1,"pitch":42,"velocity":90}],"clips":[]},)"
          R"({"id":"keys","gain_db":-6,"pan":0.2,"output":"master","devices":[{"id":"gp","name":"grand_piano","params":{"gain_db":0,"attack_ms":0,"release_ms":250}}],"sends":[],"notes":[{"start":0,"length":1.9,"pitch":60,"velocity":80},{"start":0,"length":1.9,"pitch":67,"velocity":80}],"clips":[]})";
    s << R"(],"master":{"devices":[{"id":"mcmp","name":"compressor","params":{"threshold_db":-18,"ratio":2,"attack_ms":10,"release_ms":150,"makeup_db":0,"knee_db":4,"mix":1,"detector":"peak","rms_ms":10}},{"id":"cv","name":"convolution","params":{"ir":"test","predelay_ms":10,"wet":0.2,"dry":1}},{"id":"lim","name":"limiter","params":{"ceiling_dbtp":-1,"release_ms":50}}]},)";
    s << R"("automation":[{"target":{"device":"syn","param":"filter.cutoff_hz"},"points":[{"time":0,"value":400,"curve":"smooth"},{"time":1.5,"value":3000,"curve":"linear"}]},{"target":{"track":"verb","param":"gain_db"},"points":[{"time":0,"value":-3,"curve":"linear"},{"time":2,"value":0,"curve":"hold"}]}]}})";
    return s.str();
}

static std::string readFile (const std::string& p) { std::ifstream f (p, std::ios::binary); std::ostringstream s; s << f.rdbuf(); return s.str(); }

int main (int argc, char** argv)
{
    std::string content;
    for (int i = 1; i + 1 < argc; ++i) if (std::string (argv[i]) == "--content") content = argv[i + 1];
    const bool kits = ! content.empty();
    char err[4096];
    cf_live* live = cf_live_create (48000, 128);
    auto must = [&] (int r, const char* what) { if (r < 0) { std::fprintf (stderr, "%s: %s\n", what, err); std::exit (1); } };
    std::vector<float> tone (24000), L (1024), R (1024);
    for (size_t i = 0; i < tone.size(); ++i) tone[i] = (float) (0.3 * std::sin (2 * M_PI * 330 * (double) i / 48000));
    cf_live_add_media (live, "m_tone", tone.data(), nullptr, (int) tone.size(), 48000);
    // A 3 s impulse response (decaying noise, stereo) for the convolution: both of its stages run.
    {
        const std::string doc = R"({"gain_db":-20,"zones":[{"file":"ir.flac"}]})";
        must (cf_live_add_instrument (live, "ir_test", doc.data(), doc.size(), err, sizeof (err)), "impulse");
        std::vector<float> l (144000), r (144000);
        uint32_t x = 1;
        for (size_t i = 0; i < l.size(); ++i)
        {
            x ^= x << 13; x ^= x >> 17; x ^= x << 5;
            const double env = std::exp (-(double) i / 20000);
            l[i] = (float) (((double) x / 4294967296.0 - 0.5) * env);
            r[i] = (float) (((double) (x * 2654435761u) / 4294967296.0 - 0.5) * env);
        }
        cf_live_add_zone (live, "ir_test", 0, l.data(), r.data(), (int) l.size(), 48000);
    }
    if (kits)
    {
        // A sine per zone stands in for the FLAC: the test is of the player, not the content.
        for (const char* name : { "kit_808", "grand_piano" })
        {
            const auto doc = readFile (content + "/" + name + "/zones.json");
            must (cf_live_add_instrument (live, name, doc.data(), doc.size(), err, sizeof (err)), "instrument");
            std::vector<float> z (48000);
            for (size_t i = 0; i < z.size(); ++i) z[i] = (float) (0.2 * std::sin (2 * M_PI * 220 * (double) i / 48000) * std::exp (-(double) i / 12000));
            // Every zone (each has a "file"), or the version waits for the rest of its audio.
            int zones = 0;
            for (size_t at = doc.find ("\"file\""); at != std::string::npos; at = doc.find ("\"file\"", at + 1)) ++zones;
            for (int k = 0; k < zones; ++k) cf_live_add_zone (live, name, k, z.data(), nullptr, (int) z.size(), 48000);
        }
    }
    long blocks = 0;
    auto run = [&] (double seconds) {
        const auto total = (long) (seconds * 48000);
        long done = 0;
        int k = 0;
        while (done < total)
        {
            const int sizes[] = { 128, 77, 128, 256, 1, 128, 333 };
            const int n = (int) std::min<long> (sizes[k++ % 7], total - done);
            trap = true;
            cf_live_render (live, L.data(), R.data(), n);
            trap = false;
            cf_live_collect (live);
            done += n;
            ++blocks;
        }
    };
    auto commit = [&] (const std::string& f) {
        must (cf_live_prepare (live, f.data(), f.size(), err, sizeof (err)), "prepare");
        return cf_live_commit (live, err, sizeof (err));
    };
    must (commit (feed (1, -3, false, kits)), "commit");
    must (cf_live_start (live, err, sizeof (err)), "start");
    run (2.7);                                       // a wrap
    const int params = commit (feed (2, -9, false, kits));   // values only: ramps
    run (1.0);
    const int structural = commit (feed (3, -9, true, kits)); // new notes: a swap at a bar line
    run (3.0);
    commit (feed (4, -9, false, kits));
    run (1.2);
    commit (feed (5, -6, true, kits));                       // arrives while 4 is still scheduled
    run (12.0);                                      // drains end, graphs retire
    cf_live_stop (live, 0.05);
    run (0.5);
    must (cf_live_start (live, err, sizeof (err)), "restart");
    run (2.5);
    int64_t playing, pending; double pos; int lat, on;
    cf_live_status (live, &playing, &pending, &pos, &lat, &on);
    cf_live_destroy (live);
    std::printf ("{\"ok\":true,\"render_calls\":%ld,\"allocations_in_render\":%ld,\"params_commit\":%d,\"structural_commit\":%d,\"playing\":%lld,\"latency\":%d,\"kits\":%s}\n",
                 blocks, trapped.load(), params, structural, (long long) playing, lat, kits ? "true" : "false");
    return params == 1 && structural == 0 && playing == 5 ? 0 : 1;
}
