// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
#include "engine.h"

#include <cstdio>

namespace cflive
{
Engine::Engine (double sampleRate, int) : sr (sampleRate) {}

Engine::~Engine()
{
    // The audio thread has stopped calling render by now: everything here is ours to free.
    Garbage gb;
    while (outbox.pop (gb)) delete gb.update;
    Command c;
    while (inbox.pop (c)) delete c.update;
    for (auto* u : inflight) delete u;
}

//==============================================================================
// Control thread.

std::shared_ptr<Version> Engine::read (std::string_view text)
{
    json::Value root;
    try { root = json::parse (text); }
    catch (const std::exception& e) { fail ("", e.what()); }
    if (! root.isObject()) fail ("", "must be an object");
    auto v = std::make_shared<Version>();
    const bool feed = root.has ("project");
    const auto& project = feed ? root["project"] : root;
    if (feed)
    {
        if (root.has ("version") && root["version"].asNumber() != 1) fail ("version", "must be 1");
        v->revision = (int64_t) root["revision"].asNumber();
    }
    v->manifest = assets.manifest;
    // instruments[name].synth: a synth preset's params (the content manifest's presets), which
    // cf-music's makeSynth plays instead of the device's own params.
    if (feed && root["instruments"].isObject())
        for (auto& [name, spec] : root["instruments"].obj)
            if (spec["synth"].isObject())
            {
                bool found = false;
                for (auto& [k, existing] : v->manifest.presets.obj) if (k == name) { existing = spec["synth"]; found = true; }
                if (! found)
                {
                    if (! v->manifest.presets.isObject()) v->manifest.presets.type = json::Value::Type::object;
                    v->manifest.presets.obj.emplace_back (name, spec["synth"]);
                    v->manifest.presetNames.push_back (name);
                }
            }
    v->loader = std::make_unique<Loader> (v->manifest);
    v->loader->load (project);
    const auto& p = v->loader->project;
    if (feed && root["loop"].isObject())
    {
        const auto& loop = root["loop"];
        if (! loop["until_seconds"].isNumber() || ! loop["from_seconds"].isNumber()) fail ("loop", "needs from_seconds and until_seconds");
        v->loopSeconds = loop["until_seconds"].num - loop["from_seconds"].num;
    }
    else v->loopSeconds = p.until - p.from;
    if (! (v->loopSeconds > 0) || v->loopSeconds > 3600) fail ("loop", "the loop must be longer than 0 and at most 3600 s");
    if (v->loopSeconds * sr < blockSize) fail ("loop", "the loop is shorter than one block");
    if (feed && root.has ("bars"))
    {
        const auto& bars = root["bars"];
        if (! bars.isArray()) fail ("bars", "must be a list of seconds");
        for (size_t i = 0; i < bars.arr.size(); ++i)
        {
            if (! bars.arr[i].isNumber()) fail ("bars[" + std::to_string (i) + "]", "must be a number");
            const double b = bars.arr[i].num;
            if (b < 0 || b >= v->loopSeconds) continue;  // a bar line outside the loop is not one of its own
            if (! v->bars.empty() && b <= v->bars.back()) fail ("bars[" + std::to_string (i) + "]", "bar lines must rise");
            v->bars.push_back (b);
        }
    }
    if (v->bars.empty() || v->bars.front() > 0) v->bars.insert (v->bars.begin(), 0.0);
    std::string sig = json::dump (v->loader->signature);
    char buf[64];
    std::snprintf (buf, sizeof (buf), "|loop=%.17g|bars=", v->loopSeconds);
    sig += buf;
    for (auto b : v->bars) { std::snprintf (buf, sizeof (buf), "%.17g,", b); sig += buf; }
    v->signature = std::move (sig);
    return v;
}

void Engine::prepare (std::string_view feed)
{
    collect();
    prepared = read (feed);
}

/** The zones, instruments and media a version's project plays that the assets lack. */
static void needs (const Project& p, const Assets& a, std::map<std::string, std::optional<std::set<size_t>>>& instruments,
                   std::set<std::string>& media)
{
    // A convolution's impulse response: content ir_<name>, its one zone.
    auto impulse = [&] (const Device& d) {
        const auto name = "ir_" + d.str ("ir");
        auto it = a.instruments.find (name);
        if (it == a.instruments.end()) instruments[name] = std::nullopt;
        else if (it->second.audio.empty() || it->second.audio[0] == nullptr) instruments[name] = std::set<size_t> { 0 };
    };
    for (auto& d : p.master)
        if (d.enabled && d.def->kind == DeviceKind::convolution) impulse (d);
    for (auto& t : p.tracks)
    {
        for (auto& c : t.clips) if (! a.media.count (c.file)) media.insert (c.file);
        std::vector<Note> notes = Builder::playedNotes (t, p);
        for (auto& d : t.devices)
        {
            if (! d.enabled) continue;
            if (d.def->kind == DeviceKind::convolution) { impulse (d); continue; }
            if (d.def->kind == DeviceKind::sampler)
            {
                const auto id = d.str ("file");
                if (! a.media.count (id)) media.insert (id);
                continue;
            }
            if (d.def->kind != DeviceKind::named && d.def->kind != DeviceKind::kit) continue;
            auto it = a.instruments.find (d.name);
            if (it == a.instruments.end()) { instruments[d.name] = std::nullopt; continue; }
            cf::Sampler s;
            for (auto& zv : it->second.doc["zones"].arr) s.zones.push_back (zoneOf (zv, d.def->kind == DeviceKind::kit));
            s.notes = notes;
            s.plan();
            for (auto i : s.used())
                if (i >= it->second.audio.size() || it->second.audio[i] == nullptr)
                {
                    auto& entry = instruments[d.name];
                    if (! entry) entry.emplace();
                    entry->insert (i);
                }
        }
    }
}

std::string Engine::missing()
{
    auto v = prepared ? prepared : committed;
    std::string out = "{\"instruments\":{";
    if (! v) return out + "},\"media\":[]}";
    std::map<std::string, std::optional<std::set<size_t>>> instruments;
    std::set<std::string> media;
    needs (v->loader->project, assets, instruments, media);
    bool first = true;
    for (auto& [name, zones] : instruments)
    {
        if (! first) out += ',';
        first = false;
        json::Value key; key.type = json::Value::Type::string; key.str = name;
        out += json::dump (key) + ":";
        if (! zones) { out += "null"; continue; }
        out += '[';
        bool f2 = true;
        for (auto i : *zones) { if (! f2) out += ','; f2 = false; out += std::to_string (i); }
        out += ']';
    }
    out += "},\"media\":[";
    first = true;
    for (auto& id : media)
    {
        if (! first) out += ',';
        first = false;
        json::Value key; key.type = json::Value::Type::string; key.str = id;
        out += json::dump (key);
    }
    return out + "]}";
}

void Engine::addInstrument (const std::string& name, std::string_view zonesJson)
{
    collect();
    json::Value doc;
    try { doc = json::parse (zonesJson); }
    catch (const std::exception& e) { fail ("", std::string ("zones.json for ") + name + ": " + e.what()); }
    if (! doc["zones"].isArray()) fail ("", "zones.json for " + name + " has no zones list");
    auto& inst = assets.instruments[name];
    if (json::dump (inst.doc) != json::dump (doc))
    {
        inst.doc = std::move (doc);
        inst.audio.assign (inst.doc["zones"].arr.size(), nullptr);
    }
}

static std::shared_ptr<const Audio> copyAudio (const float* l, const float* r, int64_t frames, double rate)
{
    auto a = std::make_shared<Audio>();
    a->rate = rate;
    a->left.assign (l, l + frames);
    if (r != nullptr) a->right.assign (r, r + frames);
    return a;
}

int Engine::addZone (const std::string& name, int zone, const float* l, const float* r, int64_t frames, double rate)
{
    collect();
    auto it = assets.instruments.find (name);
    if (it == assets.instruments.end() || zone < 0 || (size_t) zone >= it->second.audio.size() || l == nullptr || frames <= 0 || ! (rate > 0)) return -1;
    it->second.audio[(size_t) zone] = copyAudio (l, r, frames, rate);
    return needsCommit() ? 1 : 0;
}

int Engine::addMedia (const std::string& id, const float* l, const float* r, int64_t frames, double rate)
{
    collect();
    if (l == nullptr || frames <= 0 || ! (rate > 0)) return -1;
    assets.media[id] = copyAudio (l, r, frames, rate);
    return needsCommit() ? 1 : 0;
}

void Engine::dropUnused()
{
    collect();
    std::set<std::string> names, ids;
    for (auto* v : { prepared.get(), committed.get() })
    {
        if (v == nullptr) continue;
        const auto& p = v->loader->project;
        for (auto& t : p.tracks)
        {
            for (auto& c : t.clips) ids.insert (c.file);
            for (auto& d : t.devices)
            {
                if (d.def->kind == DeviceKind::sampler) ids.insert (d.str ("file"));
                else if (d.def->kind == DeviceKind::convolution) names.insert ("ir_" + d.str ("ir"));
                else names.insert (d.name);
            }
            for (auto& d : p.master)
                if (d.def->kind == DeviceKind::convolution) names.insert ("ir_" + d.str ("ir"));
        }
    }
    for (auto it = assets.instruments.begin(); it != assets.instruments.end();)
        it = names.count (it->first) ? std::next (it) : assets.instruments.erase (it);
    for (auto it = assets.media.begin(); it != assets.media.end();)
        it = ids.count (it->first) ? std::next (it) : assets.media.erase (it);
}

std::unique_ptr<Graph> Engine::build (const Version& v)
{
    auto g = std::make_unique<Graph>();
    Builder b { v.loader->project, assets, v.manifest, sr, *g, {}, {}, {} };
    b.build();
    g->serial = ++serials;
    g->revision = v.revision;
    g->loop = (int64_t) std::llround (v.loopSeconds * sr);
    for (auto bar : v.bars)
    {
        const auto s = (int64_t) std::llround (bar * sr);
        if (s < g->loop && (g->bars.empty() || s > g->bars.back())) g->bars.push_back (s);
    }
    return g;
}

void Engine::send (Command c)
{
    if (! inbox.push (c))
    {
        // The audio thread has not run for 64 commands: nothing it would play is lost by
        // dropping this one's graph, but the caller has to know.
        fail ("", "the player is not taking commands (is render being called?)", "engine_error");
    }
}

int Engine::commit()
{
    collect();
    auto v = prepared ? prepared : committed;
    if (! v) fail ("", "nothing has been prepared");
    if (! prepared && ! latestIncomplete) return 2;
    if (controlPlaying && latestGraph != nullptr && committed && ! latestIncomplete && v->signature == committed->signature)
    {
        auto u = std::make_unique<ParamUpdate>();
        u->graph = latestSerial;
        u->revision = v->revision;
        for (auto& [key, value] : v->loader->values)
        {
            auto old = committed->loader->values.find (key);
            if (old != committed->loader->values.end() && old->second == value) continue;
            if (v->loader->project.automated.count (key)) continue;
            auto it = latestGraph->params.find (key);
            if (it == latestGraph->params.end()) continue;
            for (auto& ref : it->second)
            {
                Ramp r;
                r.ref = ref;
                r.to = value;
                r.curve.points.resize (4);
                u->ramps.push_back (std::move (r));
            }
        }
        // The graph's automation stays the committed version's (the signature holds it), so
        // the graph keeps that version alive; this one only carries new values.
        const bool changed = ! u->ramps.empty();
        send ({ Command::params, nullptr, u.get(), 0 });
        u.release();
        // The values are now these: the next comparison is against this version, but the
        // graph's param curves still point into the committed loader, which the graph keeps.
        committed = v;
        prepared.reset();
        return changed ? 1 : 2;
    }
    auto g = build (*v);
    g->keep = v;
    latestGraph = g.get();
    latestSerial = g->serial;
    latestIncomplete = g->incomplete;
    live.push_back (std::move (g));
    send ({ Command::graph, latestGraph, nullptr, 0 });
    committed = v;
    prepared.reset();
    return 0;
}

void Engine::start()
{
    collect();
    if (! committed) fail ("", "nothing has been committed");
    auto g = build (*committed);
    g->keep = committed;
    latestGraph = g.get();
    latestSerial = g->serial;
    latestIncomplete = g->incomplete;
    live.push_back (std::move (g));
    send ({ Command::restart, latestGraph, nullptr, 0 });
    controlPlaying = true;
}

void Engine::stop (double seconds)
{
    collect();
    send ({ Command::stop, nullptr, nullptr, std::max (0.0, seconds) });
    controlPlaying = false;
}

void Engine::collect()
{
    Garbage gb;
    while (outbox.pop (gb))
    {
        if (gb.g != nullptr)
        {
            if (gb.g == latestGraph) latestGraph = nullptr;
            for (auto it = live.begin(); it != live.end(); ++it)
                if (it->get() == gb.g) { live.erase (it); break; }
        }
        delete gb.update;
    }
}

//==============================================================================
// Audio thread: no allocation, no locks, no exceptions from here down.

int Engine::freeSlot()
{
    for (int i = 0; i < maxSlots; ++i) if (slots[(size_t) i].g == nullptr) return i;
    // Every slot taken (swaps faster than tails end): the oldest draining graph goes at once.
    int oldest = -1;
    for (int i = 0; i < maxSlots; ++i)
        if (i != activeSlot && i != scheduledSlot && (oldest < 0 || slots[(size_t) i].drainFrom < slots[(size_t) oldest].drainFrom)) oldest = i;
    retireSlot (oldest);
    return oldest;
}

void Engine::retire (Graph* g)
{
    if (g == nullptr) return;
    for (auto& u : inflight)
        if (u != nullptr && u->graph == g->serial) { outbox.push ({ nullptr, u }); u = nullptr; }
    outbox.push ({ g, nullptr });
}

void Engine::retireSlot (int s)
{
    if (s < 0) return;
    retire (slots[(size_t) s].g);
    slots[(size_t) s] = {};
    if (s == activeSlot) activeSlot = -1;
    if (s == scheduledSlot) scheduledSlot = -1;
}

void Engine::fadeOut (int s, int64_t samples)
{
    auto& slot = slots[(size_t) s];
    if (slot.g == nullptr) return;
    if (samples <= 0 || slot.begin > O) { retireSlot (s); return; }
    if (slot.retireAfterFade && slot.fadeLeft <= samples) return;
    slot.retireAfterFade = true;
    slot.fadeLeft = samples;
    slot.step = slot.fade / (float) samples;
}

/** The new graph takes over at the first bar line no processor of the playing one has reached
    and the new one can still be started before (it starts its latency early, in silence). */
void Engine::schedule (Graph* g)
{
    if (activeSlot < 0)
    {
        const int s = freeSlot();
        slots[(size_t) s] = { g, O };
        g->g = 0;
        activeSlot = s;
        return;
    }
    Graph& a = *slots[(size_t) activeSlot].g;
    const int64_t c = a.outputContent();  // the active graph's content at output sample O
    const int64_t threshold = c + std::max (a.latency, g->latency);
    int64_t B = 0;
    size_t bar = 0;
    int64_t pass = threshold <= 0 ? 0 : threshold / a.loop;
    for (bool found = false; ! found; ++pass)
        for (size_t j = 0; j < a.bars.size(); ++j)
        {
            const int64_t at = pass * a.loop + a.bars[j];
            if (at >= threshold) { B = at; bar = j; found = true; break; }
        }
    const int64_t start = bar < g->bars.size() ? g->bars[bar] : 0;
    a.window.stopAt = B;
    g->window.startFrom = start;
    switchAt = O + (B - c);
    const int s = freeSlot();
    slots[(size_t) s] = { g, switchAt - g->latency };
    g->g = start;
    scheduledSlot = s;
}

void Engine::apply (ParamUpdate* u)
{
    Graph* target = nullptr;
    bool running = false;
    for (int i = 0; i < maxSlots; ++i)
    {
        auto& s = slots[(size_t) i];
        if (s.g != nullptr && s.g->serial == u->graph && (i == activeSlot || i == scheduledSlot))
        {
            target = s.g;
            running = s.begin <= O;
        }
    }
    for (auto* g : { ready, waiting })
        if (g != nullptr && g->serial == u->graph) target = g;
    if (target == nullptr) { outbox.push ({ nullptr, u }); return; }
    target->revision = u->revision;
    ParamUpdate** slot = nullptr;
    if (running)
        for (auto& f : inflight) if (f == nullptr) { slot = &f; break; }
    if (slot == nullptr)
    {
        // Not playing yet (or too many ramps at once): the new values, as they are.
        for (auto& r : u->ramps) { r.ref.param->base = r.to; r.ref.param->curve = nullptr; }
        outbox.push ({ nullptr, u });
        return;
    }
    const double loopSeconds = (double) target->loop / sr;
    for (auto& r : u->ramps)
    {
        auto* p = r.ref.param;
        const double t0 = (double) Graph::local (target->g - r.ref.lat, target->loop) / sr;
        const double v0 = p->at (t0);
        constexpr double ramp = 0.020;
        auto& pts = r.curve.points;
        pts[0] = { t0 - loopSeconds, v0, CurveShape::linear };
        pts[1] = { t0 - loopSeconds + ramp, r.to, CurveShape::hold };
        pts[2] = { t0, v0, CurveShape::linear };
        pts[3] = { t0 + ramp, r.to, CurveShape::hold };
        r.curve.hint = 0;
        p->curve = &r.curve;
        // Held a little past the ramp, so a filter's last 32-sample update reads the end value.
        r.left = (int64_t) std::ceil (ramp * sr) + 64;
        r.active = true;
    }
    *slot = u;
}

void Engine::handle (const Command& c)
{
    switch (c.type)
    {
        case Command::none: break;
        case Command::graph:
            if (! audioPlaying) { retire (ready); ready = c.g; break; }
            if (scheduledSlot >= 0 && slots[(size_t) scheduledSlot].begin <= O) { retire (waiting); waiting = c.g; break; }
            if (scheduledSlot >= 0) retireSlot (scheduledSlot);
            schedule (c.g);
            break;
        case Command::restart:
        {
            const auto fade = (int64_t) std::llround (0.010 * sr);
            for (int i = 0; i < maxSlots; ++i) if (slots[(size_t) i].g != nullptr) fadeOut (i, fade);
            activeSlot = scheduledSlot = -1;
            retire (ready); ready = nullptr;
            retire (waiting); waiting = nullptr;
            const int s = freeSlot();
            slots[(size_t) s] = { c.g, O };
            c.g->g = 0;
            activeSlot = s;
            audioPlaying = true;
            break;
        }
        case Command::params: apply (c.update); break;
        case Command::stop:
        {
            const auto fade = (int64_t) std::llround (c.seconds * sr);
            for (int i = 0; i < maxSlots; ++i) if (slots[(size_t) i].g != nullptr) fadeOut (i, fade);
            activeSlot = scheduledSlot = -1;
            retire (ready); ready = nullptr;
            retire (waiting); waiting = nullptr;
            audioPlaying = false;
            break;
        }
    }
}

void Engine::publish()
{
    if (activeSlot >= 0)
    {
        const auto& a = *slots[(size_t) activeSlot].g;
        playingRev.store (a.revision, std::memory_order_relaxed);
        const int64_t c = a.outputContent();
        position.store (c < 0 ? 0.0 : (double) (c % a.loop) / sr, std::memory_order_relaxed);
        outLatency.store (a.latency, std::memory_order_relaxed);
    }
    else playingRev.store (-1, std::memory_order_relaxed);
    const Graph* pending = scheduledSlot >= 0 ? slots[(size_t) scheduledSlot].g : waiting != nullptr ? waiting : ready;
    pendingRev.store (pending != nullptr ? pending->revision : -1, std::memory_order_relaxed);
    isPlaying.store (audioPlaying, std::memory_order_relaxed);
}

void Engine::render (float* L, float* R, int frames)
{
    Command c;
    while (inbox.pop (c)) handle (c);
    int done = 0;
    while (done < frames)
    {
        int n = std::min (frames - done, blockSize);
        for (auto& s : slots)
            if (s.g != nullptr && s.begin <= O)
            {
                const int64_t g = s.g->g;
                const int64_t into = ((g % blockSize) + blockSize) % blockSize;
                n = std::min<int64_t> (n, blockSize - into);
            }
            else if (s.g != nullptr) n = (int) std::min<int64_t> (n, s.begin - O);
        if (scheduledSlot >= 0 && O < switchAt) n = (int) std::min<int64_t> (n, switchAt - O);
        float* outL = L + done;
        float* outR = R + done;
        std::fill (outL, outL + n, 0.0f);
        std::fill (outR, outR + n, 0.0f);
        for (int i = 0; i < maxSlots; ++i)
        {
            auto& s = slots[(size_t) i];
            if (s.g == nullptr || s.begin > O) continue;
            s.g->process (tmpL.data(), tmpR.data(), n);
            float peak = 0;
            for (int k = 0; k < n; ++k)
            {
                float f = s.fade;
                if (s.fadeLeft > 0)
                {
                    s.fade = std::max (0.0f, s.fade - s.step);
                    f = s.fade;
                    if (--s.fadeLeft == 0) s.fade = 0;
                }
                outL[k] += tmpL[(size_t) k] * f;
                outR[k] += tmpR[(size_t) k] * f;
                peak = std::max ({ peak, std::abs (tmpL[(size_t) k]), std::abs (tmpR[(size_t) k]) });
            }
            if (s.drainFrom >= 0 && ! s.retireAfterFade)
            {
                s.quiet = s.g->idle() && peak < 1e-6f ? s.quiet + n : 0;
                if (s.quiet >= (int64_t) (0.1 * sr) + s.g->latency) s.fadeLeft = 0, s.retireAfterFade = true, s.fade = 0;
                else if (O - s.drainFrom >= (int64_t) (8.0 * sr)) fadeOut (i, (int64_t) (0.05 * sr));
            }
        }
        // Ramps run on.
        for (auto& u : inflight)
        {
            if (u == nullptr) continue;
            bool any = false;
            for (auto& r : u->ramps)
            {
                if (! r.active) continue;
                r.left -= n;
                if (r.left <= 0)
                {
                    if (r.ref.param->curve == &r.curve) { r.ref.param->base = r.to; r.ref.param->curve = nullptr; }
                    r.active = false;
                }
                else any = true;
            }
            if (! any) { outbox.push ({ nullptr, u }); u = nullptr; }
        }
        O += n;
        done += n;
        for (int i = 0; i < maxSlots; ++i)
        {
            auto& s = slots[(size_t) i];
            if (s.g != nullptr && s.retireAfterFade && (s.fadeLeft <= 0 || s.fade <= 0)) retireSlot (i);
        }
        if (scheduledSlot >= 0 && O >= switchAt)
        {
            if (activeSlot >= 0) slots[(size_t) activeSlot].drainFrom = O;
            activeSlot = scheduledSlot;
            scheduledSlot = -1;
            if (waiting != nullptr) { Graph* w = waiting; waiting = nullptr; schedule (w); }
        }
    }
    publish();
}
}
