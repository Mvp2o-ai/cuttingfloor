---
"cuttingfloor": patch
---

Fix: a call repeated with the same idempotency_key after its job ended in an error now runs again instead of answering the old error. Before, a create.motion that failed in a sandbox restart came back failed on every retry with the same key.
