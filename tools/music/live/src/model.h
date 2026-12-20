// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// The render project as cf-live reads it: the same format, checks and error paths as cf-music's
// tools/music/src/project.h (which reads it with JUCE), on the std-only JSON reader. Kept in step
// with project.h by hand: the parity tests render the same projects through both engines.
#pragma once

#include "../../src/sources.h"
#include "json.h"

#include <algorithm>
#include <functional>
#include <map>
#include <optional>
#include <set>
#include <sstream>
#include <stdexcept>

namespace cflive
{
using cf::Curve;
using cf::CurvePoint;
using cf::CurveShape;
using cf::Note;
using cf::Param;

struct ProjectError : std::runtime_error
{
    std::string code, path;
    ProjectError (std::string c, std::string p, const std::string& message)
        : std::runtime_error (message), code (std::move (c)), path (std::move (p)) {}
};

[[noreturn]] inline void fail (const std::string& path, const std::string& message, const std::string& code = "bad_request")
{
    throw ProjectError (code, path, (path.empty() ? "" : path + ": ") + message);
}

inline std::string fmt (double v)
{
    std::ostringstream s;
    s << v;
    return s.str();
}

//==============================================================================
enum class Kind { number, integer, boolean, string, choice, object, list };

struct Spec
{
    std::string key;
    Kind kind;
    double min = -1e300, max = 1e300;
    std::vector<std::string> choices = {};
    std::vector<Spec> fields = {};
    bool optional = false;
    bool automatable = true;
    int minItems = 0, maxItems = 64;
};

inline Spec num (std::string k, double lo, double hi, bool automatable = true) { return { std::move (k), Kind::number, lo, hi, {}, {}, false, automatable }; }
inline Spec integer (std::string k, double lo, double hi) { return { std::move (k), Kind::integer, lo, hi, {}, {}, false, false }; }
inline Spec flag (std::string k) { return { std::move (k), Kind::boolean }; }
inline Spec text (std::string k) { return { std::move (k), Kind::string }; }
inline Spec choice (std::string k, std::vector<std::string> c) { return { std::move (k), Kind::choice, 0, 0, std::move (c) }; }
inline Spec object (std::string k, std::vector<Spec> f) { return { std::move (k), Kind::object, 0, 0, {}, std::move (f) }; }
inline Spec list (std::string k, std::vector<Spec> f, int lo, int hi) { Spec s { std::move (k), Kind::list, 0, 0, {}, std::move (f) }; s.minItems = lo; s.maxItems = hi; return s; }
inline Spec optional (Spec s) { s.optional = true; return s; }

enum class DeviceKind { sampler, synth, named, kit, eq, filter, compressor, limiter, reverb, delay, chorus, saturation, gain, transient, width, convolution };

struct DeviceDef
{
    DeviceKind kind;
    std::vector<Spec> params;
    bool instrument() const { return kind == DeviceKind::sampler || kind == DeviceKind::synth || kind == DeviceKind::named || kind == DeviceKind::kit; }
};

inline const std::vector<Spec>& envelopeFields()
{
    static const std::vector<Spec> f { num ("attack_ms", 0, 60000), num ("decay_ms", 0, 60000), num ("sustain", 0, 1), num ("release_ms", 0, 60000) };
    return f;
}

/** The devices the engine has (as project.h's deviceDefs). */
inline std::map<std::string, DeviceDef> deviceDefs (const std::vector<std::string>& named, const std::vector<std::string>& kits,
                                                     const std::vector<std::string>& synthPresets)
{
    std::map<std::string, DeviceDef> d;
    const auto filterType = choice ("type", { "lowpass", "highpass", "bandpass" });
    const auto slope = choice ("slope_db_per_octave", { "12", "24", "48" });
    d["sampler"] = { DeviceKind::sampler, {
        text ("file"), num ("source_in_seconds", 0, 1e7, false), optional (num ("source_out_seconds", 0, 1e7, false)),
        num ("root_note", 0, 127, false), flag ("one_shot"),
        optional (list ("slices", { num ("note", 0, 127, false), num ("source_in_seconds", 0, 1e7, false), num ("source_out_seconds", 0, 1e7, false) }, 1, 128)),
        num ("attack_ms", 0, 60000), num ("release_ms", 0, 60000), flag ("loop"), num ("gain_db", -96, 24) } };
    auto fenv = envelopeFields();
    fenv.push_back (num ("amount_octaves", -10, 10));
    d["synth"] = { DeviceKind::synth, {
        list ("oscillators", { choice ("wave", { "sine", "saw", "square", "triangle", "noise" }), integer ("octave", -4, 4),
                               num ("detune_cents", -1200, 1200), num ("level", 0, 1) }, 1, 8),
        optional (object ("filter", { filterType, num ("cutoff_hz", 10, 24000), num ("resonance", 0.1, 30), slope })),
        object ("amp_envelope", envelopeFields()),
        optional (object ("filter_envelope", fenv)),
        num ("glide_ms", 0, 10000), num ("gain_db", -96, 24) } };
    for (auto& n : named)
        d[n] = { DeviceKind::named, { num ("gain_db", -96, 24), num ("attack_ms", 0, 60000), num ("release_ms", 0, 60000) } };
    for (auto& n : synthPresets)
        d[n] = { DeviceKind::synth, { num ("gain_db", -96, 24), num ("attack_ms", 0, 60000), num ("release_ms", 0, 60000) } };
    for (auto& k : kits)
        d[k] = { DeviceKind::kit, { num ("gain_db", -96, 24) } };
    d["eq"] = { DeviceKind::eq, { list ("bands", { choice ("type", { "peak", "low_shelf", "high_shelf", "lowpass", "highpass" }),
                                                   num ("hz", 10, 24000), num ("gain_db", -48, 48), num ("q", 0.05, 40), slope }, 1, 32) } };
    d["filter"] = { DeviceKind::filter, { filterType, num ("cutoff_hz", 10, 24000), num ("resonance", 0.1, 30), slope } };
    d["compressor"] = { DeviceKind::compressor, { num ("threshold_db", -96, 0), num ("ratio", 1, 100), num ("attack_ms", 0, 2000),
                                                  num ("release_ms", 0, 10000), num ("makeup_db", -48, 48), num ("knee_db", 0, 48),
                                                  num ("mix", 0, 1), choice ("detector", { "peak", "rms" }), num ("rms_ms", 0.1, 1000),
                                                  optional (num ("key_highpass_hz", 10, 2000)) } };
    d["transient"] = { DeviceKind::transient, { num ("attack", -1, 2), num ("sustain", -1, 2) } };
    d["width"] = { DeviceKind::width, { num ("width", 0, 4), optional (num ("mono_below_hz", 10, 1000)) } };
    // The impulse response is checked against the content when it is loaded (it is an
    // instrument-like asset, ir_<name>, the host supplies).
    d["convolution"] = { DeviceKind::convolution, { text ("ir"), num ("predelay_ms", 0, 500, false),
                                                    num ("wet", 0, 4), num ("dry", 0, 4) } };
    d["limiter"] = { DeviceKind::limiter, { num ("ceiling_dbtp", -60, 0), num ("release_ms", 0.01, 10000) } };
    d["reverb"] = { DeviceKind::reverb, { num ("size", 0, 1), num ("decay_seconds", 0.05, 60), num ("damping", 0, 1), num ("wet", 0, 4), num ("dry", 0, 4) } };
    d["delay"] = { DeviceKind::delay, { num ("time_ms", 0.1, cf::DelayFx::maxSeconds * 1000), num ("feedback", 0, 0.99), num ("wet", 0, 1) } };
    d["chorus"] = { DeviceKind::chorus, { num ("rate_hz", 0.001, 40), num ("depth", 0, 1), num ("wet", 0, 1) } };
    d["saturation"] = { DeviceKind::saturation, { num ("drive_db", -24, 60), num ("wet", 0, 1) } };
    d["gain"] = { DeviceKind::gain, { num ("gain_db", -96, 48) } };
    return d;
}

//==============================================================================
struct NumericParam
{
    double value, min, max;
    bool automatable;
    Param param;
};

struct Device
{
    std::string id, name, path;
    const DeviceDef* def = nullptr;
    json::Value params;
    std::map<std::string, NumericParam> numbers; // "filter.cutoff_hz", "bands[0].gain_db"
    bool enabled = true;

