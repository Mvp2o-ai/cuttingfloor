---
"cuttingfloor": patch
---

Export file names in any script: `export.video` and `export.timeline` take a `filename` in Arabic, Chinese, accented Latin and so on (before, only ASCII letters, digits, `_`, spaces, dots and dashes, so "رسائل عثمان" was refused). Path and reserved characters, control characters and a leading dot, space or dash are still refused. The default name, made from the timeline's name, keeps its letters in any script instead of falling back to `timeline`.
