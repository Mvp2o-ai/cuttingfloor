---
"cuttingfloor": patch
---

Fix: a call repeated with the same idempotency_key after its job ended in an error now runs again instead of answering the old error. Before, a create.motion that failed in a sandbox restart came back failed on every retry with the same key. One exception: a create.lipsync that sync. labs had already taken (and billed) answers its error again, so a retry never pays the provider twice.