    Param p (const std::string& key) const
    {
        auto it = numbers.find (key);
        if (it == numbers.end()) fail (path, "missing param " + key, "engine_error");
        return it->second.param;
    }
    std::string str (const std::string& key) const { return params[key].asString(); }
};

struct Send
{
    std::string id, to, path;
    /** A send to a compressor's key: the device, and the track it is on ("" on the master). */
    std::string keyDevice, keyTrack;
    double level_db = 0;
    bool before_gain = false;
    Param level;
    int bus = 0;
};

struct ClipDef
{
    std::string file, path;
    double at = 0, from = 0, gain_db = 0;
    std::optional<double> until, stretch_to;
};

struct TrackDef
{
    std::string id, output = "master", path;
    double gain_db = 0, pan = 0;
    Param gain, panParam;
    std::vector<Device> devices;
    std::vector<Send> sends;
    std::vector<Note> notes;
    std::vector<ClipDef> clips;
    bool sounds = true;
};

struct Project
{
    int sampleRate = 48000;
    double from = 0, until = 0;
    std::optional<double> tailDb;
    double tailMax = 0;
    std::vector<TrackDef> tracks;
    std::vector<Device> master;
    std::vector<std::unique_ptr<Curve>> curves;
    std::vector<std::string> alone;
    /** Automated params, by key: "track:<id>:gain_db", "send:<id>", "device:<id>:<param>". */
    std::set<std::string> automated;
};

//==============================================================================
/** The content folder's manifest: which names are named instruments, kits and synth presets. */
struct Manifest
{
    std::vector<std::string> instruments, kits, presetNames;
    json::Value presets;

