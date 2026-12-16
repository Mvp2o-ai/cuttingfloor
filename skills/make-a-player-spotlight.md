---
name: make-a-player-spotlight
description: Make a player spotlight with cuttingfloor - a narrated story about one athlete, told chronologically from where they came from to the moment that defines them, over music, with the broadcast's own calls breaking through the narration and the biggest plays slowed down. Use for a player tribute, homage, origin story or rise story ("make a video about AJ Dybantsa", "Cooper Flagg's rookie season", "how Brunson became a star", "a tribute to a retiring player"), a breakout game seen through one player, or any sports video where one player is the story, in any sport.
version: 3
type: playbook
source: system
author: Ken Wiltshire
related: game-research:prerequisite, shot-logging:prerequisite, b-roll-coverage:prerequisite, nat-pops:prerequisite, speed-ramping:prerequisite, scoring-to-picture:related, make-a-narrated-sports-recap:alternative, make-a-highlight-reel:alternative, how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Make a player spotlight

One athlete is the story. A storyteller's voice carries it in order, from their roots to the moment that defines them, over music; the broadcast's calls break through on the plays, and the biggest play is seen again slowed down. The techniques are their own skills: game-research for the story, shot-logging for what the footage holds, b-roll-coverage for the footage under every line, nat-pops for the calls over music, speed-ramping for the slow motion.

## When to use
- One player is the subject: their story, their rise, their season or the game that made them.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Web access for the research, a voice (the user's recording, a voice generator the assistant can reach, or `create.voiceover`) and music (the user's track, a music generator the assistant can reach, or the score tools).

## Steps
1. The assistant should ask, in one message and only for what the user hasn't said: the player, the scope (one game, a season or a run, or the whole career), the moment the story builds to, the length, where it will be posted (wide for YouTube, vertical for Shorts and Reels), the voice (step 2), the music (step 3), and whether they have footage or want it found. Then it works, filling any gap with its own choice.
2. The assistant should have the user choose the voice: a few voices from what it can reach (a voice generator, or `create.voiceover`) each read the same line, at matched loudness, on one page the user plays side by side. The user's own recording skips this.
3. The assistant should ask where the music comes from: the user's tracks, a music library or generator the assistant can reach (a connected music tool), or the score tools. From a library it chooses the tracks itself, by what each stretch says and shows, unless the user wants to pick; tracks it puts to the user go on the same page.
4. The assistant should research the player (game-research, one player in scope) and get its brief: the record and milestones, the story before the league in the player's and family's own words, and the defining moment with its period and clock.
5. The assistant should bring in footage for every chapter of the story, from the era it tells: high school, college, the draft, the first games, the defining game. The footage is the user's, or files the assistant can reach by link (`media.import` takes the file itself, not a video site's page); cutting the stretches the cut uses before sending keeps uploads small. It then logs it (shot-logging) and transcribes the footage that has broadcast calls (`media.analyze` `transcript`), since the calls are placed by their words.
6. The assistant should write the script for one narrator, checked against the record and the log:
   - A cold open on the defining moment, played up to the play and its call, then the hook that names the player.
   - The story in order: roots and family, the rise through each level, the turning point, the pro career, then back to the defining moment, this time in full.
   - Each chapter ends on a call from that era's footage (nat-pops), so the narration and the calls take turns.
   - A close on the player's own words, or on what the moment means, and the name.
   - About 150 words a minute of narration; the calls and the music between lines add to the length, so the script is shorter than the length asked for.
   - A line the footage or the record contradicts is corrected before any voice is made.
7. The assistant should make the voice: one take per line or short stretch, imported and transcribed. Names are checked in the transcript, since a name the voice says wrong comes back spelled wrong; a name it can't say gets a spelling that sounds right.
8. The assistant should lay out the cut in order on its own tracks: narration, calls (nat-pops, placed by their words, each with its play's picture starting first), music, and the picture under all of it (b-roll-coverage), the footage's own sound off except in a call.
9. The assistant should slow the defining play (speed-ramping): it plays once in real time with its call, then again as a slowed replay with only the music under it.
10. The assistant should lay the music under the whole piece, ending on its last hit at the last frame, and duck it under the narration and the calls alike (nat-pops), so both voices measure level with each other and the music is heard under them and up between them. When more than one track scores the story, a track that ends before the last frame fades out over a second or two under the next one's start rather than stopping, and music that celebrates a result comes in on the play that decides it, not on the slowed replay before it.
11. The assistant should check the cut with the QA skill: the export's transcript reads back every call whole, no clip edge or fade cuts a word, each voice measured on its own against the music, and the loudness and true peak for where it will be posted. It hands over the video with its script, its sources and the footage list.

## Decision table
| Situation | The assistant should |
|---|---|
| The analyst's take on a game, a team or a league, not one player's story | make-a-narrated-sports-recap |
| Music carries it and no one narrates | make-a-highlight-reel |
| One game seen through one player | The same steps, with the chapters as the game's quarters or periods and the cold open on that game's biggest play |
| No footage from a chapter can be found | Tell that chapter over the nearest footage of the player, and tell the user which chapter had none |
| Posted vertical (Shorts, Reels, TikTok) | Build wide, then reframe each shot to 9:16 (pan-and-scan) |
| The user gives their own music | Cut to it; the ending lands on its last hit |

## Required behavior
- Every number spoken comes from the record; every quote is word for word with who said it.
- Every call is heard whole in the export.
- The cut is delivered with its script, its sources and its footage list.
