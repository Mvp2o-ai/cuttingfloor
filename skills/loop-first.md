---
name: loop-first
description: Loop-first music production with cuttingfloor's score tools - the core of the music (a beat, a bass line, a chord loop) playing live in the studio early, so the user hears it from the start, then layers added one at a time as they react, and a file rendered only when they ask. Use when someone asks to make music, a beat, a groove, a loop or a song, or to build music with them turn by turn.
version: 1
type: playbook
source: system
author: Ken Wiltshire
related: scoring-to-picture:related, piano-roll:related
---

# Loop first

Music is judged by listening, so the user hears it from the first minute: a core loop plays live, and the track grows on top of it, one layer at a time.

## When to use
- Music made with the user, turn by turn.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The feel agreed with the user, in their words.

## Steps
1. The assistant should build the smallest part that carries the feel (usually drums with a bass line or chords, a few bars long) and start it looping live (`score.play`), then let the user hear it.
2. The assistant should add one layer per turn (a part, a device, a change to a part) while it keeps playing, say what it added, and let the user react.
3. The assistant should make changes to the same score, so every part stays changeable.
4. The assistant should render a file (`score.render`) when the user asks for one, or when the music must go under a video (`scoring-to-picture`).

## Decision table
| Situation | Do |
|---|---|
| The user asks for a whole track at once | Still start the core looping, then add the rest in a few audible steps |
| The user dislikes the core | Change it before adding layers |
| The loop stops when a layer is added | Start it again so the user hears the change |

## Required behavior
- The user hears the core playing before layers are added.
- Each layer is heard as it is added.
- A file is rendered when asked or needed, not as the way to hear the music.
