// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// cf-live: renders a score offline through the live player's real-time path (cf_live_render in
// blocks), for tests against cf-music and for timing.
//
//   cf-live render <project-or-feed.json> <out.wav> [--content <dir>] [--loops N] [--block N]
//                  [--rate R] [--no-trim | --exact-trim] [--apply <feed.json>@<seconds>]...
//                  [--stop-at <seconds>]
//   cf-live version
//
// A project (cf-music's render project) loops [0, until); a feed carries its loop and bar lines.
// Clip and sampler "file"s are paths here (WAV or FLAC); named instruments and kits come from
// the content folder (manifest.json, <name>/zones.json and its FLAC files), as cf-music reads them.
// The output starts at the loop's start: the graph's latency is dropped from the front, as
// Tracktion's renderer drops it, its first-block offset included (--exact-trim drops it
// cleanly; --no-trim keeps it: what the live player itself outputs). --apply prepares and commits another
// version when the output reaches <seconds>. Prints one JSON line of facts, content among them:
// the zones the player asked for and the bytes of their FLAC files and zones.json (what a page
// playing the same feed downloads).
#include "../include/cf_live.h"

#define DR_FLAC_IMPLEMENTATION
#include "../third_party/dr_flac.h"
#define DR_WAV_IMPLEMENTATION
#include "../third_party/dr_wav.h"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#include "json.h"

