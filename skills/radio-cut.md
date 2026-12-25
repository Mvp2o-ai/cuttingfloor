---
name: radio-cut
description: Radio cut with cuttingfloor - build an interview-led story from the interviews' own sound first - select bites in the speakers' own words, string them into the story so the people who were there tell it, and write narration last, only for what nobody says (a date, a place, a bridge between chapters) - then cover the bites with picture, name each speaker, and put opposing accounts of the same event back to back. Use for an interview-led documentary, oral history, "Unsung" or "Behind the Music" style film, a profile told by the people around someone, a company or band history from interviews, or when someone says "let them tell it", "less narration", "the interviews should carry it" or "both sides in their own words".
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: shot-logging:prerequisite, b-roll-coverage:extends, nat-pops:related, make-a-spotlight:related, story-arc:related, how-to-qa-a-video-or-image-edit-before-delivery:related
---

# Radio cut

In an interview-led film the people who were there tell the story and a narrator only bridges. The documentary editor builds it as sound first, the way a radio piece is cut: the bites in order, each long enough to be a thought said whole, with the narration written afterwards to fill only what no one said. Picture goes on last, over a story that already plays with the screen dark.

## When to use
- Interviews (recorded for the film, or found: TV, radio, podcasts, press) hold the story, and the film should sound like the people in it rather than like a narrator.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The interviews imported, with `media.analyze` `transcript` (and `speakers` where a file holds more than one voice), and a log of the other footage (shot-logging).

## Steps
1. The assistant should read every transcript and list the bites: speaker, media, the first and last words, what it is about (the chapter and the event), and whether it is a fact, a feeling, or a story told whole. A bite is a complete thought, typically 5 to 30 seconds, a sentence or a few, never trimmed to its peak words the way a nat pop is.
2. The assistant should order the bites into the story as a table, chapter by chapter, before any narration is written: who tells each beat, and where several people finish one thought in turn. Where people remember the same event differently, their accounts go back to back, each in their own words and at its own length, with no line that settles it.
3. The assistant should write narration last and only for the gaps: a date, a place, a chart position or a sale, a name the viewer needs before someone says it, or the turn from one chapter to the next. Each narration line is one or two plain sentences and hands over to a bite, often mid-thought. A fact a person says on tape is left to them.
4. The assistant should lay the sound out from the table: each bite with `clip.add` `source_words` on an interview track, so it starts and ends on its own words, and the narration on its own track between them. It plays the radio cut back (an audio export or `media.listen` on a quick preview) and cuts any bite that only repeats another.
5. The assistant should open on a tease when the film has trouble to come: a run of short bites over music that names what is ahead (the rise, the money, the fight), ended on a hard line before the title. It is the radio cut in miniature, so it is built from the same table.
6. The assistant should put the speaker on screen first: each bite starts on the person's face long enough to register (about 2 seconds), with a lower third (`title.add`: name and how they fit the story) on their first bite only, then is covered with archive under the rest of the bite (b-roll-coverage). The emotional line of a bite plays on the face, not under archive.
7. The assistant should treat a found interview by its look: a bite from another program carries that program's graphics, so it is pushed in past them or covered while its sound plays on, and it is credited on screen like any other clip.
8. The assistant should score it under the bites lower than under narration, and up only between them; the subject's own records play in their era where they are the story (nat-pops for how the music ducks).

## Decision table
| Situation | The assistant should |
|---|---|
| A story beat nobody tells on tape | One narration line over archive, then back to the people |
| Only one side of a dispute is on tape | Say in narration, plainly, what the other side said and where (a statement, a court filing), never as a bite paraphrased |
| The subject is dead or would not talk | Their own archive interviews are their voice; people around them carry the rest |
| A bite is great but too long | Cut inside it at a sentence end and cover the cut with archive, never through a word |
| Two people say the same thing | Keep the one who was there, or the better-told one; the other goes |
| A short sound with energy (a crowd, a shout, a one-liner from a performance) | That is a nat pop, not a bite: nat-pops |

## Required behavior
- The story plays as sound with the screen dark before any picture is laid.
- Every narration line fills a gap no bite fills.
- Opposing accounts are heard in each side's own words.
- Every speaker is named on their first bite.