    void read (const json::Value& m)
    {
        instruments.clear(); kits.clear(); presetNames.clear();
        for (auto& v : m["instruments"].arr) instruments.push_back (v.asString());
        for (auto& v : m["kits"].arr) kits.push_back (v.asString());
        presets = m["presets"];
        for (auto& [k, _] : presets.obj) presetNames.push_back (k);
    }
};

//==============================================================================
struct Reader
{
    const std::map<std::string, DeviceDef>& defs;

    static void onlyKeys (const json::Value& o, const std::string& path, std::initializer_list<const char*> keys)
    {
        if (! o.isObject()) fail (path, "must be an object");
        for (auto& [name, _] : o.obj)
        {
            bool known = false;
            for (auto k : keys) known = known || name == k;
            if (! known)
            {
                std::string list;
                for (auto k : keys) list += (list.empty() ? "" : ", ") + std::string (k);
                fail (path, "unknown field " + name + " (fields: " + list + ")");
            }
        }
    }

    static const json::Value& field (const json::Value& o, const char* key, const std::string& path)
    {
        auto* v = o.find (key);
        if (v == nullptr) fail (path, std::string ("missing ") + key);
        return *v;
    }

    static double number (const json::Value& o, const char* key, const std::string& path, double lo, double hi)
    {
        const auto& v = field (o, key, path);
        if (! v.isNumber()) fail (path + "." + key, "must be a number");
        const double d = v.num;
        if (! std::isfinite (d) || d < lo || d > hi) fail (path + "." + key, fmt (d) + " is out of range " + fmt (lo) + " to " + fmt (hi));
        return d;
    }

    /** A number with a default when it is left out (the TypeScript schema's defaults). */
    static double numberOr (const json::Value& o, const char* key, const std::string& path, double lo, double hi, double dflt)
    {
        return o.has (key) ? number (o, key, path, lo, hi) : dflt;
    }

    static std::string string (const json::Value& o, const char* key, const std::string& path)
    {
        const auto& v = field (o, key, path);
        if (! v.isString() || v.str.empty()) fail (path + "." + key, "must be a non-empty string");
        return v.str;
    }

    static bool boolean (const json::Value& o, const char* key, const std::string& path)
    {
        const auto& v = field (o, key, path);
        if (! v.isBool()) fail (path + "." + key, "must be true or false");
        return v.b;
    }

