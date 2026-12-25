---
"cuttingfloor": minor
---

Tool lists arrive faster: a 2025 client's event-stream answers are gzipped (tools/list ~490 KB to ~80 KB), each schema is converted once per process, and serverInfo.version carries a digest of what the caller is listed (`<release>+<digest>`), so a host can keep a list across connections until it changes.
