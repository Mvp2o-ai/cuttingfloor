---
"cuttingfloor": patch
---

`create.motion` no longer holds every frame it captured until the render ends. Each frame was guarded against the page crashing by a race against a promise that settles only on a crash, and on Node 24 that race kept every frame: a 30 s 1080p card's sandbox climbed past 3 GB and could be killed at its 4 GB limit ("The render's sandbox failed"). The same render now stays flat at about 2.4 GB.
