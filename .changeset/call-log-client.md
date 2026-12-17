---
'cuttingfloor': patch
---

Each call-log line names the app that made the call (its MCP clientInfo name, else its User-Agent's product; `rest` on /v1) and how it signed in, so a failure can be told by app instead of by the account's first app.
