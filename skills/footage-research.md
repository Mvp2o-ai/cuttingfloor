---
name: footage-research
description: Footage research with cuttingfloor - before any script, search widely for the real moving footage that exists of a subject (the event's own broadcast or livestream, press conferences and briefings, the maker's or organization's own films and b-roll, launch and reveal videos, news coverage, interviews, hands-on and reaction videos), list every candidate on a pull list with what it shows and where, pull the stretches the cut can use, and bring them in, logged, credited and checked for burned-in titles. Use before a showcase, spotlight, recap or documentary-style video about a thing, an event, a product, a discovery or a technology, when there is no footage yet, when the user says "find footage", "use real clips", "harvest videos" or "there's plenty of content out there", or when a draft leans on stills and graphics because nothing real was found.
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: shot-logging:extends, b-roll-coverage:related, nat-pops:related, how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Footage research

A video about something real is carried by footage of it, and that footage has to be found before anything is written: what exists decides what the story can show. A documentary's footage researcher searches every kind of source, keeps a pull list, and brings in only the stretches the cut will use, each with its credit. Stills are for what was never filmed.

## When to use
- A video about a subject that has been filmed somewhere (an event, a launch, a product, a machine, a discovery, a place), and the user has not handed over all the footage.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Web search, and code execution that can download a stretch of a video file and cut it (the assistant's own sandbox or terminal), since `media.import` takes a file's own URL, not a video site's page.

## Steps
1. The assistant should search wide before it writes a word, across every kind of source the subject has, and in several searches per kind (the subject's name with "launch", "reveal", "first look", "briefing", "press conference", "hands-on", "behind the scenes", "how it was built", "keynote", "livestream", "b-roll", "animation"):
   - the subject's own maker, organization or team: their channel, newsroom, media library and press kit, which usually hold the cleanest footage and renders;
   - the event itself: the full broadcast or livestream (the reveal, the countdown, the applause, the people on stage), not only the highlights;
   - briefings, press conferences and interviews where the people involved say it in their own words;
   - news coverage, and other creators' coverage, used as leads to the original sources and moments, not as footage to lift.
2. The assistant should keep a pull list as it goes: each candidate's link, owner, length, and the time ranges worth using with what they show (a launch from the pad, a close-up of the part, the speaker's best line, the first image appearing), plus any burned-in titles, captions, timers or logos in those ranges. The list covers every part of the story with real footage before any graphic is planned; a part with nothing filmed is marked as such.
3. The assistant should pull only the stretches the cut can use, at the best resolution offered, a little longer than needed at each end, and keep each file's source and credit with it. A stretch from a long broadcast is cut out where it is downloaded rather than downloading hours. A big job (dozens of sources, or several assistants pulling at once) runs within the space it has: it checks the free disk before each batch, downloads only the section it needs (most downloaders take a time range), cuts the stretch out at once, deletes the whole source after the cut, and stops well before the disk is full rather than staging every source first.
4. The assistant should bring each stretch in: a file reachable at its own URL goes straight to `media.import`; a file in its own code execution goes through `media.upload` (PUT the bytes to the url it returns) and then `media.import {source: {upload_id}}`. Imports queue a few at a time per account, so it starts them all and edits whatever is processing.
5. The assistant should log what came in (shot-logging): `render.frames` across each file, every few seconds, to note what each range shows, where the cuts and on-screen titles fall, and which ranges are clean; `media.analyze` `transcript` over the ranges with speech, so a real line can be placed by its words.
6. The assistant should clear the picture: a range with a title, caption, timer or channel logo burned in is replaced by a clean range, pushed in until it is out of frame (`clip.set_transform` scale and position, checked with `render.frames`), or covered by other footage while the sound plays on. Every clip it uses carries its owner's credit on screen while it shows.

## Decision table
| Situation | The assistant should |
|---|---|
| The same moment exists from the official source and a re-upload | Use the official source; the re-upload only points to it |
| A long broadcast holds one good moment | Download only that stretch, with a few seconds either side |
| A speaker's line plays over a shot with a burned-in timer or title | Push in past it, or lay other footage of the subject over the picture while the line plays |
| Nothing filmed exists for a part of the story | Say so on the pull list; that part gets a still moved slowly or a graphic, and the user is told which part |
| The footage's owner forbids reuse, or the user may not use it | Leave it out and use the next source on the list |
| A site refuses the captions or transcript (rate limits, blocks) | Transcribe the pulled stretch itself, in its own code execution or with `media.analyze` `transcript` once imported |
| A site starts refusing downloads from this machine (a bot check, a rate limit) | Fetch one file at a time across every assistant on the machine, with pauses, and wait several minutes after a refusal; meanwhile pull the same moment from other sources (the outlet's own site, the organization's own pages, archives, public social posts), and list what stayed blocked so a later pass can retry it |
| A site refuses the download without a signed-in browser | Use another source of the same moment; never read a browser's cookies or saved passwords to get past it |
| Free disk runs low mid-job | Stop downloading, delete whole sources whose stretches are already cut, and go on one source at a time |

## Required behavior
- The search covers the subject's own sources, the event, the people involved and the coverage before any script is written.
- Every clip used is listed with its source and credited on screen.
- No burned-in title, caption, timer or channel logo from someone else's video is left in the cut.
- Whole sources are deleted once their stretches are cut; a pull never fills the disk it runs on.
