---
name: piano-roll
description: A piano roll of a score's notes with cuttingfloor - a picture of the notes as written, drawn from the score document with create.still, to show the user the music or check a part by eye. Use when someone asks to see the notes, the melody, the bass line, the drum pattern or "what you wrote", or a written part needs checking against what was meant.
version: 1
type: playbook
source: system
author: Ken Wiltshire
related: scoring-to-picture:related
---

# Piano roll

No tool draws a score's notes, and render.spectrogram draws its sound, not its notes. The notes are in the score document; a piano roll is that data drawn as a page, so each note comes from the score, not from memory of the calls that wrote it.

## When to use
- Someone asks to see the notes, the tune, the bass line, the drum pattern or the music "as written".
- A part needs checking by eye (wrong octave, a note out of the bar, a hit on the wrong beat).

## Prerequisites
- The cuttingfloor MCP server is connected.
- A score with notes regions.

## Steps
1. The assistant should read the notes with `score.get {score_id, include: ["parts", "devices", "regions", "notes"]}`. Each notes region lists its notes with `name`, `pitch`, `score_at_seconds`, `length_seconds`, `velocity` and `sounds`; a mirrored region lists them again at its own place. Notes with `sounds: false` are stored but silent and are left out. Drum kits name what each pitch plays in the part's device.
2. The assistant should write a page for `create.still {html, width, height}` that carries the notes as data and draws them with a short script: one JSON array of `{part, pitch, name, start, length, velocity}` copied from the document, and a script that turns each entry into a rectangle. Time runs left to right over the seconds shown; one row per pitch played, low at the bottom (one row per drum for a kit, labelled with the drum's name); one colour per part, with a legend; each note's opacity follows its velocity; bar lines at the bars' starts; a named moment (a hit at 5.2 s) as a labelled line. Every note is written once, in the array, so the picture can't drift from the data.
3. The assistant should look at the still with `render.frames {media_id}` and check it against the document: the right number of notes, the hit on its line, labels readable and inside the picture. Then it gives the user the still's `page_url` (`media.get`).
4. The assistant should, where the sound is in question, set the piano roll beside `render.spectrogram` of the score's render over the same seconds: a note drawn with no line in the spectrogram is too quiet or masked.

## Decision table
| Situation | Do |
|---|---|
| A drum part | One row per drum in play, named from the kit, not by pitch height |
| Several parts | One colour per part and a legend; or one row band per part |
| A long score | Only the bars asked for, or one picture per section |
| Checking a hummed tune | Draw it beside the notes it was meant to be, in two colours |
| The user wants notation | Say this is a piano roll, not sheet music; the notes and times are the same |

## Required behavior
- The notes come from `score.get`, never retyped from the calls that wrote them.
- Silent notes (`sounds: false`) are not drawn.
- The picture is looked at with `render.frames` before it goes to the user.
