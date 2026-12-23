---
name: rough-cut
description: A rough cut with cuttingfloor - the direction agreed with the user first, then the first version of an edit put in front of the user early (the clips in order, on their sound, rendered and played) so they react to something they can see, then refined in passes (effects, captions, grade, polish) as they react, with the finished file made when they ask. Use when someone asks for an edit built from their clips (a short, a reel, a montage, a vlog, a recap, a promo) and has agreed the direction, or when an edit would take many steps before anything can be watched.
version: 3
type: playbook
source: system
author: Ken Wiltshire
related: music-auditioning:prerequisite, scoring-to-picture:related, how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Rough cut

An edit is judged by watching it. The rough cut is the first version that can be watched: the shots in their order, cut to their sound, with nothing that slows it down. Everything else is a pass on top of it.

## When to use
- An edit from the user's clips, once the direction is agreed.
- Any edit that would otherwise take many steps before the user sees a frame.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The user's clips imported, and the direction agreed (what it should feel like, roughly how long).
- The sound it is cut to chosen, when there is one (`music-auditioning`).

## Steps
1. The assistant should agree the direction before building anything. When the user described a feeling ("make it feel like summer") rather than an edit, it says the plan in a sentence or two (the order, about how long, what it is cut to) and waits for a yes.
2. The assistant should, when the sound to cut to is not chosen yet, open the music-auditioning skill (`skills.get`) and follow it, so the user hears the options and chooses, before building on one.
3. The assistant should build only what the rough cut needs: the shots in order, trimmed, cut to the sound's beats or the speech, at the delivery shape (9:16, 16:9). No effects, captions, grade or titles yet.
4. The assistant should render it quickly (`export.video` with the quick preset) and play it to the user, then stop and let them react. The look takes one turn, not the whole edit.
5. The assistant should make each later pass one kind of change (a hit on a moment, captions, a grade, a title), render and play again after each, and say what changed.
6. The assistant should make the finished file when the user asks for it, not before.

## Decision table
| Situation | Do |
|---|---|
| The direction is not agreed yet | Say the plan and wait for a yes; build nothing |
| The user asked for everything at once | Still play the rough cut first, then the passes, each played |
| No sound chosen yet | Choose it with the user first (`music-auditioning`), then cut to it |
| The user dislikes the rough cut | Change the order, length or sound and play again before any polish |
| A pass would take many steps | Split it; play what is done before going on |

## Required behavior
- Nothing is built before the direction is agreed.
- The user sees and hears the rough cut before any polish is added.
- Every pass ends with a render the user can play.
- The finished file waits for the user's go.
