---
"cuttingfloor": patch
---

Long edits with many speed-changed clips (beat-matched mixes, slow motion) no longer run the server out of memory while exporting: once the render has passed a retimed clip, its source is released instead of staying open to the end. The picture and sound are unchanged.
