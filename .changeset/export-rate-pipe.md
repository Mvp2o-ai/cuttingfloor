---
"cuttingfloor": patch
---

An export with a new frame rate (or a GIF) no longer writes a lossless copy to disk first: it streams straight into the encoder, so a long one can't fill the server's disk. Every export also stops before the disk runs short (CUTTINGFLOOR_DISK_RESERVE_GB, 10 GB by default).
