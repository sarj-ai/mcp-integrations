# Sarj connector core

Shared TypeScript operations for the private Zapier and Make candidates. No runtime dependency beyond the platform's fetch/AbortController support. Pipedream is deferred by the owner.

From the repository root with Node 22, run `make setup`, `make check` and `make package`. The last command creates local Zapier archives; it does not upload. `make build` compiles the core, copies its generated runtime into Zapier's self-contained upload directory, and generates Make's official VS Code SDK file layout. `--check` generation checks detect stale artifacts.

`contracts/sarj-api.json` pins the relevant paths and schemas from the [public OpenAPI](https://platform-docs.sarj.ai/api-reference/openapi.json). `src/api-types.ts` is generated from it. `node --experimental-strip-types scripts/sync-connector-contract.mts --live` compares the relevant live contract without changing files. To review an update, download the public spec and run `node --experimental-strip-types scripts/sync-connector-contract.mts --input /path/to/openapi.json`, inspect the diff and run the checks.

The catalogue in `src/operations.ts` owns stable keys, bilingual labels/help, field definitions, output samples and error mapping. Zapier imports the generated core; Make's IML files are compiled from the same catalogue and API schema. Make has its own transport and native date watermarks because it cannot execute the fetch client; IML execution still requires a real Make test. Changing an operation requires `make build` and review of both generated adapters.

`SarjClient` accepts an optional transport for platform HTTP hooks or synthetic tests, fixes destination hosts by environment, refuses redirects, has a 12-second request timeout, and never retries writes. Errors expose recognized `error.type`, a safe message and a validated request ID, not arbitrary server messages or credentials. Ambiguous call creation explicitly requires reconciliation. Authentication performs `GET /calls?limit=1`.

Completion polling scans at most three pages of 100 call records. Report polling additionally checks details for at most the latest 20 eligible calls. IDs are deduplicated within a batch; Zapier owns persisted event dedupe. The exported `dedupe` helper is available to adapters with their own state. Bounded windows can miss high-volume bursts, old scheduled calls and late reports; prefer a manually configured dashboard webhook when complete delivery is needed.

Scenario dropdowns separately need `scenarios:read` and Reads admission. Call reads/auth need `calls:read`; call writes need `calls:write`. A known scenario UUID can be supplied without using the dropdown. No organization override, global admission change, separate STT/TTS host, webhook-subscription API or idempotency key is assumed.
