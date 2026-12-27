---
"cuttingfloor": patch
---

Fix: taps recorded in the play-along view land where they were played even on a busy device. A tap used to be placed with one reading of the audio clock, which a late audio callback could put several milliseconds off.
