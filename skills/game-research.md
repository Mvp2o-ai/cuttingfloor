---
name: game-research
description: Game research for a sports video with cuttingfloor - gather the record, the coverage and the quotes for one game, one team's stretch of games or a whole league's week, from the league's own data, each team's own sources (its beat writers, its Locked On show, its fan blog, its press conferences) and national coverage, with every number from the official record and every quote word for word, and settle the talking points before a script is written. Use before scripting a game recap or breakdown, "last night's Knicks game", "the Knicks this week", "this week in the NFL", a team's trend or any video that talks about real games, or when someone asks to research a game, a team or a league's week, in any sport.
version: 1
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
1. The assistant should list the games in scope from the league's schedule (the sources table below): every game the team played in the dates, or every game in the league for a league's week. "Up to today" includes today's finished games.
2. The assistant should gather the official record of every game, in parallel, one sub-agent per game: each player's line (minutes, scoring, shooting, the sport's counting stats, plus-minus where the sport keeps it), the play-by-play with its clock, the result, the injuries and the league's or the wire service's recap. Every number later spoken comes from here.
3. The assistant should gather the coverage for the scope, in parallel, one sub-agent per angle, each returning facts with their source and date, and quotes word for word with who said them, where and when:

   | Scope | Angles, one sub-agent each |
   |---|---|
   | One game | The record (step 2); each team's own side: its beat writers, its team site and press conferences, its Locked On show, its fan blog; national coverage (Sources, National row) |
   | One team over a stretch | The same for every game in it, plus coverage of the stretch itself: the streak, injuries, lineup changes, trade talk |
   | A league over dates | National coverage first: roundups, power rankings, the league's own notes, national shows; then, for the teams in the stories found, each team's own side as for one game |

4. The assistant should take quotes word for word only from a recording (a press-conference video, a show) checked against a text recap, or from a text recap that quotes the person. Machine captions are not exact: a quote taken from them is checked against the recording, imported (`media.import`) and transcribed (`media.analyze` `transcript`), before it is used.
5. The assistant should choose the talking points: the stories the coverage keeps returning to, and what the record shows that the coverage missed. For a league's week, the biggest stories across the league; for one game or one team, the moments that decided it and the players who made them. Each talking point is written up with its numbers, its quotes and the moment of footage that can show it (game, period and clock).
6. The assistant should hand over the brief: the talking points in order, each with its sources, and the record of every game.

## Sources
Each works for every team in its league; when one fails, the next source in its row covers the same need. ESPN's JSON API has the same shape in all four leagues: `site.api.espn.com/apis/site/v2/sports/{basketball/nba, baseball/mlb, hockey/nhl, football/nfl}/` with `teams/{abbr}/schedule`, `summary?event={id}` (box score, plays, injuries, recap), `news?team={id}`, `injuries`; espn.com's own pages come back empty to a plain fetch.

| Need | NBA | MLB | NHL | NFL |
|---|---|---|---|---|
| Record and play-by-play | ESPN API; NBA.com game pages (`nba.com/game/{away}-vs-{home}-{gameId}/box-score`, data in `__NEXT_DATA__`); Basketball-Reference | MLB Stats API (`statsapi.mlb.com/api/v1/game/{id}/boxscore`, `/feed/live`, `/winProbability`); Baseball-Reference | NHL API (`api-web.nhle.com/v1/gamecenter/{id}/boxscore`, `/play-by-play`; follow redirects); NHL game reports and shift charts | ESPN API (drives, down and distance) |
| Advanced stats | NBA.com stats (needs a rendered page); PBPStats API; Basketball-Reference lineups and on/off | Baseball Savant (`/gf?game_pk={id}`, Statcast CSV); FanGraphs | MoneyPuck game CSV (expected goals); Hockey-Reference (Corsi) | nflverse data releases (EPA, success rate, snap counts, Next Gen Stats) |
| Injuries and lineups | NBA injury report PDFs; ESPN injuries | MLB.com injury report; FanGraphs RosterResource | Daily Faceoff line combinations; ESPN injuries | NFL.com injuries; Ourlads depth charts |
| Quotes in text | AP recap on the NBA.com game page | MLB.com recap; ESPN summary (AP) | NHL.com recap (`forge-dapi.d3.nhle.com/v2/content/en-us/stories?tags.slug=gameid-{id}`); ESPN summary (AP) | Team site game report; ESPN summary |
| Press conferences on tape | Team and regional network YouTube channels | MLB game content API (`/game/{id}/content`: postgame clips) | Team YouTube channels | Team sites and YouTube channels |
| Beat and local | The Athletic team pages (headlines; articles paywalled); local papers | MLB.com team news; local papers | Google News search feed per team | Google News search feed per team (`news.google.com/rss/search?q="{Team}"+when:2d`) |
| National | ESPN news API; The Ringer; Yahoo Sports | ESPN news API; CBS Sports | ESPN; The Hockey News | ESPN news API; NFL.com |
| Team show | Locked On {Team} (YouTube) | Locked On {Team} | Locked On {Team} (YouTube and podcast feed) | Locked On {Team} |
| Fan view | SB Nation team blog (feed at `/rss/index.xml`); team subreddit | SB Nation team blog | SB Nation team blog | SB Nation team blog |
| Longest official footage | Extended highlights, about 10 min (`@NBA`, team channels) | Full-game highlights, about 24 min (`@MLB`); condensed game | Condensed game, about 10 min (NHL.com, `@NHL`) | Condensed replay, about 45 min (`@NFL`) |
| Cap and moves | Spotrac (rendered page); Basketball-Reference contracts | MLB Trade Rumors team feed; Stats API transactions | PuckPedia (rendered page) | ESPN transactions API |

## Decision table
| Situation | The assistant should |
|---|---|
| A source refuses a plain fetch (Reddit, Pro-Football-Reference, Natural Stat Trick, Spotrac) | Use the source's API or a page-rendering extractor where one is listed, or another source for the same need; Reddit needs a signed-in Reddit connection |
| A paywalled article (The Athletic) | Use its headline and byline to find the story elsewhere; quote only what is readable |
| A sport not in the table (soccer, tennis, golf, racing, fighting) | Find the same needs for it: the league's or organiser's official record, its advanced data, each side's own coverage and shows, national coverage, press conferences on tape, the longest official footage |
| Two sources disagree on a number | Use the official record and note the other |
| The assistant cannot start sub-agents | Run the same angles one after another, the record first |

## Required behavior
- Every number comes from the official record.
- Every quote is word for word, with who said it, where and when.
- The talking points come with their sources.
