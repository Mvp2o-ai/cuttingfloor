---
name: make-a-narrated-sports-recap
description: Make a narrated sports video with cuttingfloor - one analyst voice breaking down one game, one team's stretch of games or a league's week, with the plays that prove each point frozen and pushed in on, the stats and quotes on screen and real press-conference clips, over footage of exactly what is being said. Use for a game recap or breakdown ("do last night's Knicks game"), a team's week or trend ("the Knicks this week"), a league roundup ("this week in the NFL"), a sports podcast-style video with one host, "narrate the highlights", or commentary over footage of any sport.
version: 4
type: playbook
source: system
author: Ken Wiltshire
related: game-research:prerequisite, shot-logging:prerequisite, b-roll-coverage:prerequisite, film-breakdown:prerequisite, make-a-highlight-reel:alternative, make-a-player-spotlight:alternative, pan-and-scan:related, how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Make a narrated sports recap

One voice, an analyst's, talks the viewer through real games, and the footage proves what it says. The subject sets the scope: one game, one team over a stretch, or a league over a week; the method is the same. The techniques are their own skills: game-research for what to say, shot-logging for what the footage holds, b-roll-coverage for the footage under every line and film-breakdown for the plays that prove a point.

## When to use
- Footage of a sport, or a team and dates to find it for, and a request for a video where a voice talks about the games.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Web access for the research, and a voice: the user's recording, a voice generator the assistant can reach, or `create.voiceover`.

## Steps
1. The assistant should ask, in one message and only for what the user hasn't said: the sport and the subject (one game, one team over a stretch, or the whole league), the dates ("up to today" means through today's games), the length, where it will be posted (wide for YouTube, vertical for Shorts and Reels), the voice, and whether they have footage or want it found. Then it works, filling any gap with its own choice.
2. The assistant should research the scope (game-research) and get its brief: the talking points, each with its numbers, quotes and moment of footage, and the record of every game.
3. The assistant should bring in the footage: for each game, the longest official highlight cut the league or a team publishes (an extended highlight, condensed game or full-game highlights; game-research gives examples by league) and the press conferences the script will quote, imported by `media.import`, or uploaded where a file is the user's. It then logs it (shot-logging) with two questions of its own: whether play is live, stopped, a celebration or not play at all, and which side fills the shot, read from a frame where a player's name is captioned.
4. The assistant should write the script for one narrator, checked against the record and the log:
   - An open that hooks on the biggest moment in scope, then one segment per talking point, then a close with the takeaway and a sign-off.
   - Each segment makes its point with the numbers (players' lines, plus-minus, the stretch that turned it), a quote with who said it, and, where the footage holds the play, a film breakdown beside its line (film-breakdown).
   - A real person on tape is a sound bite: the narration stops and the clip plays with its own sound.
   - About 150 words a minute. Each stretch stays under the voice generator's length limit.
   - A line the footage contradicts is corrected before any voice is made; a line in the user's own script is reported to them.
5. The assistant should make the voice: one take per stretch, read with the voice's own description checked against the narrator wanted. It imports each take and transcribes it (`media.analyze` `transcript`).
6. The assistant should lay the takes in order on one audio track, each where the one before ends by its own length (`media.get` `duration_seconds`), with each sound bite in its gap. Every shot and title is anchored to a phrase in that take's transcript, as b-roll-coverage anchors its lines.
7. The assistant should cover the narration with footage (b-roll-coverage) and build each film breakdown (film-breakdown). Each stat and quote goes on screen as a title while it is spoken. Game footage carries the broadcast's own commentary, which talks over the narrator and jumps at every cut, so here the footage plays without its own sound under the narration, film breakdowns included; each sound bite plays with its own sound, raised to the voice's loudness.
8. The assistant should set the sound to the QA skill's loudness target for where the video will be posted.
9. The assistant should check the cut: the frames under each film breakdown and title, then the QA skill. It exports and hands over the video with its script, its sources and the paper edit.

## Decision table
| Situation | The assistant should |
|---|---|
| Music carries the piece and no one narrates | make-a-highlight-reel |
| One player is the story (a tribute, an origin story, their rise) | make-a-player-spotlight |
| Posted vertical (Shorts, Reels, TikTok) | Build wide, then reframe each shot to 9:16 (pan-and-scan) |
| A game in scope has no footage the assistant can reach | Talk about it from the record, with the score and stats on screen over related footage, and tell the user which game had none |
| The user gives a script or a recording | Check its numbers against the record and its film moments against the log, report what is wrong, and build on it |
| No official record can be read | Take times and scores from the on-screen graphic alone, and say so with the script |

## Required behavior
- The footage is logged before the script is final.
- No number is spoken that the record or the footage contradicts, unless the user was told.
- The cut is delivered with its script, its sources and its paper edit.
