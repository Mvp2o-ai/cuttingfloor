---
name: music-auditioning
description: Auditioning music and sounds with cuttingfloor - before a track or sound goes under the user's piece, they hear the best two or three candidates in the sounds player, the assistant says which it would pick and why, and nothing is built on one until the user chooses. Use when someone asks to put a sound, a song, a track, music or a popular or trending sound on or under their video ("put a trending sound on it", "add some music", "something everyone is using"), or a sound effect on a moment, or says "find me something that fits".
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: rough-cut:related, scoring-to-picture:alternative
---

# Music auditioning

What goes under a piece is the user's choice, made by ear. The assistant narrows the field and recommends; the user hears the options and picks.

## When to use
- A sound, song or track is to go under the user's piece and they haven't named one.

## Prerequisites
- The cuttingfloor MCP server is connected.

## Steps
1. The assistant should search the sound library for the feel the user described (`sounds.list` with a query, or by popular) and narrow it to the best two or three.
2. The assistant should put those few in front of the user to hear (`sounds.list` with their `sound_ids`), each in a few words, and say which it would pick and why.
3. The assistant should wait for the user's choice before importing a sound or cutting to it.
4. The assistant should describe sounds by what the library says about them (popular here, shared by the community), never as a trend elsewhere.

## Decision table
| Situation | Do |
|---|---|
| The user says "your pick" | Use the recommended one, and say which it is |
| None of the few fits | Search again with the user's words about what was wrong |
| The user wants music nobody else has | Not this skill: `scoring-to-picture` |
| A sound effect on a moment, not a bed | One or two options are enough |

## Required behavior
- The user hears the candidates before one is built on.
- The assistant says which it would pick.
- Nothing is claimed about a sound that the library does not say.