namespace
{
struct Pcm
{
    std::vector<float> left, right;
    double rate = 0;
};

std::string readFile (const std::string& path)
{
    std::ifstream f (path, std::ios::binary);
    if (! f) throw std::runtime_error ("cannot read " + path);
    std::ostringstream s;
    s << f.rdbuf();
    return s.str();
}

Pcm decode (const std::string& path)
{
    unsigned int channels = 0, rate = 0;
    drwav_uint64 frames = 0;
    float* data = nullptr;
    const auto dot = path.find_last_of ('.');
    const auto ext = dot == std::string::npos ? std::string() : path.substr (dot + 1);
    if (ext == "flac" || ext == "FLAC")
        data = drflac_open_file_and_read_pcm_frames_f32 (path.c_str(), &channels, &rate, (drflac_uint64*) &frames, nullptr);
    else
        data = drwav_open_file_and_read_pcm_frames_f32 (path.c_str(), &channels, &rate, &frames, nullptr);
    if (data == nullptr || frames == 0 || channels == 0) throw std::runtime_error ("not audio cf-live reads (WAV, FLAC): " + path);
    Pcm p;
    p.rate = rate;
    p.left.resize ((size_t) frames);
    if (channels > 1) p.right.resize ((size_t) frames);
    for (size_t i = 0; i < (size_t) frames; ++i)
    {
        p.left[i] = data[i * channels];
        if (channels > 1) p.right[i] = data[i * channels + 1];
    }
    if (ext == "flac" || ext == "FLAC") drflac_free (data, nullptr); else drwav_free (data, nullptr);
    return p;
}

/** 24-bit PCM WAV, as cf-music writes it (main.cpp's WavWriter). */
int64_t writeWav (const std::string& path, const std::vector<float>& L, const std::vector<float>& R, int rate)
{
    std::ofstream out (path, std::ios::binary);
    if (! out) throw std::runtime_error ("cannot write " + path);
    auto u32 = [] (char* p, uint32_t v) { for (int i = 0; i < 4; ++i) p[i] = (char) ((v >> (8 * i)) & 0xff); };
    auto u16 = [] (char* p, uint16_t v) { p[0] = (char) (v & 0xff); p[1] = (char) (v >> 8); };
    const auto frames = (int64_t) L.size();
    const auto data = (uint32_t) (frames * 6);
    char h[44];
    std::memcpy (h, "RIFF", 4); u32 (h + 4, 36 + data); std::memcpy (h + 8, "WAVEfmt ", 8);
    u32 (h + 16, 16); u16 (h + 20, 1); u16 (h + 22, 2); u32 (h + 24, (uint32_t) rate);
    u32 (h + 28, (uint32_t) rate * 6); u16 (h + 32, 6); u16 (h + 34, 24);
    std::memcpy (h + 36, "data", 4); u32 (h + 40, data);
    out.write (h, 44);
    int64_t clipped = 0;
    std::vector<char> buf ((size_t) frames * 6);
    for (int64_t i = 0; i < frames; ++i)
        for (int c = 0; c < 2; ++c)
        {
            const double x = (c == 0 ? L : R)[(size_t) i];
            auto q = (int64_t) std::llround (x * 8388608.0);
            if (q > 8388607 || q < -8388608) { ++clipped; q = std::clamp<int64_t> (q, -8388608, 8388607); }
            const auto v = (uint32_t) q;
            char* p = buf.data() + (size_t) (i * 6 + c * 3);
            p[0] = (char) (v & 0xff); p[1] = (char) ((v >> 8) & 0xff); p[2] = (char) ((v >> 16) & 0xff);
        }
    out.write (buf.data(), (std::streamsize) buf.size());
    return clipped;
}

std::string jsonString (const std::string& s)
{
    cflive::json::Value v;
    v.type = cflive::json::Value::Type::string;
    v.str = s;
    return cflive::json::dump (v);
}

[[noreturn]] void die (const std::string& errorJson)
{
    const auto line = "{\"error\":" + errorJson + "}";
    std::cout << line << std::endl;
    std::cerr << line << std::endl;
    std::exit (2);
}

struct Loaded
{
    std::map<std::string, bool> instruments;
};

/** What supply read from the content folder: zones, and bytes of their files and zones.json. */
static size_t contentZones = 0;
static uintmax_t contentBytes = 0;

/** Gives the engine everything its prepared version is missing, from the content folder and
    the file system. */
void supply (cf_live* live, const std::string& contentDir, std::map<std::string, bool>& docs)
{
    char err[4096];
    for (int round = 0; round < 2; ++round)
    {
        std::string missing (cf_live_missing (live, nullptr, 0), '\0');
        missing.resize (cf_live_missing (live, missing.data(), missing.size()));
        const auto m = cflive::json::parse (missing);
        for (auto& [name, zones] : m["instruments"].obj)
        {
            const auto folder = contentDir + "/" + name;
            const auto doc = readFile (folder + "/zones.json");
            if (zones.isNull())
            {
                if (cf_live_add_instrument (live, name.c_str(), doc.data(), doc.size(), err, sizeof (err)) != 0) die (err);
                docs[name] = true;
                contentBytes += doc.size();
                continue;
            }
            const auto parsed = cflive::json::parse (doc);
            for (auto& z : zones.arr)
            {
                const auto i = (size_t) z.num;
                const auto file = folder + "/" + parsed["zones"][i]["file"].asString();
                const auto pcm = decode (file);
                ++contentZones;
                contentBytes += std::filesystem::file_size (file);
                cf_live_add_zone (live, name.c_str(), (int) i, pcm.left.data(), pcm.right.empty() ? nullptr : pcm.right.data(), (int) pcm.left.size(), pcm.rate);
            }
        }
        for (auto& id : m["media"].arr)
        {
            const auto pcm = decode (id.str);
            cf_live_add_media (live, id.str.c_str(), pcm.left.data(), pcm.right.empty() ? nullptr : pcm.right.data(), (int) pcm.left.size(), pcm.rate);
        }
    }
}

int render (int argc, char** argv)
{
    if (argc < 4) die ("{\"code\":\"bad_request\",\"message\":\"usage: cf-live render <project.json> <out.wav> [--content dir] [--loops N] [--block N] [--apply file@seconds]\",\"path\":\"\"}");
    std::string projectPath = argv[2], outPath = argv[3];
    const char* env = std::getenv ("CF_MUSIC_CONTENT");
    std::string contentDir = env != nullptr ? env : "/usr/share/cuttingfloor/music";
    double loops = 1;
    int block = 128;
    double rate = 0;
    bool trim = true, exactTrim = false;
    double stopAt = -1;
    struct Apply { std::string file; double seconds; };
    std::vector<Apply> applies;
    for (int i = 4; i < argc; ++i)
    {
        const std::string a = argv[i];
        auto next = [&] { if (i + 1 >= argc) die ("{\"code\":\"bad_request\",\"message\":\"" + a + " needs a value\",\"path\":\"\"}"); return std::string (argv[++i]); };
        if (a == "--content") contentDir = next();
        else if (a == "--loops") loops = std::stod (next());
        else if (a == "--block") block = std::max (1, std::stoi (next()));
        else if (a == "--rate") rate = std::stod (next());
        else if (a == "--no-trim") trim = false;
        else if (a == "--exact-trim") exactTrim = true;
        else if (a == "--stop-at") stopAt = std::stod (next());
        else if (a == "--apply")
        {
            const auto v = next();
            const auto at = v.rfind ('@');
            if (at == std::string::npos) die ("{\"code\":\"bad_request\",\"message\":\"--apply takes file@seconds\",\"path\":\"\"}");
            applies.push_back ({ v.substr (0, at), std::stod (v.substr (at + 1)) });
        }
        else die ("{\"code\":\"bad_request\",\"message\":" + jsonString ("unknown option " + a) + ",\"path\":\"\"}");
    }

    const auto text = readFile (projectPath);
    const auto root = cflive::json::parse (text);
    const auto& project = root.has ("project") ? root["project"] : root;
    if (rate <= 0) rate = project.has ("sample_rate") ? project["sample_rate"].num : 48000;

    cf_live* live = cf_live_create (rate, block);
    char err[4096];
    try
    {
        const auto manifest = readFile (contentDir + "/manifest.json");
        if (cf_live_set_manifest (live, manifest.data(), manifest.size(), err, sizeof (err)) != 0) die (err);
    }
    catch (const std::exception&) {} // no content folder: the built-in manifest
    std::map<std::string, bool> docs;
    const auto t0 = std::chrono::steady_clock::now();
    if (cf_live_prepare (live, text.data(), text.size(), err, sizeof (err)) != 0) die (err);
    supply (live, contentDir, docs);
    if (cf_live_commit (live, err, sizeof (err)) < 0) die (err);
    if (cf_live_start (live, err, sizeof (err)) != 0) die (err);
    const double loadMs = std::chrono::duration<double, std::milli> (std::chrono::steady_clock::now() - t0).count();

    // One silent render tells the latency (render reads its commands first).
    int64_t playing = -1, pending = -1;
    double position = 0;
    int latency = 0, on = 0;
    std::vector<float> L, R;
    std::vector<float> bl ((size_t) block), br ((size_t) block);
    cf_live_render (live, bl.data(), br.data(), 0);
    cf_live_status (live, &playing, &pending, &position, &latency, &on);
    const int64_t lead = trim ? latency : 0;
    const int64_t loopFrames = (int64_t) std::llround ((root.has ("loop") ? root["loop"]["until_seconds"].num - root["loop"]["from_seconds"].num : project["until"].num - project["from"].asNumber()) * rate);
    const auto total = (int64_t) std::llround (loops * (double) loopFrames) + lead;
    L.reserve ((size_t) total);
    R.reserve ((size_t) total);

    std::string events = "[";
    size_t nextApply = 0;
    std::sort (applies.begin(), applies.end(), [] (const Apply& a, const Apply& b) { return a.seconds < b.seconds; });
    int64_t lastPlaying = playing;
    double renderMs = 0;
    bool stopped = false;
    while ((int64_t) L.size() < total)
    {
        int64_t n = std::min<int64_t> (block, total - (int64_t) L.size());
        const int64_t outPos = (int64_t) L.size() - lead;  // output sample of the loop's timeline
        if (nextApply < applies.size())
        {
            const auto at = (int64_t) std::llround (applies[nextApply].seconds * rate);
            if (outPos >= at)
            {
                const auto feed = readFile (applies[nextApply].file);
                if (cf_live_prepare (live, feed.data(), feed.size(), err, sizeof (err)) != 0) die (err);
                supply (live, contentDir, docs);
                const int r = cf_live_commit (live, err, sizeof (err));
                if (r < 0) die (err);
                events += std::string (events.size() > 1 ? "," : "") + "{\"apply\":" + jsonString (applies[nextApply].file) + ",\"at_frame\":" + std::to_string (outPos) + ",\"commit\":" + std::to_string (r) + "}";
                ++nextApply;
                continue;
            }
            n = std::min<int64_t> (n, at - outPos);
        }
        if (stopAt >= 0 && ! stopped)
        {
            const auto at = (int64_t) std::llround (stopAt * rate);
            if (outPos >= at) { cf_live_stop (live, 0.01); stopped = true; }
            else n = std::min<int64_t> (n, at - outPos);
        }
        const auto t1 = std::chrono::steady_clock::now();
        cf_live_render (live, bl.data(), br.data(), (int) n);
        renderMs += std::chrono::duration<double, std::milli> (std::chrono::steady_clock::now() - t1).count();
        cf_live_collect (live);
        L.insert (L.end(), bl.begin(), bl.begin() + n);
        R.insert (R.end(), br.begin(), br.begin() + n);
        cf_live_status (live, &playing, &pending, &position, &latency, &on);
        if (playing != lastPlaying)
        {
            events += std::string (events.size() > 1 ? "," : "") + "{\"playing\":" + std::to_string (playing) + ",\"by_frame\":" + std::to_string ((int64_t) L.size() - lead) + "}";
            lastPlaying = playing;
        }
    }
    events += "]";
    // Tracktion's renderer drops the latency block by block, but writes the block it drops part
    // of from that block's start (writeAudioBlock builds its buffer from the view's channel
    // pointers, losing the view's frame offset): the first 128 - latency % 128 samples of a
    // cf-music render are the graph's from latency % 128 samples earlier. Matched here unless
    // --exact-trim, so a render compares with cf-music sample for sample.
    const int64_t partial = lead % 128;
    std::vector<float> outL ((size_t) (total - lead)), outR ((size_t) (total - lead));
    for (int64_t o = 0; o < total - lead; ++o)
    {
        const int64_t from = (! exactTrim && partial > 0 && o < 128 - partial) ? lead - partial + o : lead + o;
        outL[(size_t) o] = L[(size_t) from];
        outR[(size_t) o] = R[(size_t) from];
    }
    L.swap (outL);
    R.swap (outR);
    const auto clipped = writeWav (outPath, L, R, (int) rate);
    double peak = 0;
    for (size_t i = 0; i < L.size(); ++i) peak = std::max ({ peak, (double) std::abs (L[i]), (double) std::abs (R[i]) });
    cf_live_destroy (live);
    std::ostringstream o;
    o.precision (10);
    const double seconds = (double) L.size() / rate;
    o << "{\"ok\":true,\"file\":" << jsonString (outPath) << ",\"sample_rate\":" << rate << ",\"frames\":" << L.size()
      << ",\"loop_frames\":" << loopFrames << ",\"latency\":" << lead << ",\"sample_peak_dbfs\":";
    if (peak > 0) o << 20 * std::log10 (peak); else o << "null";
    o << ",\"clipped_samples\":" << clipped << ",\"load_ms\":" << loadMs << ",\"render_ms\":" << renderMs
      << ",\"cpu_share\":" << (renderMs / 1000.0) / std::max (1e-9, seconds)
      << ",\"content\":{\"zones\":" << contentZones << ",\"bytes\":" << contentBytes << "},\"events\":" << events << "}";
    std::cout << o.str() << std::endl;
    return 0;
}
}

int main (int argc, char** argv)
{
    if (argc < 2) die ("{\"code\":\"bad_request\",\"message\":\"usage: cf-live render|version ...\",\"path\":\"\"}");
    const std::string cmd = argv[1];
    if (cmd == "version") { std::cout << "{\"cf_live\":\"" CF_LIVE_VERSION "\"}" << std::endl; return 0; }
    if (cmd != "render") die ("{\"code\":\"bad_request\",\"message\":" + jsonString ("unknown command " + cmd) + ",\"path\":\"\"}");
    try { return render (argc, argv); }
    catch (const std::exception& e) { die ("{\"code\":\"engine_error\",\"message\":" + jsonString (e.what()) + ",\"path\":\"\"}"); }
}