    /** Checks a param value against its spec and records every number it holds by path. The
        signature copy has every automatable number blanked: what is left is the structure. */
    void check (const Spec& s, const json::Value& v, const std::string& path, const std::string& key, Device& d, json::Value* sig)
    {
        switch (s.kind)
        {
            case Kind::number:
            case Kind::integer:
            {
                if (! v.isNumber()) fail (path, "must be a number");
                const double x = v.num;
                if (! std::isfinite (x) || x < s.min || x > s.max) fail (path, fmt (x) + " is out of range " + fmt (s.min) + " to " + fmt (s.max));
                if (s.kind == Kind::integer && x != std::floor (x)) fail (path, "must be a whole number");
                const bool automatable = s.automatable && s.kind == Kind::number;
                d.numbers[key] = { x, s.min, s.max, automatable, { x, nullptr } };
                if (automatable && sig != nullptr) *sig = json::Value {};
                return;
            }
            case Kind::boolean: if (! v.isBool()) fail (path, "must be true or false"); return;
            case Kind::string:  if (! v.isString() || v.str.empty()) fail (path, "must be a non-empty string"); return;
            case Kind::choice:
            {
                std::string value;
                if (v.isString()) value = v.str;
                else if (v.isNumber() && v.num == std::floor (v.num)) value = std::to_string ((long long) v.num);
                if (std::find (s.choices.begin(), s.choices.end(), value) == s.choices.end())
                {
                    std::string list;
                    for (auto& c : s.choices) list += (list.empty() ? "" : ", ") + c;
                    fail (path, "'" + v.asString() + "' is not one of " + list);
                }
                return;
            }
            case Kind::object:
                checkObject (s.fields, v, path, key + ".", d, sig);
                return;
            case Kind::list:
            {
                if (! v.isArray()) fail (path, "must be a list");
                const int n = (int) v.arr.size();
                if (n < s.minItems || n > s.maxItems) fail (path, "must have " + std::to_string (s.minItems) + " to " + std::to_string (s.maxItems) + " items");
                for (int i = 0; i < n; ++i)
                    checkObject (s.fields, v.arr[(size_t) i], path + "[" + std::to_string (i) + "]", key + "[" + std::to_string (i) + "].", d,
                                 sig != nullptr && sig->isArray() ? &sig->arr[(size_t) i] : nullptr);
                return;
            }
        }
    }

    void checkObject (const std::vector<Spec>& fields, const json::Value& v, const std::string& path, const std::string& prefix, Device& d, json::Value* sig)
    {
        if (! v.isObject()) fail (path, "must be an object");
        for (auto& [name, _] : v.obj)
        {
            if (std::none_of (fields.begin(), fields.end(), [&] (const Spec& s) { return s.key == name; }))
            {
                std::string list;
                for (auto& s : fields) list += (list.empty() ? "" : ", ") + s.key;
                fail (path, "unknown param " + name + " (params: " + list + ")");
            }
        }
        for (auto& s : fields)
        {
            auto* member = v.find (s.key);
            if (member == nullptr)
            {
                if (s.optional) continue;
                fail (path, "missing param " + s.key);
            }
            json::Value* sigMember = nullptr;
            if (sig != nullptr && sig->isObject())
                for (auto& [k, m] : sig->obj) if (k == s.key) sigMember = &m;
            check (s, *member, path + "." + s.key, prefix + s.key, d, sigMember);
        }
    }

    Device device (const json::Value& v, const std::string& path, json::Value* sig)
    {
        onlyKeys (v, path, { "id", "name", "params", "enabled" });
        Device d;
        d.path = path;
        d.id = string (v, "id", path);
        d.name = string (v, "name", path);
        auto def = defs.find (d.name);
        if (def == defs.end())
        {
            std::string names;
            for (auto& [n, _] : defs) names += (names.empty() ? "" : ", ") + n;
            fail (path + ".name", "unknown device " + d.name + " (devices: " + names + ")");
        }
        d.def = &def->second;
        if (v.has ("enabled")) d.enabled = boolean (v, "enabled", path);
        d.params = field (v, "params", path);
        json::Value* sigParams = nullptr;
        if (sig != nullptr)
            for (auto& [k, m] : sig->obj) if (k == "params") sigParams = &m;
        checkObject (d.def->params, d.params, path + ".params", "", d, sigParams);
        return d;
    }

