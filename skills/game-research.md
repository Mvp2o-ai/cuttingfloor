---
name: game-research
description: Game research for a sports video with cuttingfloor - gather the record, the coverage and the quotes for one game, one team's stretch of games, one player's story or a whole league's week, from the league's own data, each team's own sources (its beat writers, its team podcast or show, its fan blog, its press conferences) and national coverage, with every number from the official record and every quote word for word, and settle the talking points before a script is written. Use before scripting a game recap or breakdown, "last night's Knicks game", "the Knicks this week", "this week in the NFL", a team's trend or any video that talks about real games, or when someone asks to research a game, a team or a league's week, in any sport.
version: 4
type: playbook
source: system
author: Ken Wiltshire
---

# Game research

The scope decides what is gathered: one game is researched through both teams' own sources and national coverage; a team's stretch is that for every game in it; a league's week starts from national coverage to find the stories, then goes to the teams in them. The research ends with talking points, each with its numbers, its quotes and the moment of footage that can show it.

## When to use
- Before writing the script of any video that talks about real games.

## Prerequisites
- Web access, and a way to read video transcripts (for press conferences and team shows), such as a YouTube transcript service.
- The scope: the sport, the subject (one game, one team over dates, or the league over dates) and the dates.

## Steps
1. The assistant should list the games in scope from the league's own schedule: every game the team or the player played in the dates, or every game in the league for a league's week. "Up to today" includes today's finished games.
2. The assistant should gather the official record of every game, in parallel, one sub-agent per game: each player's line (minutes, scoring, shooting, the sport's counting stats, plus-minus where the sport keeps it), the play-by-play with its clock, the result, the injuries and the league's or the wire service's recap. Every number later spoken comes from here. For any sport, the official record is the league's or organiser's own data (its API or game pages), with a reference site as the fallback (Example sources below).
3. The assistant should gather the coverage for the scope, in parallel, one sub-agent per angle, each returning facts with their source and date, and quotes word for word with who said them, where and when:

   | Scope | Angles, one sub-agent each |
   |---|---|
   | One game | The record (step 2); each team's own side: its beat writers, its team site and press conferences, its team podcast or show, its fan blog; national coverage |
   | One player | The player's record over the scope (every game's line, the milestones and where they rank); the story before the league: hometown, family, schools, rankings, college, the draft, in that player's and family's own words; each team's side on the games that define them; national coverage of them |
   | One team over a stretch | The same for every game in it, plus coverage of the stretch itself: the streak, injuries, lineup changes, trade talk |
   | A league over dates | National coverage first: roundups, power rankings, the league's own notes, national shows; then, for the teams in the stories found, each team's own side as for one game |

4. The assistant should take quotes word for word only from a recording (a press-conference video, a show) checked against a text recap, or from a text recap that quotes the person. Machine captions are not exact: a quote taken from them is checked against the recording, imported (`media.import`) and transcribed (`media.analyze` `transcript`), before it is used. A social post is quoted from the post itself or a screenshot of it, with the account and the date; an outlet's retelling of a post is not the post, and a caption is the words of the account that posted it, not of the player it shows.
5. The assistant should choose the talking points: the stories the coverage keeps returning to, and what the record shows that the coverage missed. For a league's week, the biggest stories across the league; for one game or one team, the moments that decided it and the players who made them. Each talking point is written up with its numbers, its quotes and the moment of footage that can show it (game, period and clock).
6. The assistant should hand over the brief: the talking points in order, each with its sources, and the record of every game.

## Example sources
Examples to start from, not a limit: the assistant searches beyond these for anything else that covers a need, finds each one's current address at the time, and uses another when one fails or is missing.

| Need | NBA | MLB | NHL | NFL |
|---|---|---|---|---|
| Record and play-by-play | NBA.com game pages; ESPN; Basketball-Reference | MLB Stats API; Baseball-Reference | NHL API and game reports; Hockey-Reference | NFL.com game center; ESPN; Pro-Football-Reference |
| Advanced stats | NBA.com stats; PBPStats; Cleaning the Glass | Baseball Savant (Statcast); FanGraphs | MoneyPuck; Natural Stat Trick; Evolving-Hockey | nflverse (EPA, success rate); Next Gen Stats; PFF |
| Injuries and lineups | NBA injury report; Rotowire | MLB.com injury report; FanGraphs RosterResource | Daily Faceoff line combinations | NFL.com injury reports; Ourlads depth charts |
| Quotes in text | AP recap; team site | MLB.com recap; AP | NHL.com recap; AP | Team site game report; AP |
| Press conferences on tape | Team and regional network YouTube channels | MLB.com postgame clips; team channels | Team YouTube channels | Team sites and YouTube channels |
| Beat and local | The Athletic; local papers; Google News for the team | MLB.com team news; The Athletic; local papers | The Athletic; local papers; Google News for the team | The Athletic; local papers; Google News for the team |
| National | ESPN; The Ringer; Yahoo Sports; Bleacher Report | ESPN; CBS Sports; MLB Network | ESPN; The Hockey News; Sportsnet; TSN | ESPN; NFL.com; CBS Sports; The Ringer |
| Team show | Locked On {Team} | Locked On {Team} | Locked On {Team} | Locked On {Team} |
| Fan view | SB Nation team blog; team subreddit | SB Nation team blog; team subreddit | SB Nation team blog; team subreddit | SB Nation team blog; team subreddit |
| Longest official footage | Extended highlights (NBA and team YouTube) | Full-game highlights; condensed game (MLB YouTube) | Condensed game (NHL.com, NHL YouTube) | Condensed game (NFL YouTube, NFL+) |
| Cap and moves | Spotrac; Basketball-Reference contracts | MLB Trade Rumors; Spotrac | PuckPedia; CapWages | Over the Cap; Spotrac |

For a sport not listed (soccer, tennis, golf, racing, fighting), the assistant finds the same needs for it: the league's or organiser's official record, its advanced data, each side's own coverage and shows, national coverage, press conferences on tape and the longest official footage.

## Decision table
| Situation | The assistant should |
|---|---|
| A source refuses a plain fetch or comes back empty | Use the site's own data API, a page-rendering extractor, or another source for the same need |
| A paywalled article (The Athletic) | Use its headline and byline to find the story elsewhere; quote only what is readable |
| Two sources disagree on a number | Use the official record and note the other |
| The assistant cannot start sub-agents | Run the same angles one after another, the record first |

## Required behavior
- Every number comes from the official record.
- Every quote is word for word, with who said it, where and when.
- The talking points come with their sources.
