---
name: film-breakdown
description: Film breakdown with cuttingfloor - prove a point about a play with the play itself - run it in real time for context, freeze and push in on the one frame where the point can be seen (a gesture, a defender's feet, the open man) for as long as the voice talks about it, then let it play on to the payoff. Use when a host, narrator or analyst makes a claim about a play, for "break down the play", "freeze it and show", "run it back", film-room or coaching-tape style segments, or when footage under a voice only illustrates and should prove.
version: 1
type: playbook
source: system
author: Ken Wiltshire
related: shot-logging:prerequisite, speed-ramping:related, b-roll-coverage:related
---

# Film breakdown

The footage is the evidence for what is said. The viewer sees the play start, the picture stops on the instant the voice is talking about and moves in on it, and then the play finishes, so the point and its result are both on screen. It is spent on the claims that need proof, not on every play.

## When to use
- A voice track makes a claim that one moment of a play can show: who called for the ball, where the help defender stood, the closeout that never came.
- A script line that tells the viewer to look ("Watch his feet", "Freeze it", "Run it back").

## Prerequisites
- The play is in the footage and its times are known (shot-logging).
- The voice track is on the timeline and its word times are known (`media.analyze` `transcript`).

## Steps
1. The assistant should mark three things for each breakdown, from the log and the frames (`render.frames` through the play): the setup (a second or two before the action, wide, with the score or clock graphic in frame when the footage has one), the proving frame (the single frame where the claim is visible), and the payoff (the result: the shot going in, the turnover, the open player scoring).
2. The assistant should line the three up with the words: the setup plays under the line that introduces the play, in real time, or slowed (speed-ramping) or run back (`clip.set_speed` `reverse`) where the line says so; the proving frame arrives on the word that names what to see; the hold lasts until the sentence about it ends; the payoff plays in real time under the line that names the result.
3. The assistant should build it from the same source: the setup clip ending on the proving frame, then the hold, then the play from the proving frame on to the payoff. The hold is its own timeline of the same shape: that one frame as a video-only clip held with `clip.set_speed` rate 0 and trimmed (`clip.trim`) to the hold's length, added to the edit as one clip (`clip.add` `nested_timeline_id`). The hold makes the play longer than its source, so the payoff and the shots after it are placed by the voice's word times, and the hold's length is what makes the payoff land on its line. A speed change sets a clip's length in whole frames, so each next clip is placed at the end `timeline.get` reports for the one before; a length worked out by hand can leave a black frame between them.
4. The assistant should move the eye during the hold: a push-in to the thing named (`clip.set_transform` scale and position keyframes on the nested hold clip), and back out to the full frame as the play resumes, so the viewer sees where the action goes next. Keyframes on a retimed clip ride its source, so on a freeze or slow motion in place they barely move; the nested hold plays at normal speed, so its keyframes count from the clip's start as written.
5. The assistant should drop the footage's own sound under the hold and bring it back with the play (`audio.set_gain` keyframes across the hold, down to -100 dB for silence), so the crowd does not freeze with the picture.
6. The assistant should check each breakdown on frames: the held frame shows what the line names (`judge.ask` on the frame with the line as state answers it), and the payoff plays under its line, then watch it in motion on a quick preview export.

## Decision table
| Situation | The assistant should |
|---|---|
| The point is in motion, not a single instant (a cut, a rotation, a sprint back) | Slow motion through it instead of a hold (speed-ramping), then real time to the payoff |
| The point is that something was missing (no closeout, nobody boxing out) | Hold on the frame where it should have happened, pushed in on the empty space or the player left alone |
| The line says "run it back" | The play once in real time, then the setup again into the hold |
| No frame shows the claim clearly | Leave the play in real time and say so to the user, rather than holding on a frame that does not prove it |

## Required behavior
- Each hold sits on a frame that shows what the line says.
- The setup and the payoff play in real time unless the line asks for slow motion or a run-back, so the viewer sees the play happen.
- The voices never move for a hold.
