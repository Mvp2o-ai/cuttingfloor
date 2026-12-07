---
name: overlapping-dialogue
description: Overlapping dialogue with cuttingfloor - lay two or more voices in conversation (crosstalk) on a timeline so they answer each other with their own timing and cut in on each other exactly where the script says, with every second of the recording heard once and no stutter at the changes of speaker. Use for a two-host podcast, a dialogue scene, an interview or debate, generated or recorded dialogue, when voices should interrupt or talk over each other, or when someone hears a "rewind", a stutter, a doubled syllable or a buried line where one speaker hands over to the next.
version: 1
type: playbook
source: system
author: Ken Wiltshire
related: how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Overlapping dialogue

A conversation keeps the timing it was performed with. The edit changes it only where the script names a cut-in, and there it moves the interrupting voice onto one named word. Everything else plays exactly as recorded, so nothing is heard twice and nothing is lost.

## When to use
- Two or more voices talking to each other over or beside a picture: hosts, characters, an interviewer and a guest.
- A line that should cut in on the one before it.
- A conversation that sounds stitched together, with a stutter or a "rewind" between speakers.

## Prerequisites
- The script, with every cut-in written in it (step 1), and its voices chosen.
- A way to make or bring in the voices: the user's recordings, or a dialogue generator the assistant can reach that performs several speakers in one take.

## Steps
1. The assistant should write each cut-in into the script as data: the interrupting line, and the word of the line before it that it lands on ("Hold up" lands on "five"). A line without one waits its turn. Only a line that should talk over the one before gets a cut-in; a reply ("Go ahead") never does, or the voice before covers it.
2. The assistant should record the conversation as takes: one take per stretch of the script, with every speaker performed together, so each reacts to the others. The generator's own length limit, from its documentation or tool description, sets the stretch. Its tags for laughs, sighs and pauses stay in the text.
3. The assistant should import each take and transcribe it (`media.analyze` `transcript`), then read the words and find, for every cut-in, two times: where the interrupting line's first word starts, and where the word it lands on starts. A long take can come back with a stretch of words missing or garbled near its end; a transcript of just that stretch reads it again.
4. The assistant should cut each take only at its cut-ins, at the interrupting line's first word, into pieces that tile the take: each piece ends exactly where the next begins, the first starts at 0 and the last ends at the take's end. No piece takes extra source before or after its cut. A stretch of source in two pieces plays twice, and that is the stutter or "rewind" heard between speakers.
5. The assistant should place the pieces on two audio tracks, alternating: the first piece where the take starts, and each later piece so that its first word starts at the time of the word it lands on, which comes from the piece before and how far that piece was moved. Everything after a cut-in moves with it. Gaps between turns stay as recorded.
6. The assistant should check the placement against the script, as facts:
   - The pieces of each take tile it, with no source range in two pieces.
   - Two voices' words overlap only at the stated cut-ins, read from each line's first and last word times as placed.
   - At each cut-in, the words the interrupter talks over are the ones intended, read from the same word times.
   A transcript of the mixed timeline drops words wherever two voices overlap, so it cannot tell a buried word from a missing one; the word times can.
7. The assistant should fix a buried line or a cut-in that lands wrong on listening by changing the cut-in word in the script, then placing the pieces again.

## Decision table
| Situation | The assistant should |
|---|---|
| Only a single-voice generator (`create.voiceover`) or one recording per line | Place each line's file whole, on alternating tracks, its first word at the previous line's last word plus the gap the script states; a cut-in lands its first word on the named word. Every timing is then a fact of each file, but the voices no longer hear each other |
| The user recorded the conversation as one file | Use it as one take: the same cuts, at the stated cut-ins only |
| The script has no cut-ins | The takes play whole, one after another; no cuts |

## Required behavior
- Every second of each take is heard exactly once.
- Voices overlap only at cut-ins the script states.