    Note note (const json::Value& v, const std::string& path)
    {
        onlyKeys (v, path, { "start", "length", "pitch", "velocity", "glide" });
        Note n;
        if (v.has ("glide"))
        {
            const auto& g = v["glide"];
            const auto gp = path + ".glide";
            onlyKeys (g, gp, { "pitch", "start", "length" });
            n.glideTo = number (g, "pitch", gp, 0, 127);
            n.glideStart = number (g, "start", gp, 0, 1e7);
            n.glideLength = number (g, "length", gp, 0, 1e7);
        }
        // Live: a note sounding into the loop from before its start (negative start) belongs to
        // the pass before, whose wrap carries it; it is read and never started.
        n.start = number (v, "start", path, -1e7, 1e7);
        n.length = number (v, "length", path, 1e-6, 1e7);
        n.pitch = number (v, "pitch", path, 0, 127);
        const double vel = number (v, "velocity", path, 1, 127);
        if (vel != std::floor (vel)) fail (path + ".velocity", "must be a whole number");
        n.velocity = (int) vel;
        return n;
    }

    ClipDef clip (const json::Value& v, const std::string& path)
    {
        onlyKeys (v, path, { "file", "at", "from", "until", "gain_db", "stretch_to" });
        ClipDef c;
        c.path = path;
        c.file = string (v, "file", path);
        c.at = number (v, "at", path, 0, 1e7);
        c.from = numberOr (v, "from", path, 0, 1e7, 0);
        if (v.has ("until")) c.until = number (v, "until", path, 0, 1e7);
        c.gain_db = numberOr (v, "gain_db", path, -96, 24, 0);
        if (v.has ("stretch_to")) c.stretch_to = number (v, "stretch_to", path, 0.001, 1e7);
        if (c.until && *c.until <= c.from) fail (path + ".until", "must be after from");
        return c;
    }
};

//==============================================================================
/** Reads and checks a project (cf-music's Loader without the file reads, which the graph does
    with the audio the host supplies). Fields the TypeScript schema defaults may be left out. */
struct Loader
{
    std::map<std::string, DeviceDef> defs;
    Project project;
    /** The project with every value a version may change by ramping blanked out. */
    json::Value signature;
    /** Those values, by key (see Project::automated for the key forms; "gate:<track>" too). */
    std::map<std::string, double> values;

    explicit Loader (const Manifest& m) : defs (deviceDefs (m.instruments, m.kits, m.presetNames)) {}

    static json::Value* member (json::Value* o, const char* key)
    {
        if (o == nullptr || ! o->isObject()) return nullptr;
        for (auto& [k, v] : o->obj) if (k == key) return &v;
        return nullptr;
    }

