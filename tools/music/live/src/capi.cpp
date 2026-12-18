// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// The C ABI over cflive::Engine: no exception crosses it.
#include "../include/cf_live.h"
#include "engine.h"

#include <cstring>

#if __has_include("default_manifest.inc")
#include "default_manifest.inc" // CF_LIVE_DEVICE_CONTENT: packages/schema/src/device-content.json
#else
static const char* CF_LIVE_DEVICE_CONTENT = "{}";
#endif

struct cf_live
{
    cflive::Engine engine;
    cf_live (double sr, int maxBlock) : engine (sr, maxBlock) {}
};

namespace
{
void put (char* out, size_t len, const std::string& s)
{
    if (out == nullptr || len == 0) return;
    const size_t n = std::min (len - 1, s.size());
    std::memcpy (out, s.data(), n);
    out[n] = 0;
}

std::string message (const std::exception& e)
{
    if (auto* p = dynamic_cast<const cflive::ProjectError*> (&e))
    {
        // {"code","message","path"}: the same fields as cf-music's error line.
        auto str = [] (const std::string& s) { cflive::json::Value v; v.type = cflive::json::Value::Type::string; v.str = s; return cflive::json::dump (v); };
        return "{\"code\":" + str (p->code) + ",\"message\":" + str (p->what()) + ",\"path\":" + str (p->path) + "}";
    }
    cflive::json::Value v; v.type = cflive::json::Value::Type::string; v.str = e.what();
    return "{\"code\":\"engine_error\",\"message\":" + cflive::json::dump (v) + ",\"path\":\"\"}";
}

template <typename F>
int guarded (char* err, size_t errLen, F&& f)
{
    try { return f(); }
    catch (const std::exception& e) { put (err, errLen, message (e)); return -1; }
    catch (...) { put (err, errLen, "{\"code\":\"engine_error\",\"message\":\"unknown failure\",\"path\":\"\"}"); return -1; }
}

/** The content manifest made from device-content.json, as build_content.py makes it. */
cflive::json::Value defaultManifest()
{
    using cflive::json::Value;
    const auto content = cflive::json::parse (CF_LIVE_DEVICE_CONTENT);
    Value m; m.type = Value::Type::object;
    Value instruments; instruments.type = Value::Type::array;
    Value kits; kits.type = Value::Type::array;
    Value presets; presets.type = Value::Type::object;
    for (auto& [name, spec] : content["instruments"].obj)
    {
        Value n; n.type = Value::Type::string; n.str = name;
        if (spec.has ("synth")) presets.obj.emplace_back (name, spec["synth"]);
        else instruments.arr.push_back (n);
    }
    for (auto& [name, _] : content["kits"].obj)
    {
        Value n; n.type = Value::Type::string; n.str = name;
        kits.arr.push_back (n);
    }
    m.obj.emplace_back ("instruments", instruments);
    m.obj.emplace_back ("kits", kits);
    m.obj.emplace_back ("presets", presets);
    return m;
}
}

extern "C" {

cf_live* cf_live_create (double sampleRate, int maxBlock)
{
    if (! (sampleRate >= 8000 && sampleRate <= 384000)) return nullptr;
    try
    {
        auto* p = new cf_live (sampleRate, maxBlock);
        p->engine.setManifest (defaultManifest());
        return p;
    }
    catch (...) { return nullptr; }
}

void cf_live_destroy (cf_live* p) { delete p; }

int cf_live_set_manifest (cf_live* p, const char* json, size_t len, char* err, size_t errLen)
{
    return guarded (err, errLen, [&] { p->engine.setManifest (cflive::json::parse ({ json, len })); return 0; });
}

int cf_live_prepare (cf_live* p, const char* feed, size_t len, char* err, size_t errLen)
{
    return guarded (err, errLen, [&] { p->engine.prepare ({ feed, len }); return 0; });
}

size_t cf_live_missing (cf_live* p, char* out, size_t outLen)
{
    std::string s;
    try { s = p->engine.missing(); } catch (...) { s = "{\"instruments\":{},\"media\":[]}"; }
    if (out == nullptr) return s.size() + 1;
    put (out, outLen, s);
    return std::min (s.size(), outLen > 0 ? outLen - 1 : 0);
}

int cf_live_add_instrument (cf_live* p, const char* name, const char* zones, size_t len, char* err, size_t errLen)
{
    return guarded (err, errLen, [&] { p->engine.addInstrument (name, { zones, len }); return 0; });
}

int cf_live_add_zone (cf_live* p, const char* name, int zone, const float* l, const float* r, int frames, double rate)
{
    try { return p->engine.addZone (name, zone, l, r, frames, rate); } catch (...) { return -1; }
}

int cf_live_add_media (cf_live* p, const char* id, const float* l, const float* r, int frames, double rate)
{
    try { return p->engine.addMedia (id, l, r, frames, rate); } catch (...) { return -1; }
}

void cf_live_drop_unused (cf_live* p) { try { p->engine.dropUnused(); } catch (...) {} }

int cf_live_commit (cf_live* p, char* err, size_t errLen)
{
    return guarded (err, errLen, [&] { return p->engine.commit(); });
}

void cf_live_render (cf_live* p, float* l, float* r, int frames) { p->engine.render (l, r, frames); }

int cf_live_start (cf_live* p, char* err, size_t errLen)
{
    return guarded (err, errLen, [&] { p->engine.start(); return 0; });
}

void cf_live_stop (cf_live* p, double seconds) { try { p->engine.stop (seconds); } catch (...) {} }

void cf_live_collect (cf_live* p) { p->engine.collect(); }

void cf_live_status (cf_live* p, int64_t* playing, int64_t* pending, double* position, int* latency, int* playingNow)
{
    auto& e = p->engine;
    if (playing) *playing = e.playingRev.load();
    if (pending) *pending = e.pendingRev.load();
    if (position) *position = e.position.load();
    if (latency) *latency = e.outLatency.load();
    if (playingNow) *playingNow = e.isPlaying.load() ? 1 : 0;
}
}
