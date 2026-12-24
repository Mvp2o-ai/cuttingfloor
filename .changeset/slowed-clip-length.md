---
'cuttingfloor': patch
---

A slowed clip plays its whole slowed length in exports and previews. Before, any clip slowed with clip.set_speed (without in-between frames) stopped at its source's own length, so everything after it on that track, picture or sound, played early and out of sync, and the end of the edit went black.
