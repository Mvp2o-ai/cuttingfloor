---
name: talking-head-explainer
description: Talking-head explainer with cuttingfloor - a presenter on camera beside an existing screen animation or product walkthrough, telling the viewer how to use a feature and what it does, each line landing as its step happens on screen. The animation stays exactly as it is (recorded frame for frame, never rebuilt) and is the hero; the presenter is a companion column; the presenter's lines are retimed against the animation and the animation against the lines; one face and one voice across every generated take; a quick dissolve at each join between takes; an ending that lets the presenter finish; energetic music that changes with the subject. Use when someone asks for a talking head, a presenter or a spokesperson over (or next to) a demo, a motion graphic, a product animation, a screen recording or an onboarding flow, or to turn an existing feature animation into an explainer video.
version: 1
type: playbook
source: system
author: Ken Wiltshire
related: storyboard-before-animate:prerequisite, how-to-qa-a-video-or-image-edit-before-delivery:prerequisite, split-screen:extends, narrated-presentation:related, cut-pauses-ums-and-restarts:related, music-auditioning:related, scoring-to-picture:related, explainer-graphics:related
---

# Talking-head explainer

The animation already exists and already works: the explainer is that same animation with a person beside it who tells the viewer what to press and why it matters, at the moment it happens. It is not a new story, a new cast or a rebuilt screen. What makes it feel produced is the sync between the presenter's words and the screen, one presenter who stays the same person from the first line to the last, joins nobody notices, an ending that breathes and music with some life in it.

## When to use
- An existing animation, motion graphic, screen recording or product walkthrough, and the person wants a presenter explaining it: on a feature's page, a demo page, onboarding, a launch post.

