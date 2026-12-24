---
name: narrated-presentation
description: Narrated presentation video with cuttingfloor - slides and the speaker's recording made into a video that feels produced, not a screen recording - a script first that says what is on screen for every line, each slide up exactly while it is spoken about, at least half the slides animated in step with the words (numbers counting up as they are said, points arriving as they are named, bars growing as they are described, a highlight on the thing being discussed), still slides where stillness reads better, real-world photos here and there, chapter cards between the parts, subtitles in the audience's language, and quiet music under the voice. Use when someone sends slides (a deck, PNGs, a PDF made into images) and a recording, or slides and a script for a voiceover, and wants a thesis or dissertation video, a defense, a lecture, a conference or research talk, a course module, a webinar replay or a pitch made into a video to share.
version: 2
type: playbook
source: system
author: Ken Wiltshire
related: storyboard-before-animate:prerequisite, explainer-graphics:extends, make-motion-graphics:related, cut-pauses-ums-and-restarts:related, scoring-to-picture:related, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite
---

# Narrated presentation

Slides put up one after another under a voice look like a screen recording. A narrated presentation that people watch to the end is produced: the picture moves with the voice, so the viewer sees each idea at the moment it is said. The speaker's words decide everything: when a slide comes up, when a number lands, when a point appears. The slides are the source of the look and the content, never a reason to stop moving.

## When to use
- Slides and a recording of the talk (or slides and a script to voice), and the person wants a video to share: a thesis or dissertation, a defense, a lecture, a research or conference talk, a course module, a pitch.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The recording imported with `media.analyze` `transcript` (word times) and `speech` (where the pauses are).
- Each slide imported and looked at, so its words, numbers and charts are known.

## Steps
1. The assistant should write the script before building anything: the talk's transcript in order, one row per sentence, with its time and what the viewer sees during it: which slide, which element on that slide arrives or moves on which word, any photo or card. This is the storyboard for the piece (storyboard-before-animate). A slide with a number, a chart, a list or a diagram gets its motion written in here; a sentence that makes a claim about the world gets a photo written in here.
2. The assistant should put each slide up exactly while it is spoken about: it comes up on the first words about it, not at the end of the previous pause, and stays until the talk moves on. Long pauses are shortened to a natural breath; words are never cut (cut-pauses-ums-and-restarts).
3. The assistant should animate at least half of the slides, rebuilt in HTML with the slide's own look (its colours, type, layout) so the animated version could be the still. The slide's frame (its heading, labels, axes) is up from its first frame, so the viewer never sees an empty slide; what moves is what the voice is saying:
   - a number counts up (or down) to its value, landing on the word that says it;
   - a list's points arrive one by one as each is named, never all at once;
   - bars grow, lines draw and arrows extend as they are described;
   - a highlight, pointer or circle marks the result being discussed; the key finding is built on screen, not shown finished;
   - a diagram builds part by part in the order the speaker explains it.
   The motion craft (easing, offsets, holds) is make-motion-graphics' and explainer-graphics'. Each animated slide is rendered at exactly its time on screen and put in its still's place (`clip.replace`), so the timing the script set never moves.
4. The assistant should leave some slides still: the title, a quote, references, thanks, or a slide the speaker dwells on without pointing to parts. A still that stays up long gets a slow push in so the picture never freezes.
5. The assistant should bring in real-world photos here and there, where the talk makes a claim about the world (the place studied, the people, the thing measured): a few, each over the sentences it supports, with a slow push in. They come from the person (their fieldwork, their lab, their sources): when they sent none, the assistant asks for a few, or offers the video without and says photos would lift it. A photo carries no text or logos and never stands in for data.
6. The assistant should mark the structure with chapter cards between the parts (introduction, method, findings, conclusion, or the talk's own parts), two or three seconds each, in the speaker's language, and in the audience's too when they differ. A card sits in the pause where the talk turns to its next part: the recording is split in that pause and the card plays between the halves, with the music carrying it, so no word is lost.
7. The assistant should add subtitles in the audience's language (the committee's, the course's), burned in or as a file, timed to the words.
8. The assistant should put quiet music under the voice: a bed with no tune competing with the words, low enough that every word is clear, rising a little on the chapter cards and resolving at the end (scoring-to-picture, or music the person sends).
9. The assistant should keep it honest: illustrative or example data stays labelled as such, every number on screen matches what is said, and the speaker's claims are not made stronger by the graphics.
10. The assistant should check the result against the script with the QA skill before delivering: each slide's change against its first words, each animated element against its word, the subtitles against the speech, the loudness.

## Decision table
| Situation | The assistant should |
|---|---|
| A slide is a wall of text | Bring its points in one by one as they are said, or pull out the one line the speaker stresses and build that |
| The speaker talks about one slide for a long time | Animate across the whole stretch (points arrive, then a highlight moves), or cut to a photo and back |
| A slide holds a chart | Build the chart as it is described; the bar or point that matters arrives last, with its highlight |
| Slides and a script, no recording | Voice the script (`create.voiceover`) and build to its word times the same way |
| The talk is in one language and the audience reads another | Chapter cards in both, subtitles in the audience's |
| The person asks for no motion | Still slides timed to the words, with slow push ins; motion is the default, not a rule |

## Required behavior
- The script comes first and says, for every sentence, what is on screen.
- Every slide change and every animated element lands on the words it belongs to.
- At least half the slides move with the voice unless the person asks otherwise; some stay still.
- Words are never cut; illustrative data is labelled; numbers on screen match what is said.
