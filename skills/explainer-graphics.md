---
name: explainer-graphics
description: Explainer graphics with cuttingfloor - the overlays that make an idea visible over the picture under a narration - a stat card for a number, a callout box that zooms to a detail, an outline that compares two scales, a count or clock that turns a huge number into one a person can feel, a numbered diagram for each analogy, a source with its sentence highlighted, and chapter cards - an equation built term by term, a plot or a what-if scenario drawn from numbers the assistant computed, every number checked before it is drawn. Use when a narration explains how something works or how big, small, fast or far something is (science, space, engineering, technology, medicine, money, maths), when a number or a mechanism needs to be seen to be understood, or when someone asks for "graphics", "overlays", "infographics", "show the math", "visualize the numbers" or "callouts" on a video.
version: 5
type: playbook
source: system
author: Ken Wiltshire
related: make-motion-graphics:prerequisite, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite, storyboard-before-animate:related, b-roll-coverage:related
---

# Explainer graphics

A narration that explains needs the viewer to see what it says: the number, the scale, the mechanism, the proof. Each graphic shows one idea, arrives on the word that names it and leaves when the narration moves on. Graphics support the footage: they ride over it wherever the picture shows what the graphic is about, and take the full frame only for what no footage can show. Graphics are made with `create.motion` (moving, transparent over the picture) or `create.still` (a card or a still diagram), each scene built the way make-motion-graphics builds one, and laid on video tracks above the picture.

## When to use
- A narration with its word times (`media.analyze` `transcript`), and lines in it that carry a number, a comparison, a mechanism or a claim a viewer would doubt.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The narration's script with the source of every number and claim, and the picture under it (b-roll-coverage).
- A way to compute: the assistant's own code execution for formulas, scenarios and the data a graphic draws.

## Steps
1. The assistant should mark every line of the script that needs a graphic and pick its kind. A line needs one when it holds a number, compares two sizes, describes how something works, makes a claim the viewer might doubt, or opens a new part; a run of narration with none of these plays over the picture alone. Each graphic is placed over the footage when the footage shows what it is about (a stat card over the thing measured, a callout on a frame of the footage, a plot inset beside the sky it describes), full frame only when nothing filmed shows it. The kinds:
   - Stat card: one number, its unit and a label of a few words ("1,000,000,000× dimmer than its star"); a large figure with a small label under it, in a fixed corner over the picture darkened behind it, counting up or arriving on the word.
   - Callout: where to look in a picture; a thin box drawn around the detail, then the picture pushes in until the box fills the frame, the rest darkened or blurred while the box holds.
   - Scale outline: how big one thing is beside another; the smaller thing's outline drawn to scale over the larger, each labelled; tiling the small outline across the large shows "it would take 100 of these".
   - Human-scale count: a number too big to feel, turned into something countable (seconds, years, people, football fields), with a clock or a row of boxes filling as the narration says it.
   - Diagram: how something works, or an analogy; a full-frame scene of its own, built up part by part as the narration names each part, labelled in the narration's words.
   - Steps: a chain of reasoning; a step number that stays in a corner while the step is told, so the viewer keeps their place.
   - Source: a claim the viewer might doubt; the real page (an article, a paper, a press release) with its sentence highlighted as it is read.
   - Chapter card: a new part; its number and title over a frame of its subject, for a second or two.
   - Equation: a formula the explanation rests on, built term by term as the narration names each term, then the real values dropped in and the result arriving.
   - Scenario: two outcomes side by side or one after the other (with and without, now and in ten years), each drawn from the computed numbers of step 2.
   - Plot: a quantity changing (over time, distance or size), its line drawn as the narration describes it, axes labelled with units, the point that matters marked.
   - Label: a fact about what is on screen, a few words in the fixed corner ("1.3 billion pixels"), on for as long as the picture it names.
