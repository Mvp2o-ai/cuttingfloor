---
'cuttingfloor': patch
---

The contract key is per tool: a release refuses only calls to the tools it changed (tools_outdated names the tool), and calls to every other tool keep working from an app's cached list. A call with no key runs when its arguments fit the tool as it is now; unknown arguments are still refused. Kazi's refusal no longer promises new tools in the next message of the same turn.
