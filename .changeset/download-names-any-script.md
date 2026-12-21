---
"cuttingfloor": patch
---

A download named in any script now arrives under its name: the server's own links (and HEAD on any link) sent the raw name in `Content-Disposition`, which a header cannot hold, so an export named "رسائل عثمان" failed with a 500. The name now goes as UTF-8 beside an ASCII stand-in, as bucket links already did.