2. The assistant should work the maths itself before anything is drawn, in code where it can, and let the results decide the graphics:
   - The formulas behind the explanation, written out with each symbol's meaning and unit, and run with the real values from the sources.
   - Scenarios that show why it matters: what happens without it, at twice the size, over a day or a year, at the edge of what it can do ("if the clocks weren't corrected, the error after one day would be about N km"). Each scenario's inputs and result go in the notes.
   - The data a graphic will draw (a curve, a sequence of positions, a count over time), computed as numbers and handed to the `create.motion` page as data, so the motion follows the maths, not an eased guess.
   - A check of every result against something known: its order of magnitude, and the figure a primary source publishes for the same thing. When the two disagree, the difference is an input (an average where the source used an extreme, a different date or unit), found and fixed, not hedged in the narration. A rounded number is said and shown as "about"; the number on screen, the number spoken and the number in the source or the computation agree.
   The arithmetic, formulas and scenarios go in the script notes beside the line, so a reviewer can redo them.
3. The assistant should fix one look for the whole piece before the first graphic: one typeface, one accent colour, one corner for stat cards and labels, one style for diagrams, a different look from the picture's, so the viewer reads them as the narrator's notes and not as part of the image. Diagrams keep one style for the whole piece (a hand-drawn sketch on grid paper, flat shapes, or line art) and are numbered ("1 / 3") so the viewer knows how many there are.
4. The assistant should lay the narration out first, then time every graphic from it: each line's start on the timeline plus a word's time in that line's transcript, less the graphic's own start, is when that graphic's element arrives. It arrives on the word that names it and leaves before the next idea, at least 2 s on screen for a viewer to read a number and its label. One `create.motion` page can carry a run of related lines (a page per idea, within its 30 s limit), each element keyed to its word. A graphic over the picture is `transparent: true` and stays inside the title-safe area (5% from every edge); a diagram or chapter card is full frame. A callout on a still puts the still inside the page as an asset, with the push-in and the box animated together so they stay registered; the push stops where the still's own pixels still fill the frame (a 750 px image holds about 2× at 1080p) and is framed so no edge of the image comes into view.
5. The assistant should lay the graphics on their own video tracks above the picture with `edit.batch`, one track for overlays and one for full-frame scenes, and darken the picture under a stat card or label (`filter.add` on that stretch, or a gradient in the overlay) so the text reads on any image.
6. The assistant should QA each page as soon as it renders, before it goes on the timeline, with the QA skill (how-to-qa-a-video-or-image-edit-before-delivery), the lines the page illustrates being its acceptance list: `render.frames` of the media at each element's cue and between cues. The text is whole and readable at the size it will be watched (a phone for Shorts); nothing overlaps (a label on a disc, a card on a label the source image already carries); each number matches the script; a moving part is where the narration says it is at that word; and the picture does not say something the narration doesn't (two discs overlapped at their average sizes show a ring of fire just before the line says "total"). A fix is a re-render of that page only. `judge.ask` on the frames can read back every number on screen to compare with the script.
7. The assistant should QA the assembled graphics the same way, on the timeline, at the start, middle and end of every graphic, and footage it did not make across its whole range: agency and news footage often carries its own titles burned into the picture, so a stretch with a title is replaced by a clean one, or by a clean frame held with `media.import` `still` and a slow push.

## Decision table
| Situation | The assistant should |
|---|---|
| A number with no source | Find one or cut the number; a graphic never shows a figure the assistant made up |
| Two numbers in one line | One card for the one the viewer must remember; the other is said, not shown |
| A mechanism needs several steps | One diagram that builds up, not a new scene per step |
| No real picture of the thing exists (too small, too far, never photographed) | A diagram or a clearly drawn illustration, labelled as an illustration |
| Vertical video | The same graphics laid out from the centre, cards in the lower third above the captions, text larger |
| A source page is behind a login or a paywall | Show the public page that states the same fact, or say the source in a label |

## Required behavior
- Every number on screen comes from a source or from a computation in the script notes, and matches what is said; a plot or simulation moves by computed data.
- Illustrations are never passed off as real images; real images keep their credit.
- One look for every graphic in the piece.
