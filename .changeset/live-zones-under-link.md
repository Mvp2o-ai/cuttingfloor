---
"cuttingfloor": patch
---

score.play's instrument sounds are reachable only under the live link: zones.json and each zone's FLAC now sit at `/v1/score.feed/<token>/music/<name>/…`, answer only while the link lasts and only for instruments its score plays, and are sent with `Cache-Control: no-store`. The public `/v1/music/…` addresses are gone.