    void load (const json::Value& root)
    {
        Reader r { defs };
        signature = root;
        Reader::onlyKeys (root, "", { "version", "sample_rate", "from", "until", "tail_db", "tail_max_seconds", "alone", "tracks", "master", "automation" });
        if (root.has ("version") && (! root["version"].isNumber() || root["version"].num != 1)) fail ("version", "must be 1");
        if (root.has ("sample_rate"))
        {
            const auto rate = Reader::number (root, "sample_rate", "", 0, 1e6);
            if (rate != 44100 && rate != 48000) fail ("sample_rate", "must be 44100 or 48000");
            project.sampleRate = (int) rate;
        }
        project.from = Reader::numberOr (root, "from", "", 0, 1e6, 0);
        project.until = Reader::number (root, "until", "", 0, 1e6);
        if (project.until <= project.from) fail ("until", "must be after from");
        if (root.has ("tail_db"))
        {
            project.tailDb = Reader::number (root, "tail_db", "", -200, -1e-9);
            project.tailMax = Reader::numberOr (root, "tail_max_seconds", "", 1e-3, 3600, 30);
        }
        else if (root.has ("tail_max_seconds")) fail ("tail_max_seconds", "is only for a render with tail_db");

        const auto& tracks = Reader::field (root, "tracks", "");
        if (! tracks.isArray()) fail ("tracks", "must be a list");
        auto* sigTracks = member (&signature, "tracks");
        std::set<std::string> deviceIds, sendIds;
        for (size_t i = 0; i < tracks.arr.size(); ++i)
        {
            const auto path = "tracks[" + std::to_string (i) + "]";
            const auto& v = tracks.arr[i];
            auto* sigTrack = sigTracks != nullptr && i < sigTracks->arr.size() ? &sigTracks->arr[i] : nullptr;
            Reader::onlyKeys (v, path, { "id", "gain_db", "pan", "output", "devices", "sends", "notes", "clips" });
            TrackDef t;
            t.path = path;
            t.id = Reader::string (v, "id", path);
            for (auto& other : project.tracks)
                if (other.id == t.id) fail (path + ".id", "track id " + t.id + " is used twice");
            t.gain_db = Reader::numberOr (v, "gain_db", path, -120, 24, 0);
            t.pan = Reader::numberOr (v, "pan", path, -1, 1, 0);
            t.gain = { t.gain_db, nullptr };
            t.panParam = { t.pan, nullptr };
            values["track:" + t.id + ":gain_db"] = t.gain_db;
            values["track:" + t.id + ":pan"] = t.pan;
            if (auto* g = member (sigTrack, "gain_db")) *g = {};
            if (auto* g = member (sigTrack, "pan")) *g = {};
            t.output = v.has ("output") ? Reader::string (v, "output", path) : "master";
            static const json::Value emptyList = [] { json::Value l; l.type = json::Value::Type::array; return l; }();
            const auto& devices = v.has ("devices") ? v["devices"] : emptyList;
            if (! devices.isArray()) fail (path + ".devices", "must be a list");
            auto* sigDevices = member (sigTrack, "devices");
            bool effectSeen = false;
            for (size_t k = 0; k < devices.arr.size(); ++k)
            {
                auto* sigDevice = sigDevices != nullptr && k < sigDevices->arr.size() ? &sigDevices->arr[k] : nullptr;
                auto d = r.device (devices.arr[k], path + ".devices[" + std::to_string (k) + "]", sigDevice);
                if (! deviceIds.insert (d.id).second) fail (d.path + ".id", "device id " + d.id + " is used twice");
                if (d.def->instrument() && effectSeen) fail (d.path, d.name + " is an instrument after an effect: instruments come first on a track");
                effectSeen = effectSeen || ! d.def->instrument();
                for (auto& [key, n] : d.numbers) if (n.automatable) values["device:" + d.id + ":" + key] = n.value;
                t.devices.push_back (std::move (d));
            }
            const auto& sends = v.has ("sends") ? v["sends"] : emptyList;
            if (! sends.isArray()) fail (path + ".sends", "must be a list");
            auto* sigSends = member (sigTrack, "sends");
            for (size_t k = 0; k < sends.arr.size(); ++k)
            {
                const auto sp = path + ".sends[" + std::to_string (k) + "]";
                Reader::onlyKeys (sends.arr[k], sp, { "id", "to", "level_db", "before_gain" });
                Send s;
                s.path = sp;
                s.id = Reader::string (sends.arr[k], "id", sp);
                if (! sendIds.insert (s.id).second) fail (sp + ".id", "send id " + s.id + " is used twice");
                s.to = Reader::string (sends.arr[k], "to", sp);
                s.level_db = Reader::number (sends.arr[k], "level_db", sp, -120, 6);
                s.before_gain = sends.arr[k].has ("before_gain") ? Reader::boolean (sends.arr[k], "before_gain", sp) : false;
                s.level = { s.level_db, nullptr };
                values["send:" + s.id] = s.level_db;
                if (sigSends != nullptr && k < sigSends->arr.size())
                    if (auto* l = member (&sigSends->arr[k], "level_db")) *l = {};
                t.sends.push_back (s);
            }
            const auto& notes = v.has ("notes") ? v["notes"] : emptyList;
            if (! notes.isArray()) fail (path + ".notes", "must be a list");
            for (size_t k = 0; k < notes.arr.size(); ++k)
                t.notes.push_back (r.note (notes.arr[k], path + ".notes[" + std::to_string (k) + "]"));
            const auto& clips = v.has ("clips") ? v["clips"] : emptyList;
            if (! clips.isArray()) fail (path + ".clips", "must be a list");
            for (size_t k = 0; k < clips.arr.size(); ++k)
                t.clips.push_back (r.clip (clips.arr[k], path + ".clips[" + std::to_string (k) + "]"));
            project.tracks.push_back (std::move (t));
        }

        if (root.has ("master"))
        {
            const auto& m = root["master"];
            Reader::onlyKeys (m, "master", { "devices" });
            const auto& devices = Reader::field (m, "devices", "master");
            if (! devices.isArray()) fail ("master.devices", "must be a list");
            auto* sigDevices = member (member (&signature, "master"), "devices");
            for (size_t k = 0; k < devices.arr.size(); ++k)
            {
                auto* sigDevice = sigDevices != nullptr && k < sigDevices->arr.size() ? &sigDevices->arr[k] : nullptr;
                auto d = r.device (devices.arr[k], "master.devices[" + std::to_string (k) + "]", sigDevice);
                if (! deviceIds.insert (d.id).second) fail (d.path + ".id", "device id " + d.id + " is used twice");
                if (d.def->instrument()) fail (d.path, d.name + " is an instrument: the master takes effects only");
                for (auto& [key, n] : d.numbers) if (n.automatable) values["device:" + d.id + ":" + key] = n.value;
                project.master.push_back (std::move (d));
            }
        }

        // alone: which tracks' own notes and clips sound. Live plays every track's sources
        // through a gate (1 or 0), so a change of alone is a level change, not a new graph.
        if (root.has ("alone"))
        {
            const auto& alone = root["alone"];
            if (! alone.isArray()) fail ("alone", "must be a list of track ids");
            for (size_t i = 0; i < alone.arr.size(); ++i)
            {
                const auto id = alone.arr[i].asString();
                if (track (id) == nullptr) fail ("alone[" + std::to_string (i) + "]", "no track " + id);
                project.alone.push_back (id);
            }
            for (auto& t : project.tracks)
                t.sounds = std::find (project.alone.begin(), project.alone.end(), t.id) != project.alone.end();
        }
        if (auto* a = member (&signature, "alone")) *a = {};
        for (auto& t : project.tracks) values["gate:" + t.id] = t.sounds ? 1.0 : 0.0;

        routing();
        if (root.has ("automation")) automation (root["automation"]);
    }

