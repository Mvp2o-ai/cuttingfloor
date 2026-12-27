---
"cuttingfloor": patch
---

Exports of timelines with many sources use about 40% less memory: each source decodes with the render's share of the cores instead of one thread per core, so long, busy edits no longer run the server out of memory as often.
