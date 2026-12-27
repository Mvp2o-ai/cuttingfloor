---
"cuttingfloor": patch
---

Long edits with many cross-faded clips no longer run the server out of memory while exporting: a track uses as many render layers as clips play at once, so the renderer keeps only the sources in use open instead of every source it has reached. The picture and sound are unchanged, frame for frame.