    TrackDef* track (const std::string& id)
    {
        for (auto& t : project.tracks) if (t.id == id) return &t;
        return nullptr;
    }

    void routing()
    {
        for (auto& t : project.tracks)
        {
            if (t.output != "master")
            {
                if (t.output == t.id) fail (t.path + ".output", "a track cannot output to itself");
                if (track (t.output) == nullptr) fail (t.path + ".output", "no track " + t.output + " (master or a track id)");
            }
            for (auto& s : t.sends)
            {
                if (s.to == t.id) fail (s.path + ".to", "a track cannot send to itself");
                if (track (s.to) != nullptr) continue;
                const Device* d = nullptr;
                for (auto& other : project.tracks)
                    for (auto& dv : other.devices)
                        if (dv.id == s.to) { d = &dv; s.keyTrack = other.id; }
                for (auto& dv : project.master)
                    if (dv.id == s.to) { d = &dv; s.keyTrack.clear(); }
                if (d == nullptr) fail (s.path + ".to", "no track or device " + s.to);
                if (d->def->kind != DeviceKind::compressor) fail (s.path + ".to", d->name + " " + s.to + " has no key input (a compressor has)");
                if (s.keyTrack == t.id) fail (s.path + ".to", "a track cannot key a compressor of its own");
                s.keyDevice = s.to;
            }
            bool instrument = false;
            for (auto& d : t.devices) instrument = instrument || (d.def->instrument() && d.enabled);
            if (t.sounds && ! t.notes.empty() && ! instrument)
                fail (t.path + ".notes", "the track has notes but no instrument to play them");
        }
        std::map<std::string, int> state;
        std::function<void (TrackDef&, std::string)> visit = [&] (TrackDef& t, std::string chain)
        {
            auto& s = state[t.id];
            if (s == 2) return;
            if (s == 1) fail (t.path, "routing loops back: " + chain);
            s = 1;
            if (t.output != "master") visit (*track (t.output), chain + " -> " + t.output);
            for (auto& send : t.sends)
            {
                const auto& to = send.keyDevice.empty() ? send.to : send.keyTrack;
                if (! to.empty()) visit (*track (to), chain + " -> " + to);
            }
            s = 2;
        };
        for (auto& t : project.tracks) visit (t, t.id);
        std::map<std::string, int> bus;
        for (auto& t : project.tracks)
            for (auto& s : t.sends)
            {
                const auto& to = s.keyDevice.empty() ? s.to : s.keyTrack;
                if (to.empty()) continue;
                if (! bus.count (to)) { const int b = (int) bus.size(); bus[to] = b; }
                s.bus = bus[to];
            }
    }

