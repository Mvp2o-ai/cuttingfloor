---
name: beatmatching
description: Beatmatching with cuttingfloor - blending one song into the next the way a DJ does, with no gap and no clash - both songs brought to one tempo by a gentle speed ramp with pitch kept, the incoming song's downbeat laid on the outgoing song's downbeat at a phrase boundary, the bass swapped on a downbeat, then the new song eased back to its own tempo. Use when songs (or music videos) must run into each other without stopping - a DJ mix, a continuous party playlist, a megamix, a workout or dance set - or when someone says "mix these songs", "blend them like a DJ", "no gaps between songs", "match the tempo" or "beatmatch".
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: music-auditioning:related, scoring-to-picture:related
---

# Beatmatching

A blend works when, for the length of the overlap, the two songs feel like one: the same tempo, their kicks landing together, their phrases turning over together, and only one bass line and one voice in front at a time. A crossfade without that is two songs arguing. Everything here is arithmetic on facts the tools give; the ear is the final check, and the assistant cannot hear, so it says so and offers each change as a short clip for the user to listen to.

## When to use
- Two or more songs must play back to back with no stop between them, in sound or in sound and picture.

## Prerequisites
- The cuttingfloor MCP server is connected and the songs are imported (`media.import` takes a file, not a video site's page: the user's own files, or files the assistant downloads in its own code execution where it has one).
- The assistant has code execution or a careful hand for arithmetic: every placement below is computed, not eyeballed.

## Steps
1. The assistant should get each song's facts: `create.stems` with `vocals` and `no_vocals`; `media.analyze` `beats` on the `no_vocals` stem (drums without the voice track cleanly); `loudness` with `every_seconds` (about 1 s) on both stems; and `key` on the song where sung parts will overlap. A transcript cannot follow rap over a beat, so the two level maps are what show where the intro, verses, hooks and outro are: voice loud means vocals, instrumental alone means a place to blend.
2. The assistant should fit each song's beat grid rather than trust single beats: the tracker's beat times sit on steps of about 23 ms and wobble by tens of milliseconds, so it fits a straight line, time = start + n × period, through the 50 to 150 beats around each place it will blend (more beats, finer grid), and takes the downbeat as the beat of the four that most of `downbeat_seconds` falls on. The tempo it uses is the fitted one, and half or double time counts as the same tempo (a song read at 154 can be mixed as 77). The fit's leftover over the whole song says whether it can be gridded at all: programmed beats land within about 20 ms rms; a live band or a drifting record shows 100 ms or more and gets only short changes, fitted over the overlap's own bars.
3. The assistant should choose where each change happens, on phrase boundaries (every 8 or 16 bars from a downbeat): out of the outgoing song after its last hook, into the incoming song's intro or first beat-only bars, so the two vocals barely meet. A song that stops dead on a downbeat is an exit in itself: lay the incoming song's first big downbeat (its drop) on that stop.
4. The assistant should bring both songs to a meeting tempo, the middle of the two (√(a·b)), so each moves only half the gap. Up to about ±6% each sounds natural with pitch kept (a DJ's pitch fader is ±8%). Wider than that, it does not beatmatch: it reorders the songs, or makes the change short and on a downbeat (the outgoing song echoes or cuts out on the one as the incoming song starts), or blends over a beatless intro.
5. The assistant should cut each song into pieces at downbeats, each with a constant speed or a straight ramp (`clip.set_speed` `rate` or a two-point `curve`, pitch kept by default): native, then an 8-bar ramp to the meeting tempo, then the overlap at it; the incoming song runs the overlap at it, then an 8-bar ramp back to its own tempo. A ramp from rate r0 to r1 over a stretch of source s plays for 2s / (r0 + r1); in a constant piece, source second x plays at start + (x − source_in) / rate. So every beat's place on the timeline is exact.
6. The assistant should place the incoming piece so its downbeat lands on the outgoing song's downbeat. Positions and source in-points snap to the sequence's frames, so it uses a 60 fps sequence (any place lands within about 8 ms) and picks the in-point and start whose rounding puts the two downbeats closest; it notes the error it computed.
7. The assistant should make the overlap one song at a time in the low end: split each song at a downbeat in the overlap (the swap) and put `highpass` (about 250 Hz) on the incoming piece before the swap and on the outgoing piece after it, so the bass changes hands on the one. Fades are `audio.set_gain` keyframes in dB: the incoming song comes up from about −12 dB to full by the swap, the outgoing song goes out over the 2 bars after it.
8. The assistant should level the songs: integrated loudness of each (`media.analyze` `loudness`), a gain on each song's pieces to match the quietest, and a limiter on the master (`audio.set_master` `limit_db` −1).
9. The assistant should check each change before the whole: export a range from 8 bars before to 8 bars after it with `mp4_h264_fast` and give it to the user to hear, with the computed placement error. Beat analysis reads imported media, not a timeline, and assumes one tempo per file, so it cannot prove a blend; the user's ears do.

## Decision table
| Situation | The assistant should |
|---|---|
| Tempos within about 2% | Move only the outgoing song; the incoming one plays at its own speed |
| Tempos 2 to 12% apart | Meet in the middle, each ramping over 8 bars |
| Tempos further apart, or one song read at half the other | Use half or double time if it feels right; otherwise reorder, or a short change on a downbeat |
| Vocals run to the very end, or start on the first beat | Short overlap (2 to 4 bars) placed in the gap between lines; never two voices for long |
| A live recording that drifts | Fit the grid only over the overlap's own bars and keep the overlap short |
| Sung hooks in clashing keys | Blend where only one of them sings, or choose a neighbour whose key fits |

## Required behavior
- Every overlap starts on a downbeat of both songs, at a phrase boundary, at one shared tempo.
- Tempo changes are ramps over bars, never a jump in the middle of a song.
- Only one bass line plays at a time; the swap is on a downbeat.
- The assistant reports each change's place and computed error, and that it has not heard the result.
