---
"cuttingfloor": patch
---

Fix: clip.set_speed with interpolate blend at rates such as 0.55 no longer renders a black "INVALID" frame on camera footage; an in-between copy that comes out empty now fails its job with an error instead of playing.
