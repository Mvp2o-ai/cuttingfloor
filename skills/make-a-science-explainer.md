---
name: make-a-science-explainer
description: Make a science explainer with cuttingfloor - one narrator walks the viewer through a discovery, an invention or how something works (space, physics, biology, engineering, technology, medicine, maths, money), answering one question in order, with analogies from everyday life, the maths worked out (formulas run, what-if scenarios played out) and shown on screen, overlays for each number, scale, mechanism and source over real footage and images, and motion graphics where no footage exists. Use for "explain how GPS works", "a video on the new telescope's first images", "why the sky is blue", "how mRNA vaccines work", "what is quantum computing", a science news breakdown, a documentary-style YouTube explainer or an educational Short.
version: 5
type: playbook
source: system
author: Ken Wiltshire
related: explainer-graphics:prerequisite, b-roll-coverage:prerequisite, shot-logging:prerequisite, make-motion-graphics:prerequisite, storyboard-before-animate:related, nat-pops:related, pan-and-scan:related, shorts-style-captions:related, make-a-spotlight:alternative, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite
---

# Make a science explainer

A narrator answers one question for a viewer who is curious and not an expert, in order, so each idea is ready before the one that needs it. The narration carries the piece, and three things serve the story together: the facts, live footage and motion graphics. The mix is about 70% real footage (with overlays riding on it) and about 30% motion graphics and full-frame animation, which shows what no camera can and stays short. The aim is a balance that is visually entertaining and educational at once: creative with the picture, exact with the facts. The techniques are their own skills: explainer-graphics for the overlays, b-roll-coverage for the picture under every line, make-motion-graphics for the scenes no footage shows, shot-logging for what the footage holds, nat-pops for a real person's line breaking through.

## When to use
- The subject is an idea, a discovery, an invention or a mechanism, and the viewer must understand it, not only see it.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Web access for the research, a way to compute (the assistant's own code execution), a voice (the user's recording, a voice generator the assistant can reach, or `create.voiceover`) and, if the user wants one, music.

## Steps
1. The assistant should ask, in one message and only for what the user hasn't said: the subject and the one question the video answers, who it is for (a curious adult, a student, a specialist), the length, where it will be posted (wide for YouTube, vertical for Shorts and Reels), the voice, music or only sound effects, whether they appear on camera themselves, and whether they have footage or want it found. Then it works, filling any gap with its own choice.
2. The assistant should research the subject and get a brief: the facts and numbers with their sources (the primary source first: the paper, the agency, the maker, the official broadcast), the people involved in their own words, the common misconception about it, what it does not do or does not prove yet, and the moment or image that shows it best, and the formulas that govern it, with the values to run them.
3. The assistant should write the script for one narrator, checked against the brief:
   - A cold open on the most striking fact or quote, said by whom, then the stakes: who waited for this, what it changes.
   - The promise: the one question the video answers and how it will go ("one by one, and in each one something no one could see before"), and an open loop paid off near the end ("why, you'll see by the end").
   - What the viewer probably believes or has seen, and the rule the subject breaks ("a telescope could see sharp or see wide, not both").
   - The explanation in order, each idea set up just before it is needed ("a quick example, because we'll need it later"). Each part goes: show the thing, point to the detail, give the number, make the number human-scale, say why it matters.
   - An analogy from everyday life for every mechanism (looking through a straw, a room full of smoke, a face through a glass of water, a ball that speeds up as it rises), and a chain of reasoning told as numbered steps.
   - A question put to the viewer with two answers, which the later parts answer.
   - What it can't do yet and the narrator's honest view: no claim beyond the evidence.
   - A close that pays off the open loop, tells the viewer where to see the real thing (the primary source), and asks them one question back.
   - Second person, plain words, one idea per sentence, every term defined the first time it is said. About 150 words a minute of narration.
   - Every number goes through explainer-graphics step 2 before any voice is made, checked against what the primary source publishes for it: the formulas are run, the what-if scenarios played out, and what they turn up (a surprising size, the cost of getting it wrong, a curve that bends) is written into the narration and becomes a graphic. Every quote is word for word with who said it.
