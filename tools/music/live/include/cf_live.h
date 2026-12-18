// SPDX-License-Identifier: AGPL-3.0-only OR MIT
// Copyright (c) 2026 Ken Wiltshire
/* cf-live: plays a cuttingfloor score live, in a loop, sounding as cf-music renders it.
 *
 * Two threads: a control thread (every call but render) and the audio thread (render). They
 * share nothing but lock-free queues: render never allocates, locks, waits or throws. In an
 * AudioWorklet both are the worklet's one thread; the calls still keep the heavy work (parsing,
 * building a version's graph, freeing an old one) out of render.
 *
 * A version is a feed body (see README.md): the render project for the loop, the loop's length
 * and its bar lines. prepare() reads and checks one; commit() hands it to the player, which takes
 * it at the next bar line (a structural change) or ramps the changed values over 20 ms (a change
 * of levels and device params only), deciding which by comparing it with the version before.
 * Content (instruments' zones) and media (clips, sampler files) come from the host; a part whose
 * audio has not arrived stays silent, and joins at the bar line after the commit that follows it.
 */
#ifndef CF_LIVE_H
#define CF_LIVE_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct cf_live cf_live;

/* The output rate, and the longest block render() is called with (render takes any length). */
cf_live* cf_live_create (double sample_rate, int max_block);
void cf_live_destroy (cf_live*);

/* The content folder's manifest.json (named instruments, kits, synth presets). A default made
   from packages/schema/src/device-content.json is built in; 0, or -1 with the reason in err. */
int cf_live_set_manifest (cf_live*, const char* json, size_t len, char* err, size_t err_len);

/* Reads and checks a version (UTF-8 JSON): 0, or -1 with the reason (and its path) in err. */
int cf_live_prepare (cf_live*, const char* feed_json, size_t len, char* err, size_t err_len);

/* What the prepared (else the committed) version needs that has not been given, as JSON:
   {"instruments":{"<name>":null | [zone indices]}, "media":["<id>", ...]}. null: the
   instrument's zones.json itself. Returns the length written (truncated to out_len - 1), or the
   length needed when out is NULL. */
size_t cf_live_missing (cf_live*, char* out, size_t out_len);

/* An instrument's zones.json; its zones' audio follows with cf_live_add_zone. 0 or -1. */
int cf_live_add_instrument (cf_live*, const char* name, const char* zones_json, size_t len, char* err, size_t err_len);

/* One zone's audio, by its index in zones.json: planar float PCM (right NULL for mono) at its
   own rate (played through cf-music's Hermite reader at the pitch ratio, as cf-music plays the
   48 kHz content). Copied. Returns 1 when the committed version was waiting for audio (commit
   again to bring it in), 0 when not, -1 on a bad call. */
int cf_live_add_zone (cf_live*, const char* name, int zone, const float* left, const float* right, int frames, double rate);

/* A media item (a clip's or a sampler's "file"): planar float PCM at its own rate. Copied.
   Returns as cf_live_add_zone. */
int cf_live_add_media (cf_live*, const char* id, const float* left, const float* right, int frames, double rate);

/* Forgets content and media no live or prepared version uses. */
void cf_live_drop_unused (cf_live*);

/* Hands the prepared version to the player (or, with nothing newly prepared, rebuilds the
   committed one when it was waiting for audio). 0: a new graph, taken at the next bar line;
   1: values only, ramped in; 2: nothing changed; -1 with the reason in err. */
int cf_live_commit (cf_live*, char* err, size_t err_len);

/* Audio thread. Adds nothing, writes L and R (silence when stopped). */
void cf_live_render (cf_live*, float* left, float* right, int frames);

/* Plays the committed version from the loop's start (fading out whatever plays, over 10 ms). */
int cf_live_start (cf_live*, char* err, size_t err_len);
/* Fades everything out over fade_seconds and stops. */
void cf_live_stop (cf_live*, double fade_seconds);

/* Frees what the audio thread has let go of. Call now and then from the control thread (every
   other control call does it too). */
void cf_live_collect (cf_live*);

/* Playing and pending revisions (-1: none), the output's position in the loop (seconds), the
   output latency (samples; the output is that much behind the graph), and 1 while playing. */
void cf_live_status (cf_live*, int64_t* playing_rev, int64_t* pending_rev, double* position, int* latency, int* playing);

#ifdef __cplusplus
}
#endif

#endif