    void automation (const json::Value& list)
    {
        if (! list.isArray()) fail ("automation", "must be a list");
        std::set<std::string> seen;
        for (size_t i = 0; i < list.arr.size(); ++i)
        {
            const auto path = "automation[" + std::to_string (i) + "]";
            const auto& a = list.arr[i];
            Reader::onlyKeys (a, path, { "target", "points" });
            const auto& target = Reader::field (a, "target", path);
            Reader::onlyKeys (target, path + ".target", { "track", "send", "device", "param" });
            const auto param = Reader::string (target, "param", path + ".target");
            Param* p = nullptr;
            double lo = 0, hi = 0;
            std::string key;
            if (target.has ("track"))
            {
                const auto id = target["track"].asString();
                auto* t = track (id);
                if (t == nullptr) fail (path + ".target.track", "no track " + id);
                if (param == "gain_db") { p = &t->gain; lo = -120; hi = 24; }
                else if (param == "pan") { p = &t->panParam; lo = -1; hi = 1; }
                else fail (path + ".target.param", "a track's automatable params are gain_db and pan");
                key = "track:" + id + ":" + param;
            }
            else if (target.has ("send"))
            {
                const auto id = target["send"].asString();
                for (auto& t : project.tracks) for (auto& s : t.sends) if (s.id == id) p = &s.level;
                if (p == nullptr) fail (path + ".target.send", "no send " + id);
                if (param != "level_db") fail (path + ".target.param", "a send's automatable param is level_db");
                lo = -120; hi = 6;
                key = "send:" + id;
            }
            else if (target.has ("device"))
            {
                const auto id = target["device"].asString();
                Device* d = nullptr;
                for (auto& t : project.tracks) for (auto& dv : t.devices) if (dv.id == id) d = &dv;
                for (auto& dv : project.master) if (dv.id == id) d = &dv;
                if (d == nullptr) fail (path + ".target.device", "no device " + id);
                auto it = d->numbers.find (param);
                if (it == d->numbers.end() || ! it->second.automatable)
                {
                    std::string names;
                    for (auto& [k, n] : d->numbers) if (n.automatable) names += (names.empty() ? "" : ", ") + k;
                    fail (path + ".target.param", d->name + " has no automatable param " + param + " (automatable: " + names + ")");
                }
                p = &it->second.param;
                lo = it->second.min; hi = it->second.max;
                key = "device:" + id + ":" + param;
            }
            else fail (path + ".target", "needs track, send or device");
            if (! seen.insert (key).second) fail (path + ".target", "this param is automated twice");

            const auto& points = Reader::field (a, "points", path);
            if (! points.isArray() || points.arr.empty()) fail (path + ".points", "must be a list of one or more points");
            auto curve = std::make_unique<Curve>();
            for (size_t k = 0; k < points.arr.size(); ++k)
            {
                const auto pp = path + ".points[" + std::to_string (k) + "]";
                Reader::onlyKeys (points.arr[k], pp, { "time", "value", "curve" });
                CurvePoint cp;
                cp.time = Reader::number (points.arr[k], "time", pp, 0, 1e7);
                cp.value = Reader::number (points.arr[k], "value", pp, lo, hi);
                const auto shape = Reader::string (points.arr[k], "curve", pp);
                if (shape == "hold") cp.shape = CurveShape::hold;
                else if (shape == "linear") cp.shape = CurveShape::linear;
                else if (shape == "smooth") cp.shape = CurveShape::smooth;
                else fail (pp + ".curve", "'" + shape + "' is not one of hold, linear, smooth");
                if (! curve->points.empty() && cp.time < curve->points.back().time) fail (pp + ".time", "points must be in time order");
                curve->points.push_back (cp);
            }
            p->curve = curve.get();
            project.curves.push_back (std::move (curve));
            project.automated.insert (key);
        }
    }
};
}
