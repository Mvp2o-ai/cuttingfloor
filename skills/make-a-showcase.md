---
name: make-a-showcase
description: Make a showcase with cuttingfloor - a narrated spotlight on a thing rather than a person - a new product or device, a launch, a machine, a discovery, a building, an event - told from the moment it was revealed, through how it came to be and what it can do, carried by real footage of it (the reveal, the launch, the people behind it, its own films), with the people involved saying it in their own words, the numbers that make it remarkable shown over the footage, and the subject's own sound. Use for "a video on the new telescope's first images", "the new phone launch", "showcase this car", "what the new rocket can do", "the opening of the bridge", "a video about this machine", a product or technology spotlight, or a news moment about a thing.
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: footage-research:prerequisite, shot-logging:prerequisite, b-roll-coverage:prerequisite, nat-pops:prerequisite, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite, explainer-graphics:related, make-motion-graphics:related, speed-ramping:related, scoring-to-picture:related, make-a-spotlight:alternative, story-arc:related
---

# Make a showcase

A thing is the story: what it is, what it took, what it can do, and why that matters now. The real footage of it carries the piece, the people behind it break through in their own words, and the narrator links them, the way a spotlight tells a life. Graphics are few and ride over the footage: a label, a number that counts up, a box on a detail, a comparison worked out from the numbers. The techniques are their own skills: footage-research to find the footage, shot-logging for what it holds, b-roll-coverage for footage under every line, nat-pops for the real lines, explainer-graphics for the overlays.

## When to use
- The subject is a thing, not a person: a product, a machine, a launch, a discovery, a building, an event.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Web search, code execution that can download and cut video, a voice (the user's recording, or a voice generator the assistant can reach) and sound (a sound or music library the assistant can reach, `sounds.list`, or the score tools).

## Steps
1. The assistant should ask, in one message and only for what the user hasn't said: the subject and the moment the video builds from (a reveal, a launch, a first result), the length, where it will be posted (wide for YouTube, vertical for Shorts and Reels), whether they have footage or want it found, and the voice and sound (steps 3 and 8). Then it works, filling any gap with its own choice.
2. The assistant should research the subject and find its footage together (footage-research): the facts and numbers from the primary source (the maker's or organization's own release), the people involved and their own words at the event, and a pull list with real footage for every part of the story, before any script.
3. The assistant should have the user choose the voice: a few human-sounding voices from what it can reach each read the same line, at matched loudness, on one page the user plays side by side. A flat, synthetic-sounding voice is never the default. The user's own recording skips this.
4. The assistant should write the script for one narrator from the pull list, so every line has footage to sit on:
   - A cold open on the moment itself with its real sound (the countdown, the reveal, the first image on the screen, the crowd), then one line that says what was just seen and by whom.
   - What it is, in one or two lines, and a line from the person who presented it.
   - How it came to be: built, tested, launched or shipped, told over the footage of it.
   - What it can do, one result at a time, each shown on the real footage with the one number that makes it remarkable, and that number made human-sized (nine hours against more than a month; a hundred phones' worth).
   - The thing it does that no one expected, with a real line about it.
   - The ending (step 5).
   - About 150 words a minute of narration; the real lines and the moments with only sound add to the length.
   - Every number checked against the primary source, every quote word for word with who said it.
5. The assistant should end on what comes next, so the viewer is left wanting the next chapter, never on a summary of what was shown. It finds the next real step in the primary source (what the subject does next, when, and at what scale: the first survey, the next launch, the release date, the first customers, the number that is about to change) and builds the last stretch on it: a line saying "up next" or what happens now, that fact with its number, and the open question it may answer, closing on a real person's line about the unknown or on the single most striking number. The picture keeps moving into the subject (a push in, the first frame of what comes next), and the sound holds or swells rather than fading out under a recap.
6. The assistant should make the voice, one take per line, and transcribe it (`media.analyze` `transcript`) to check names and numbers came out right.
7. The assistant should lay out the cut on its own tracks: the footage first (b-roll-coverage), cut to the narration and changing at least every few seconds, the real lines placed by their words (nat-pops), then the narration. The picture moves: footage in motion, a still only where nothing was filmed, pushed in slowly.
8. The assistant should score it with the subject's own sound and the sound of its world: the real launch roar, applause and room tone kept under the narration where they happen; a bed that belongs to the subject (a deep drone and signal tones for space, engines for cars, a crowd for a stadium), or music where the user wants it; a few sound effects placed on the moments that matter (a reveal, a number landing), never on every graphic. The narration and the real lines sit on top, measured level with each other.
9. The assistant should add the overlays with explainer-graphics, over the footage: one quiet look for the whole piece (one typeface, small lowercase labels in a fixed corner, a thin accent rule), each overlay arriving on the word that names it; a name and role the first time a person speaks; a label naming each result as it appears; a counter or a comparison only for the number that carries the line; a box and push-in on a detail the narration points at; the footage's credit small in a corner.
10. The assistant should QA the cut with the QA skill: every part of the picture checked frame by frame for burned-in titles, timers and logos from the sources; every overlay read back against the script; the real lines heard whole; the loudness and true peak for where it will be posted. It hands over the video with its script, sources and footage list.

## Decision table
| Situation | The assistant should |
|---|---|
| One person's life or career is the subject | make-a-spotlight |
| The thing's story has ended (a retired machine, a building torn down, a mission over) | story-arc's close for an ended story: the end in its place, then what it left, over a last image from the end, held while the sound settles; what goes on sits inside that close |
| The subject is an idea or a mechanism with little real footage | Tell it over the nearest real footage (the instrument, the lab, the people) and draw only what was never filmed (explainer-graphics, make-motion-graphics) |
| The event's broadcast carries timers, captions or channel bugs | Push in past them, or play the line over other footage of the subject after the speaker is first seen |
| Posted vertical (Shorts, Reels, TikTok) | Build wide, then reframe each shot to 9:16 (pan-and-scan), labels larger and higher |
| The user wants music | A track that fits the subject, ducked under the narration and the real lines, its hits on the reveal and the launch |

## Required behavior
- Real footage of the subject carries most of the running time; graphics ride over it, and full-frame graphics only show what was never filmed.
- Every number spoken or shown comes from the primary source; every quote is word for word with who said it.
- The voice is one the user chose, or their own.
- It ends on a sourced fact about what comes next, never on a recap.
- Every clip is credited on screen and listed in the handover.
