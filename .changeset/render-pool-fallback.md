---
"cuttingfloor": patch
---

Stills, motion graphics and short voiceovers no longer wait for a render server: they count as short work and start at once. When the render pool can't start a server (no address, the provider's API or limits), the API server runs long jobs meanwhile; a failed start is retried after a wait and alerts once a day.
