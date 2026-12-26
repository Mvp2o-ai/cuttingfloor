---
"cuttingfloor": patch
---

`create.motion` and `create.still` pages can use WebGL (three.js and WebGL canvases) again. The renderer has no GPU, and its Chromium now draws WebGL in software instead of failing with "Could not create a WebGL context".
