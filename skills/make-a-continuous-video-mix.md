---
name: make-a-continuous-video-mix
description: Make a continuous video mix with cuttingfloor - a playlist of songs on a theme (a genre, an era, a holiday, a mood) and their music videos turned into one long set with no stops, the songs beatmatched into each other like a DJ set and the videos dissolving into each other at the same moments, ordered so the tempo climbs and eases gently, each song playing its best part before the next takes over, with a small credit for each song and chapters, ready to put on a screen at a party. Use when someone asks for a party playlist video, a DJ-style or blended mix of music videos, a megamix, a "mixtape" of videos, or songs that "flow into each other" with no gaps.
version: 6
type: playbook
source: system
author: Ken Wiltshire
related: beatmatching:prerequisite, footage-research:prerequisite, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite, music-auditioning:related, mix-alignment:related
---

# Make a continuous video mix

A video mix is a DJ set you can watch. Nothing stops: each song hands over to the next on the beat, and the picture hands over with it, so the room never hears a gap or sees a black frame. What makes it a set rather than a list is the order and the handovers: the tempo moves in small steps, the energy has a shape across the whole thing, and every song gets to its best moment before it leaves. Blending two songs is its own skill (beatmatching); this adds what a whole set needs.

## When to use
- A theme or a list of songs and a request for one long blended video: for a party, a screen in a shop or a bar, a stream, a holiday get-together.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The songs as files: the user's own, or official videos the assistant downloads in its own code execution where it has one (footage-research). `media.import` takes a file, not a video site's page; without code execution, the user downloads them and sends them (`media.upload`).

## Steps
1. The assistant should settle the length and the count with the user's numbers, or take about 30 to 45 minutes and 10 to 14 songs. It gathers a pool about twice the set: the official video of each song, full length, the best resolution offered, with its artist and title kept with it.
2. The assistant should measure every song in the pool at once (beatmatching step 1: stems, beats, levels, key) and read each one's shape: where the song proper starts after any skit or spoken intro, where its hooks are, how it ends (an instrumental outro, a fade, a dead stop on a downbeat) and how it starts (beat-only bars, or vocals on the first beat).
3. The assistant should choose and order the set: neighbours within about 12% in tempo (half and double time count), the felt tempo rising in small steps and easing near the end (a 150 BPM trap song felt in half time is an easing, not a climb), the energy shaped across the set (an inviting start, a climb, the biggest songs about two-thirds in, a breather, a strong last song). Songs whose start or end leave no room to blend are swapped for others from the pool. Artists and eras are spread out, and sung hooks next to each other fit in key.
4. The assistant should trim each song to its best two and a half to four minutes, enough for the length the user asked for: a repeated verse or a third chorus comes out at phrase boundaries, cut downbeat to downbeat so the song itself never skips. Every song plays at least one full hook before it hands over.
5. The assistant should blend each pair (beatmatching), on a 60 fps sequence the shape of the screen it will play on: out after the outgoing song's last hook, into the incoming song's opening bars.
6. The assistant should hand the picture over with the music: the incoming video on the track above, its opacity rising across the overlap and reaching full on the bass swap or the drop, so what you see changes when what you hear changes. Every video is fitted the same way (the whole picture with black at the sides, or all cropped to fill), never stretched. A small, plain credit, "Artist — Title", sits in a lower corner for about six seconds once each song has taken over.
7. The assistant should open the set on the first song's first downbeat with the picture coming up from black, nothing before it, and end it on the last song's own ending, with the picture going to black as the sound finishes. Over the last 15 to 20 seconds of that song, with its video dimmed behind it, a tracklist scrolls up: every song in order as "Artist — Title (year)", in the same plain style as the credits, so the room can see what played without the music stopping. There is no silence and no black frame anywhere between (`media.analyze` `silence` on the timeline finds a gap).
8. The assistant should keep DJ moments to one or two, where they earn it, never on every change: an earlier song's hook brought back for a few bars over a later one, or a hard cut onto a drop after a build. A first set can be plain blends.
9. The assistant should build the set as one batch of edits from its own code (edit.batch with references), since a set is hundreds of edits, and keep the plan (songs, cut points, tempos, placements) as data it can rerun when one song changes.
10. The assistant should have the user hear the changes first: each one exported as a short range (beatmatching step 9), then the whole set, which takes a while to export. It gives the chapters (each song's start time, artist and title) with the finished video, for a description or a player.

## Decision table
| Situation | The assistant should |
|---|---|
| The user names the songs | Order them by tempo and energy; tell them which pairs can't beatmatch and how those change instead |
| The user gives a DJ's recorded mix to follow | Read its order, versions, speeds and changes with mix-alignment and rebuild those instead of choosing your own: each song enters, takes over and leaves where it does in the mix, cut as short as the DJ cut it |
| A song's only video is a live or TV performance | Use it if it plays the whole song cleanly; drop it if it talks over the start or cuts off the end |
| A song's video (its own or a stand-in) is shorter than the stretch it plays under | Start it earlier, or play a stand-in a little slower to cover the stretch; never let a picture run out into black during a blend |
| The outgoing video fades to black, or cuts through black, a second or two before the picture hands over | Bring the incoming picture in as the old one starts to darken, on a track above both, and end it on the frame where the incoming clip below shows the same moment; the pictures are placed by the music, so only a black-frame check over every blend finds these |
| Videos of different shapes (old 4:3 and new 16:9) | Fit them all the same way; black at the sides is fine and honest |
| Two songs far apart in tempo that both must be in | Put a song between them that bridges, or make that change short on a downbeat |
| A video opens with a skit or dialogue | Start after it, on the song's first downbeat; the skit may open the whole set if it is the first song |
| Loudness differs a lot | Match each song to the quietest, then a limiter on the master |
| The set is going on YouTube or another site with rights matching | Tell the user before building that a label's official video can block the whole set, not just claim it; if they want it public, they upload each candidate privately first and the set is built from the songs that don't block |

## Required behavior
- No silence and no black frame between the first song and the last.
- Every change is beatmatched, or, where the tempos can't meet, a deliberate short change on a downbeat.
- Picture and sound change together.
- Each song is credited, a tracklist scrolls over the last song, and the chapters come with the video.
- The user hears the changes before the whole set is exported.
