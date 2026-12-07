---
name: make-a-two-host-sports-podcast
description: Make a two-host sports podcast video with cuttingfloor - two voices talking to each other about a team's recent games (by default a host with the numbers and a former player with the opinions), arguing, cutting in, breaking plays down on film and quoting real people, while footage of exactly what they talk about plays under them with the stats on screen. Use for a podcast-style recap of a team's week, "do a podcast on the Knicks this week up to today", "make a show like CP the Fanchise or Locked On", a two-person breakdown of a game or a series, or a talk show over game footage of any sport.
version: 1
type: playbook
source: system
author: Ken Wiltshire
related: make-a-narrated-sports-recap:extends, overlapping-dialogue:prerequisite, film-breakdown:prerequisite, b-roll-coverage:prerequisite, how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Make a two-host sports podcast

This builds on make-a-narrated-sports-recap: the reference sheet, the logged footage, the checked script, the sound bites and the QA all work as they do there. It adds what a conversation needs: research on every side, two hosts who talk to each other, cut-ins (overlapping-dialogue), plays broken down on film (film-breakdown) and the stats on screen.

## When to use
- A team, a player or a matchup, a stretch of games ("this week", "the last two games", "up to today"), and a request for a show with two people talking about it.

## Prerequisites
- The cuttingfloor MCP server is connected.
- Each game's footage is imported, or reachable as a file, with any press conferences on tape.
- Web access for the research, and a dialogue generator the assistant can reach that performs two speakers in one take. Without one, overlapping-dialogue's decision table covers one file per line.

## Steps
1. The assistant should ask, in one message and only for what the user hasn't said: the team or player, and the dates ("this week up to today" means every game from the last seven days through today's); the length; the hosts' roles and voices, or whether the user wants to choose the voices by ear. Then it works, filling any gap with its own choice (about 15 minutes when no length is given).
2. The assistant should build the reference sheet and log the footage for every game in the range, as make-a-narrated-sports-recap makes its reference sheet and footage log, and research each game in parallel, one brief per angle with its sources: the team's own side (beat writers, its shows and podcasts, the coach's and players' press conferences, word for word), the opponent's side the same way, and national coverage and named voices (analysts, former players, fans), quoted word for word with who said it and where.
3. The assistant should write the script for two hosts, checked against the record and the footage as make-a-narrated-sports-recap checks its script:
   - Roles, unless the user named others: one host brings the numbers and runs the show; the other is a former player who brings the opinions from having played. Each uses a name on air.
   - They talk to each other. They ask and answer, react ("Wait. How long was that?"), disagree and cut in, and each cut-in is written into the script as overlapping-dialogue writes it. A line that would be a speech is split into an exchange.
   - Each claim about a play that the footage can prove is a film breakdown, written beside its line as film-breakdown marks it: the setup, the proving frame and the payoff.
   - A quote from print or a show is read by a host and shown as a title with the speaker's name and outlet.
   - The open is a hook from the latest game, and the close is each host's one fix and the show's sign-off.
   - Spoken length runs about 130 to 140 words a minute, so 15 minutes is about 2,000 words.
4. The assistant should cast the two voices: it reads each candidate's description (gender, age, accent) and picks voices that fit the roles and differ clearly from each other, at the generator's most expressive setting. When the user asked to choose by ear, it records one short exchange with a cut-in for each candidate pair and puts them where the user can play them in place.
5. The assistant should record and lay the conversation (overlapping-dialogue), with each sound bite in its gap as make-a-narrated-sports-recap places its sound bites.
6. The assistant should cover the conversation with footage (b-roll-coverage), with a film breakdown for each one the script marks (film-breakdown). Each stat and quote goes on screen as a title while it is spoken.
7. The assistant should set the sound, measuring with `media.analyze` `loudness` on the timeline: the voices near -16 LUFS integrated, the footage under them as b-roll-coverage sets it, each sound bite raised to the voices' loudness, and the master limited so the true peak stays at or under -2 dBTP.
8. The assistant should check the cut (the QA skill, and overlapping-dialogue's placement check), then export it and hand it over with its script and paper edit.

## Decision table
| Situation | The assistant should |
|---|---|
| No footage of a press conference that is quoted | A host reads the quote, shown as a title with the speaker's name |
| A game in the range has no footage the assistant can reach | Talk about it from the record, with the score and stats on screen over related footage, and tell the user which game had none |
| The user gives a script | Check its numbers against the record and its film moments against the log, and report what is wrong before recording |

## Required behavior
- No number is spoken that the official record contradicts, unless the user was told.
- The hosts answer each other; cut-ins happen only where the script states them.
- The cut is delivered with its script and paper edit.
