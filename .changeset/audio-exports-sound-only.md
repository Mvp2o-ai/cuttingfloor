---
"cuttingfloor": patch
---

Fix: WAV and MP3 exports render only the sound tracks. No picture is opened, decoded or composited, so audio exports of busy timelines take a fraction of the time and memory, with the same sound sample for sample.
