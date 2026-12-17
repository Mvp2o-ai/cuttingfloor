---
'cuttingfloor': patch
---

Transcripts and voiceover no longer download a model on first use: the image ships the whisper tiny, base and small models and the Kokoro voice model (from our own pinned image, tools/models). A new server or data root transcribes and speaks at once, and an upstream re-pack can't break voiceover again. Outside the image, whisper downloads from a fixed revision.
