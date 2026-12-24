---
name: make-a-spotlight
description: Make a spotlight with cuttingfloor - a narrated story of one person's life or career, told in order from where they came from to the moments that define them, over music, with lines from the footage of each era (a broadcast call, a line from a role, an interview, a song) breaking through the narration and the biggest moment seen again. Use for a tribute, homage, obituary, origin story or rise story about anyone (an athlete, an actor, a musician, a public figure): "make a video about AJ Dybantsa", "a tribute to Lee Majors", "how Brunson became a star", "Cooper Flagg's rookie season", or one game or one night seen through one person.
version: 6
type: playbook
source: system
author: Ken Wiltshire
related: footage-research:prerequisite, shot-logging:prerequisite, b-roll-coverage:prerequisite, nat-pops:prerequisite, game-research:related, speed-ramping:related, scoring-to-picture:related, make-a-narrated-sports-recap:alternative, make-a-highlight-reel:alternative, how-to-qa-a-video-or-image-edit-before-delivery:related, make-a-showcase:alternative, radio-cut:related
---

# Make a spotlight

One person is the story. A storyteller's voice carries it in order, from their roots to the moments that define them, over music; lines from the footage of each era break through the narration, and the biggest moment is seen again. The techniques are their own skills: game-research for an athlete's story, shot-logging for what the footage holds, b-roll-coverage for the footage under every line, nat-pops for the footage's lines over music, speed-ramping for slow motion.

## When to use
- One person is the subject: their life, their career, their rise, a season or the night that made them.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Web access for the research, a voice (the user's recording, a voice generator the assistant can reach, or `create.voiceover`) and music (the user's track, a music library or generator the assistant can reach, or the score tools).

## Steps
1. The assistant should ask, in one message and only for what the user hasn't said: the person, the scope (one night or game, a season or a run, or the whole life or career), the moment the story builds to, the length, where it will be posted (wide for YouTube, vertical for Shorts and Reels), the voice (step 2), the music (step 3), and whether they have footage or want it found. Then it works, filling any gap with its own choice.
2. The assistant should have the user choose the voice: a few voices from what it can reach (a voice generator, or `create.voiceover`) each read the same line, at matched loudness, on one page the user plays side by side. The user's own recording skips this.
3. The assistant should ask where the music comes from: the user's tracks, a music library or generator the assistant can reach (a connected music tool), or the score tools. From a library it chooses the tracks itself, by what each stretch says and shows, unless the user wants to pick; tracks it puts to the user go on the same page.
4. The assistant should research the person and get a brief: the record of their work and milestones, the story before they were known in their and their family's own words, the moments that define them, and, for a tribute, the coverage and tributes since. For an athlete that is game-research, one player in scope; for anyone else the same angles from their field's sources.
5. The assistant should find and bring in footage for every chapter of the story (footage-research), from the era it tells: early photos and interviews, the first work, each defining role, game, record or performance, and later years. The footage is the user's, or files the assistant can reach by link (`media.import` takes the file itself, not a video site's page); cutting the stretches the cut uses before sending keeps uploads small. It then logs it (shot-logging) and transcribes the footage with lines in it (`media.analyze` `transcript`), since those lines are placed by their words.
6. The assistant should write the script for one narrator, checked against the record and the log:
   - A cold open on the defining moment, played up to its line, then the hook that names the person.
   - The story in order, typically roots and family, the rise, the turning point, the peak and what came after; the defining moment plays in full where it falls.
   - Chapters end on a line from that era's footage (nat-pops), so the narration and the footage take turns.
   - A close on the person's own words, or on what they meant, and the name.
   - About 150 words a minute of narration; the lines and the music between them add to the length, so the script is shorter than the length asked for.
   - A line the footage or the record contradicts is corrected before any voice is made.
7. The assistant should make the voice: one take per line or short stretch, imported and transcribed. Names are checked in the transcript, since a name the voice says wrong comes back spelled wrong; a name it can't say gets a spelling that sounds right.
8. The assistant should lay out the cut in order on its own tracks: narration, the footage's lines (nat-pops, placed by their words, each with its picture starting first), music, and the picture under all of it (b-roll-coverage), the footage's own sound off except in a line. Titles name each era's work (the team, the show, the album, the years) as it comes up.
9. The assistant should let the defining moment land twice: once in real time with its line, then again with only the music under it, slowed (speed-ramping) when it is action, or held closer when it is a face or a performance.
10. The assistant should lay the music under the whole piece, ending on its last hit at the last frame, and duck it under the narration and the footage's lines alike (nat-pops), so both voices measure level with each other and the music is heard under them and up between them. When more than one track scores the story, a track that ends before the last frame fades out over a second or two under the next one's start rather than stopping, and music that celebrates a result comes in on the moment that decides it, not on the replay before it.
11. The assistant should check the cut with the QA skill: the export's transcript reads back every line from the footage whole, no clip edge or fade cuts a word, each voice measured on its own against the music, and the loudness and true peak for where it will be posted. It hands over the video with its script, its sources and the footage list.

## Decision table
| Situation | The assistant should |
|---|---|
| The analyst's take on a game, a team or a league, not one person's story | make-a-narrated-sports-recap |
| A thing, not a person (a product, a launch, a discovery, an event) | make-a-showcase |
| Music carries it and no one narrates | make-a-highlight-reel |
| One game or one night seen through one person | The same steps, with the chapters as its periods or acts and the cold open on its biggest moment |
| A tribute after a death | The family's statement and the tributes come from their own words, the tone stays with the life rather than the death, and the music settles at the close |
| No footage from a chapter can be found | Tell that chapter over the nearest footage of the person, or over photos moved slowly, and tell the user which chapter had none |
| Posted vertical (Shorts, Reels, TikTok) | Build wide, then reframe each shot to 9:16 (pan-and-scan) |
| The user gives their own music | Cut to it; the ending lands on its last hit |
| The people who were there tell it (interviews carry the story, "Unsung" or "Behind the Music" style) | radio-cut: the story built from interview bites first, narration written last for the gaps, opposing accounts back to back; the cold open a tease of what is ahead |

## Required behavior
- Every number spoken comes from the record; every quote is word for word with who said it.
- Every line from the footage is heard whole in the export.
- The cut is delivered with its script, its sources and its footage list.
