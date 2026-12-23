# Kazi as a first-party caller (contract v1.4)

Kazi (one-mcp, app.apifunnel.ai) calls cuttingfloor for its users with its own signed token, beside
AuthKit sign-in. Code: `src/kazi-auth.ts`, `src/http.ts` (`kaziCaller`), `Lifecycle.kaziAccount`;
tests: `test/kazi-caller.test.ts`.

## The token
- `Authorization: Bearer <JWT>`, RS256, key by `kid` from `<iss>/api/mcp/auth/jwks`.
- `iss`: one of `CUTTINGFLOOR_KAZI_ISSUERS` (production: `https://app.apifunnel.ai` only).
- `aud`: the adapter's own address. MCP: `https://api.cuttingfloor.ai/mcp`. REST:
  `https://api.cuttingfloor.ai/v1`. A token for one is refused by the other.
- `act: "kazi"`, `sub` (Kazi user id), `iat`, `exp`, with `exp - iat <= 300`.
- `email` with `email_verified: true`; `attended` (missing = false; read, not acted on).
- `credits` (v1.4): the person's spendable Kazi credits when the token was minted. Missing: Kazi
  doesn't meter them (staff, lifetime), so nothing is refused for credits.
- A token that does not verify: 401 `invalid_token`.

## The account
- The WorkOS user with that email, found or made (made: email verified, `plan_reason: made by Kazi`,
  no welcome email). Same library, history and ledger as through ChatGPT or Claude.
- Linked by `sha256(sub)` under the partner name `Kazi`. A Kazi email change moves the person to
  the account of the new email (the link follows the email).
- No verified email: the server answers (discovery works); every tool refuses with `email_unverified`
  (REST 403) and nothing runs. Accounts can't be read just now: `service_unavailable`, retryable
  (REST 503).

## Who pays
Through Kazi, cuttingfloor's plan tags and ledger play no part: Kazi decides who pays. Direct
callers (AuthKit, script keys) are unchanged.
- Making is free. An export or create.* job a Kazi caller starts is marked as Kazi's (job meta
  `payer: kazi`). Its file is released when its finished result is first handed to a Kazi caller
  (`job.get`, `job.get` with `job_ids`, `tasks/get`, `media.get`; not lists or resource reads), at
  its real price, when the token's `credits` cover it. The release is recorded `via: "kazi"` and
  nothing is spent on cuttingfloor's ledger. With too few credits the result is the review copy
  (`watermarked: true`, `release_credits`) until `export.release`.
- `export.release` (files made elsewhere, or short of credits then): price > `credits` refuses with
  `quota_exceeded` (REST 402) and nothing is released.
- The price: MCP result `_meta["ai.apifunnel/credits"]` (number; on `tasks/get`, the task's
  `result._meta`); REST response header `ai-apifunnel-credits`. Present on the call that released a
  file; on `export.release` always, `0` when it was already released (by anyone). The REST body
  stays the OpenAPI result. A file released on either path stays released on the other.
- Kazi results carry no `final_url` (it spends cuttingfloor's credits) and no `credits_left`.
- Kazi's tool list words `export.video` and `export.release` for this, as do its instructions, so
  its contract key differs from the direct one; REST sends each caller's own key.

## Stale tool lists
Each tool's `contract` is the hash of that tool's name and input structure (not its words). The key
never blocks a call: a call runs when its arguments fit the tool as it is now. One carrying an
older key (the tool's arguments changed since the list) also gets a warning as the result's first
text block, and `_meta["cuttingfloor.ai/outdated"]` holds the key it sent; arguments the tool no
longer takes are refused (`bad_request`) with the same warning in the hint. Kazi re-lists when
`_meta["io.modelcontextprotocol/serverInfo"].version` changes, which it does on every release that
changes a tool.
