---
'cuttingfloor': minor
---

Fewer editing tools, each one granular. clip.remove, clip.roll, clip.slip, clip.slide, clip.freeze, clip.set_enabled, clip.set_animation, audio.fade and transition.set are gone: range.lift/extract, clip.trim, clip.set_speed, clip.set_transform keyframes, audio.set_gain keyframes and transition.add do the same. clip.set_speed takes rate 0 to hold a frame, and audio.set_gain goes down to -100 dB (silence). Timelines that already carry fades, animation presets, disabled clips or freeze frames load and render as before.
