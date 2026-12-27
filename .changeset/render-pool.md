---
"cuttingfloor": minor
---

Long renders run on render servers of their own: exports, long analyses, motion and model work wait for a render server (started within a few minutes when none has room) instead of sharing the server that answers calls, so editing stays quick while they run. A deploy no longer cuts a long export, and a job whose render server is lost starts over once on another.