4. The assistant should QA the facts before any voice is made: every number in the script recomputed from its formula and inputs and set against the figure the primary source publishes for it, every quote against its source word for word, every name and term spelled as the source spells it. A mismatch is traced to its input and fixed in the script.
5. The assistant should make the voice: one take per line or short stretch, imported and transcribed (`media.analyze` `transcript`). Names, terms and numbers are checked in the transcript, since a word the voice says wrong comes back spelled wrong; a term it can't say gets a spelling that sounds right. On camera, the user's recording is the voice and its picture is one of the sources.
6. The assistant should gather real footage for every line before planning any animation, more than the cut will use: moving video first (an agency's or lab's video library, the official broadcast of the event, the maker's own b-roll, news footage the user may use, the user's own clips), stills only where no video exists, each with its credit on screen as a small label while it shows. A line about a place, a machine, an instrument, an event or a person gets footage of it; a line about an idea gets footage of where the idea shows (the sky, the lab, the people measuring it). Real people's lines (an official broadcast, an interview) go in as nat-pops. It logs the footage (shot-logging) and looks across each range it will use, since agency footage often carries its own burned-in titles. A still moves: a slow push or pan with `clip.set_transform` keyframes (`fit: cover`).
7. The assistant should plan the picture line by line with b-roll-coverage's paper edit, footage under every line it can show, and mark each line's graphic with explainer-graphics step 1: over the footage wherever the graphic and the picture tell the same thing (a number over the thing measured, a box on the detail, a line drawn over the sky). A full-frame motion graphic or diagram (make-motion-graphics; storyboard-before-animate for a long run of them) only for what no footage shows (a plot, a mechanism inside something, a scale too big or small to film), kept to the lines that need it and cut back to footage when the line ends; never a picture of something else passed off as it. In the paper edit, footage covers about 70% of the running time and motion graphics and full-frame animation about 30%; a plan far from that is short of footage (back to step 6) or short of graphics (lines with a number or mechanism and nothing drawn). The treatments vary so no stretch runs long on one: footage alone, footage with a graphic over it, a full-frame graphic, a real line breaking through.
8. The assistant should lay the narration out on the timeline first, every line's start written down, then build the graphics timed from it (explainer-graphics step 4) and the cut in order on its own tracks: narration, real lines (nat-pops), music or sound effects, the picture (b-roll-coverage), then the graphics above it (explainer-graphics steps 3 to 7). Sound effects from `sounds.list` mark graphics arriving (a soft whoosh, a tick for a count) and stay under the voice. Music, when there is any, ducks under the narration.
9. The assistant should QA the cut with the QA skill: the export's transcript (imported, `media.analyze` `transcript` with `file: txt` for a long one) reads back every line, every number on screen matches the script and its source, every graphic is readable at the size it will be watched, and the loudness and true peak suit where it will be posted. It hands over the video with its script, the arithmetic behind each number, its sources and the credits for each image.

## Decision table
| Situation | The assistant should |
|---|---|
| One person's life or career is the subject | make-a-spotlight |
| The user appears on camera | Their recording is the voice; the cut goes to them for the opening, the honest view and the close, and to the picture and graphics for the explanation |
| Nothing real can be shown (too small, too far, in the past, never filmed) | A diagram or an animated illustration, labelled as an illustration, cut back to footage of the nearest real thing (the instrument, the sky, the people studying it) when the line ends |
| A news event (a launch, a first image, a result) | Open on the moment itself and the words of the people there; the explanation follows |
| Posted vertical (Shorts, Reels, TikTok) | One question, one analogy, one number; build vertical from the start, captions on (shorts-style-captions), real footage reframed (pan-and-scan) |
| The research disagrees with itself or the result is not settled | Say so in the narration, with who says what |

## Required behavior
- Every number spoken or shown comes from a source or from arithmetic in the script notes; every quote is word for word with who said it.
- About 70% real footage, overlays on it included, and about 30% motion graphics; graphics support the story and fill what no camera can show.
- Illustrations and generated images are never presented as real images.
- The cut is delivered with its script, its sources, its arithmetic and its image credits.
