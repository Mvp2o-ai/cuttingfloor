---
"cuttingfloor": patch
---

audio.set_master now says plainly that its limiter caps the mix's sample peaks before encoding, and that true peaks and lossy exports (AAC, MP3, Opus) can land about a dB above it, measurable with media.analyze loudness.
