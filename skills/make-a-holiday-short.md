---
name: make-a-holiday-short
description: Make a holiday short with cuttingfloor - phone footage from a holiday or celebration (Christmas, Thanksgiving, Diwali, Eid, Lunar New Year, Hanukkah, a birthday, a New Year's party) turned into a vertical TikTok, Reel or Short that feels like the day - opened on a tease of its best moment, cut tight, the spoken words captioned and the unspoken things named with stickers, one detail pointed at, a record-scratch rewind and replay or slow motion where a moment earns it, sound effects on the moments, festive music under it all, the speech cleaned, one touch of the occasion's look, and an ending that holds the payoff under a greeting. Use when someone sends holiday, family-gathering, dinner, gift-opening, party or celebration clips and asks for a TikTok, Reel, Short or "a holiday video", even when they name nothing else.
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: shorts-style-captions:prerequisite, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite, scoring-to-picture:related, music-auditioning:related, make-motion-graphics:related, speed-ramping:related, rough-cut:related, make-a-highlight-reel:alternative
---

# Make a holiday short

People film a holiday in plain takes: a walk past the food, the gifts being opened, everyone on the couch. Played in the order it was filmed, with only captions on it, it is a tour, not a short. What makes it feel like the day is everything around the footage, and that is what a user asking only for "a TikTok" expects without saying it. The techniques are their own skills (shorts-style-captions for the words, scoring-to-picture or music-auditioning for the music, make-motion-graphics for the graphics); this adds what a holiday short includes.

## When to use
- Clips of a holiday, a celebration or a family gathering, and a request for a TikTok, Reel, Short or a holiday video.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The clips are imported, with a transcript where anyone speaks.

## Steps
1. The assistant should find the payoff before cutting: the one moment the whole short leads to (the main dish, the biggest reaction, the gift that lands, everyone together). Each other moment is one beat on the way to it.
2. The assistant should open on a one-second tease of that payoff, with a hook line at the top that promises it in the user's voice ("wait for the ham", "watch her face"), then go to the start. The hook is never the first clip as filmed.
3. The assistant should cut tight: every pan between subjects, lid-lifting, blur and retake ("let's try that again") goes, and each beat runs about 1.5 to 3 seconds. The length is what the good footage holds, usually 15 to 45 seconds; it is never padded to reach a number.
4. The assistant should caption what is said (shorts-style-captions) and read the captions against the picture and the occasion: a transcript mishears holiday words ("candy ems" for candied yams, "fake" for baked), and names are spelled the user's way. What is shown but not said gets a sticker naming it (the dish, the gift, who it is), popped on with the cut. A sticker names only what the picture or the words make certain: a roast bird can be a turkey or a chicken, so it takes the user's word, a line in the transcript, or a plainer label ("the roast").
5. The assistant should point at the one or two details that deserve it, with an arrow, a circle or a short push-in that lands on the detail (the topping on a dish, the face as the paper comes off), not on every shot.
6. The assistant should give the short one or two of the moves people stop scrolling for, each where it means something, never on every beat: on the moment worth seeing twice, a stop and rewind (a record scratch, the music cut dead, a beat of freeze, a fast reverse, then the moment again in slow motion with a push-in and a line like "wait, look at that"); on the payoff, slow motion that starts exactly as the music's biggest hit lands (speed-ramping). After a stop the music comes back on a bar's downbeat, not mid-phrase.
7. The assistant should put music under the whole short even when the user didn't mention music: festive for this occasion, instrumental, made for the cut (scoring-to-picture) or one with clear rights the user hears first (music-auditioning), never a famous holiday song. Its biggest hit lands on the payoff; it sits low under every spoken line and comes up between them.
8. The assistant should add sound effects on the moments only: a seasonal hit (bells, a chime, a drum) on the hook and on the payoff, a swoosh on the hard cuts, a pop on each sticker, and the payoff's own sound under it (a sizzle, paper tearing, a cheer). Each starts on its frame.
9. The assistant should clean the speech (voice_denoise on each voice clip; a high-pass and a compressor on the voice track) and bring the mix to about -14 LUFS with peaks under -1 dBTP, measured on the export.
10. The assistant should give it one touch of the occasion's look, made once and used throughout: its colours on the stickers and hook, and one ambient layer at the open and the end (snow for a winter holiday, sparkles or lamplight for a festival of lights, confetti for a party). It never covers the subject.
11. The assistant should end on the payoff held (a freeze or slowed last frame) under a greeting in the user's words for the occasion, with the music resolving rather than cut off, held about two seconds so it lands and loops.
12. The assistant should watch the export before handing it over (the QA skill) and say in one line what it chose for the hook, the music and the greeting, so the user can change any of them.

## Decision table
| Situation | The assistant should |
|---|---|
| One continuous take (a walk-through) | Cut it into its subjects; the tease comes from its end |
| No one speaks | Stickers carry the story; music and effects carry the feel |
| Several people and reactions | The reaction is the beat: hold on faces, a push-in on the best one |
| The user names a song | Cut to its beats with the payoff on its drop; tell them a famous song may be muted on upload |
| The occasion isn't said | Read it from the footage and the request; ask only if the greeting would be wrong |
| Warm indoor light | A light correction toward neutral; food and faces look true, never a saturation boost |

## Required behavior
- The short opens on the payoff tease, not on the first clip.
- Music, sound effects, stickers or a callout, one or two moves (a rewind replay, slow motion on the payoff) and the greeting are in it unasked.
- Captions read as the user would say the words, checked against the picture.
- The mix is measured on the export, and the payoff lands on the music's biggest hit.
