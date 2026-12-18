// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
// The live player: versions in from the control thread, graphs swapped in at bar lines on the
// audio thread, lock-free between the two.
#pragma once

#include "graph.h"

#include <atomic>
#include <memory>

namespace cflive
{
/** Single-producer single-consumer ring of pointers. */
template <typename T, size_t N>
struct Spsc
{
    std::array<T, N> items {};
    std::atomic<size_t> head { 0 }, tail { 0 };

    bool push (T v)
    {
        const auto t = tail.load (std::memory_order_relaxed);
        const auto next = (t + 1) % N;
        if (next == head.load (std::memory_order_acquire)) return false;
        items[t] = v;
        tail.store (next, std::memory_order_release);
        return true;
    }

    bool pop (T& v)
    {
        const auto h = head.load (std::memory_order_relaxed);
        if (h == tail.load (std::memory_order_acquire)) return false;
        v = items[h];
        head.store ((h + 1) % N, std::memory_order_release);
        return true;
    }
};

/** A version as read: the checked project and what tells one version's shape from another's. */
struct Version
{
    Manifest manifest;  // the content manifest, with the feed's own synth presets over it
    std::unique_ptr<Loader> loader;
    int64_t revision = 0;
    double loopSeconds = 0;
    std::vector<double> bars;
    std::string signature;
};

struct Command
{
    enum Type { none, graph, restart, params, stop } type = none;
    Graph* g = nullptr;
    ParamUpdate* update = nullptr;
    double seconds = 0;
};

struct Garbage
{
    Graph* g = nullptr;
    ParamUpdate* update = nullptr;
};

class Engine
{
public:
    Engine (double sampleRate, int maxBlock);
    ~Engine();

    // Control thread.
    void setManifest (const json::Value& m) { assets.manifest.read (m); }
    void prepare (std::string_view feed);
    std::string missing();
    void addInstrument (const std::string& name, std::string_view zonesJson);
    int addZone (const std::string& name, int zone, const float* l, const float* r, int64_t frames, double rate);
    int addMedia (const std::string& id, const float* l, const float* r, int64_t frames, double rate);
    void dropUnused();
    /** The committed version waits for audio and no newer one is prepared (whose commit will
        bring the audio in anyway). */
    bool needsCommit() const { return latestIncomplete && ! prepared; }
    int commit();
    void start();
    void stop (double seconds);
    void collect();

    // Audio thread.
    void render (float* L, float* R, int frames);

    std::atomic<int64_t> playingRev { -1 }, pendingRev { -1 };
    std::atomic<double> position { 0 };
    std::atomic<int> outLatency { 0 };
    std::atomic<bool> isPlaying { false };

    const double sr;

private:
    Assets assets;
    std::shared_ptr<Version> prepared, committed;
    uint64_t serials = 0;
    uint64_t latestSerial = 0;
    Graph* latestGraph = nullptr;  // the last graph handed over (only its param map is read here)
    bool latestIncomplete = false;
    bool controlPlaying = false;
    std::vector<std::unique_ptr<Graph>> live;  // every graph not yet collected, owned here

    Spsc<Command, 64> inbox;
    Spsc<Garbage, 512> outbox;

    std::unique_ptr<Graph> build (const Version& v);
    void send (Command c);
    std::shared_ptr<Version> read (std::string_view feed);

    // Audio-thread state.
    struct Slot
    {
        Graph* g = nullptr;
        int64_t begin = 0;      // output sample at which it starts rendering
        float fade = 1, step = 0;
        int64_t fadeLeft = 0;
        bool retireAfterFade = false;
        int64_t drainFrom = -1; // output sample at which it began draining
        int64_t quiet = 0;      // samples of silence since it went idle
    };
    static constexpr int maxSlots = 8;
    std::array<Slot, maxSlots> slots {};
    int activeSlot = -1;        // the graph the output follows
    int scheduledSlot = -1;     // the next one: renders from begin, takes over at switchAt
    int64_t switchAt = 0;
    Graph* ready = nullptr;     // committed while stopped
    Graph* waiting = nullptr;   // arrived while a scheduled graph was already rendering
    int64_t O = 0;              // output samples rendered
    bool audioPlaying = false;
    std::array<ParamUpdate*, 32> inflight {};
    std::array<float, blockSize> tmpL {}, tmpR {};

    int freeSlot();
    void retire (Graph* g);
    void retireSlot (int s);
    void fadeOut (int s, int64_t samples);
    void schedule (Graph* g);
    void apply (ParamUpdate* u);
    void handle (const Command& c);
    void publish();
};
}
