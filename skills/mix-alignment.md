---
name: mix-alignment
description: Mix alignment with cuttingfloor - reading a recorded DJ mix against its songs to find, for every song, where it plays in the mix, from which point in the song, at what speed and pitch, and where each change starts, takes over and ends, so the set can be rebuilt or studied change by change. Use when someone gives a DJ mix, a radio mix or a megamix and asks to "do it like this", "follow the same blends", "copy his transitions", "make a video version of this mix", or to find where each song in a mix starts and how it was mixed.
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: beatmatching:extends, make-a-continuous-video-mix:related
---

# Mix alignment

A recorded mix is a map you can read back: every song in it is the song's own recording, cut somewhere, played at some speed, laid over its neighbours for a while. Line each song up against the mix and the DJ's whole set falls out as numbers: where each song comes in and from which bar, how fast it runs, where it takes over, how long the outgoing one hangs on, where the DJ skipped or went back. A tracklist's times are only where each song takes over, give or take; the alignment says the rest. The assistant cannot hear the mix, so it reads it with the tools and says what it measured and what it could not place.

## When to use
- A DJ mix (a file, or a video the assistant downloads in its own code execution) and a request to rebuild it, follow its changes, or know how it was put together.

## Prerequisites
- The cuttingfloor MCP server is connected; the mix and each song are imported whole (`media.import` takes a file, not a video site's page).
- The tracklist with times where there is one (a video description, the DJ's notes); without one, the songs in order.
- Code execution or a careful hand: every number below is computed from tool results.

## Steps
1. The assistant should find each song's speed in the mix by trying speeds: a timeline holding an 8 s slice from the middle of the song, at speeds from 0.94 to 1.06 in steps of 0.005 (`clip.set_speed`, `preserve_pitch` false), each correlated (`media.correlate`) against a stretch of the mix where the tracklist says the song plays alone; then steps of 0.001 around the strongest. A sound only matches itself at the right speed and pitch, so the strength peaks sharply there. DJs ride the pitch fader, so 1 to 4% fast is common and exactly 1 is the exception. Beats on the mix cannot give this: the tracker assumes one tempo per file and forces one grid over the whole mix.
2. The assistant should find out whether pitch moved with the speed: the slice at the found speed once more with `preserve_pitch` true. A turntable or a deck without key lock moves pitch with speed, and then only the `preserve_pitch` false copy correlates clearly; with key lock it is the other way round. The rebuild plays the songs the same way.
3. The assistant should place each song: a timeline holding the whole song at its speed (`clip.set_speed`, pitch as found), and `media.correlate` of 8 s slices of it (b, a range of that timeline) against a stretch of the mix (a) about 40 s long around where the tracklist puts it, with `max_offset_seconds` kept within that stretch so each slice overlaps it fully (a slice hanging off the edge scores a false peak). A real match has `strength` clearly above `next_best`. A slice from a repeated part (a chorus, a looped beat) matches every repeat equally, so the place is the one that agrees with the other slices' line, not a single winner. Two slices far apart give the line the song follows, mix time = start + source time / speed; more slices refine the speed.
4. The assistant should find each change's three moments by sliding slices outward from where each song plays alone: entry (the incoming song's earliest slice that still matches, quiet under the outgoing one), takeover (where the incoming song's strength passes the outgoing one's, usually close to the tracklist time) and exit (the outgoing song's last slice that matches). Under its neighbour a song's strength falls but stays above `next_best`; a song in the same key as its neighbour can seem to linger, so trust the exit only as far as about 30 s past the takeover. These are good to a few seconds; the beat grids (beatmatching) set the exact bars.
5. The assistant should check each song along its whole stretch: a slice that stops matching while the song is still playing is a DJ move, a skipped verse, a repeated phrase, a cut back to the intro. Its new place comes from correlating that slice against the whole song.
6. The assistant should write the plan as data: per song its source version, speed, pitch, the source second at entry and at exit and any jumps; per change entry, takeover and exit in mix time with the source second of each side at the takeover. The rebuild follows it with beatmatching (both songs held to one tempo through the overlap, beats locked with each song's own grid, the bass handed over on the takeover downbeat) and, for a video set, make-a-continuous-video-mix for the picture, credits and chapters.

## Decision table
| Situation | The assistant should |
|---|---|
| No slice of a song matches anywhere near its place | First try speeds with the pitch moved (step 1): a record played 4% fast with its pitch raised matches nothing at its own pitch and looks exactly like a wrong version. Only if no speed matches, the DJ played another version (a remix, the album or radio edit, a soundtrack cut): find the version whose slices match; for a video set the picture may come from the song's own video |
| A stretch matches none of the listed songs | An unlisted song: identify it from its words (`media.analyze` `transcript` on that range) and a lyric search, or leave it out and join its neighbours with one deliberate change, and say so |
| The mix's file runs on in silence after the last song | The set ends at the last sound (`media.analyze` `silence`) |
| A neighbouring song outscores the right one with its source second standing still | A held chord or a loop matches anything in the key: compare only the songs either side of the tracklist's place, and trust a match whose source second moves on with the mix |
| Several songs in one key, their slices all score high | Trust only matches clearly above `next_best` and the line of earlier and later slices, not single scores |
| The song's only upload is a still picture (an album cover) | Align its audio all the same; the picture comes from the song's own video or the nearest real one (same artist and era) |
| Speeds of neighbours differ by more than 1% | Expected: the DJ rode the pitch through the overlap; hold both to one tempo there (beatmatching) and each to its own speed elsewhere |

## Required behavior
- Every song's place and speed come from correlation and beat grids, never from the tracklist times alone.
- Speed and pitch are measured, never assumed to be 1 or kept.
- Each song's source version is the one that matches the mix.
- The assistant reports what it could not place (an unlisted song, a stretch nothing matched) and what it did instead.