## Prerequisites
- The cuttingfloor MCP server is connected.
- The existing animation found, played and understood: its steps, and the time each beat happens (a button press, a dialog opening, a result appearing). Where it lives in code, its own timing plan gives the beats exactly; otherwise `media.analyze` on a recording of it.
- A way to make the presenter: footage the person sends, or a video model that speaks a quoted line and can continue a clip it made, started from an image (an image model's, or a photo the person sends).
- The numbers below (words a second, frames, seconds, dB) are starting points that worked, not rules: adjust them by eye and ear.

## Steps
1. The assistant should do the recon before asking anything: find the animation the person means, where it is shown (its slot's shape, whether it autoplays muted) and how the videos next to it are hosted, and read the video model's own tool description. Questions are only for what nobody but the person can answer.
2. The assistant should write the script against the animation's beats before generating anything (storyboard-before-animate): one row per line, the beat it lands on and its time. The presenter speaks to the viewer in second person; a step line names the control with its exact on-screen words ("Press Share for discussion"); later lines say what the feature does for them; the last line is the benefit, not a recap. About 2.5 words a second. Lines are grouped into takes at sentence ends, each group under the model's clip length. The person agrees the script and the presenter's look in one review before any take is made, and hears that the video will run a little longer than the animation (the holds and the end card).
3. The assistant should record the animation itself, frame for frame from its source, with a clock that steps one frame per capture so nothing drops or drifts: a page or component through a headless browser whose time is stepped per screenshot (CSS animations paused and seeked to it), or the animation's HTML through `create.motion`, which renders frame-exactly. A real-time screen capture stutters and a rebuild is not the same animation. Recording the source shows its bugs (an element visible that should be hidden): fix the source, not the video.
4. The assistant should make one presenter still to start every take from: centred, with headroom, plain clothes with no marks, a plain background, wide enough that a tall crop of the middle still holds them if the layout uses a column.
5. The assistant should make the presenter as one continuous take: the first clip carries the first lines; every later block of lines continues that same first clip (branching from it, not chaining take after take), so face, room, light and voice stay one person; a continuation comes back with the first clip in front of it, and only its new part is used. A voice laid over a muted presenter reads as dubbed: the voice is their own.
6. The assistant should size each continuation to its line, about 2.5–3 words a second plus any silent beat: a take longer than its line makes the presenter pad (slow delivery, a phrase said twice, a stutter). The prompt says "each word once" and "no subtitles, no captions, no text on screen"; the last take asks for a silent smile after the final word.
7. The assistant should check every take before using it: its transcript against the script word for word (repeats, invented words), the bottom of the frame for burned-in subtitles, the frames for a changed face or room. A failed take is made again, not hidden. A brand name misspelled in the transcript is checked by ear, not assumed wrong.
8. The assistant should sync both sides to the presenter's words. Their in and out points sit in their pauses; the animation is retimed to them: a held frame where they are still mid-line (`clip.set_speed` rate 0), dead time between scenes taken out, typing or reveals sped up where a result must land on its word, the last frame held until they end. Every beat (a press, a dialog, a result) lands on the words that name it. When one take is redone, everything after it is re-anchored.
9. The assistant should lay it out with the animation as the hero: the animation large, the presenter in a narrow column beside it (rounded, a small gap between them) or a corner inset that never covers what the step is about, and the current step's number and title above, unless the animation already labels its steps.
10. The assistant should smooth every join between generated takes: each take starts from the first clip's pose while the one before ends wherever the presenter drifted, so a hard cut jumps their head and hands. A quick dissolve on the presenter clip, 4–6 frames (`transition.add` kind dissolve, mode handles, so nothing after it moves and the sync holds), placed inside their pause, since the dissolve also crossfades their sound. A dip to black flashes the column beside a bright screen; save it for poses that are far apart. The same test applies where the animation skips time mid-scene.
11. The assistant should let it end: the presenter finishes the last line, about 1.5–2 s of their silent smile and the last screen held, then the brand's end card dissolves in (half a second) with its own sound. Nothing fades over the last word.
12. The assistant should score it with energy: instrumental tracks with no vocals, upbeat and in the brand's voice (hip-hop and funk breaks worked for a product explainer) rather than a quiet ambient bed, which reads as a funeral under a product. One track per part of the story where the subject changes (doing it, the other person's side, the result: two or three parts, fewer on a short piece), crossfaded about 1 s at the change; each enters on its groove, not a quiet intro; the last ends on its own ending with the end card. The person picks from a few candidates they can hear side by side (music-auditioning). About 9 dB under the voice: closer crowds the words.
13. The assistant should caption the presenter's words from the script's text at the transcript's word times (the script is right where a transcript mishears names), about seven words a line, broken at sentence ends: a caption file for a page's own player, burned in where there is none. A page video often autoplays muted, so the captions carry it.
14. The assistant should mix to the sibling videos' loudness on the exported file and measure it there: integrated loudness, true peak, the peak of each second (an end card's clap or a swoosh can pass a limiter), and the gap between a music-only stretch and the voice. Then QA against the script (how-to-qa-a-video-or-image-edit-before-delivery) and show the person the cut, with a poster frame, before it replaces the animation.

## Decision table
| Situation | The assistant should |
|---|---|
| The person sends their own presenter footage | Use it; the sync, joins, ending, music and captions steps are the same |
| A line runs longer than its beat allows | Hold the animation's frame or slow its typing; never speed the presenter up or cut their words |
| A take repeats a phrase or stutters but is otherwise good | Cut the repeat in a pause if the join hides it; otherwise make the take again, shorter |
| One take shows subtitles, a logo or a different room | Make it again; don't crop or cover it |
| The column would cover the part of the screen a step is about | Move the inset for that step, or use the column layout |
| No brand end card exists | Hold the presenter's smile and the last screen, then a short fade; ask whether a card should be made |
| The person dislikes the music | Show several candidates side by side and let them pick; they may pick more than one, one per part |

## Required behavior
- The existing animation is recorded as it is, never rebuilt; the presenter explains it, in second person.
- The script and the presenter's look are agreed before any take is generated; questions only for what recon can't answer.
- One presenter, one voice: every take continues the same first clip and is checked before use.
- Every beat lands on the words that name it; every join between takes is a short dissolve in a pause, on handles.
- The presenter finishes the last line and holds before the end card; music is upbeat, changes with the subject and sits under the voice.
