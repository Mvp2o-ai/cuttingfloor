---
"cuttingfloor": patch
---

Fix: keyframed opacity, position, scale and rotation over long ramps render as set. A fade that rose and fell (or any ramp longer than about 100 frames) could come out as a clip hidden for its whole length, or a fade spread over the whole clip.
