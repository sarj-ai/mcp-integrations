# Sarj AI for Zapier

Existing app **252893**, public-release source candidate **1.1.2**. The uploaded 1.1.1 version remains private. This candidate retains all three public triggers, four searches and three call actions while restricting authentication to production. No public directory listing or completed provider review is claimed.

From the repository root with Node 22, run `make setup`, `make check` and `make package`. The native build creates `integrations/zapier/build/build.zip` and `source.zip`. It bundles the typed adapter to the root `index.js` required by Zapier's cloud wrapper, then extracts the ZIP and tests its standalone runtime with synthetic intercepted HTTP requests. Core/CLI are pinned together. Build commands do not upload or create an active Zap.

The existing `new_call`, `call`, `transcript` and `analysis` keys are retained. New Call still means record creation. New Call Completed filters final statuses (including failed/cancelled/expired). Call Report Ready checks actual report presence. Place Outbound Call, Cancel Scheduled Call, Reschedule Call and Find Calls use the shared connector core. The scenario dropdown is hidden as a standalone event.

Use a production organization-scoped API key in the password authentication field. Authentication and reads need `calls:read`; writes additionally need `calls:write`; the optional scenario dropdown additionally needs `scenarios:read` plus Reads admission. A known, authorized UUID can be entered manually. This candidate rejects existing Dev or Preview connections before sending credentials. Private 1.1.1 connections are not migrated or changed by this source preparation.

In the Zap editor, choose **Sarj AI**, select the event you need, enter your organization name as the connection label, and connect the production key. The label is not sent to Sarj and does not choose an organization or change permissions. Use only an organization and records you are authorized to share with Zapier. For a search, select or enter the Call ID; use **Find Calls** with a status, scenario or creation-time filter to locate older records. For **Place Outbound Call**, select or enter an authorized Scenario ID, use an E.164 phone number, and optionally provide scenario variables and a future ISO 8601 schedule with its timezone. Cancellation and rescheduling apply only to eligible scheduled calls. The API remains responsible for permissions, feature eligibility and booking conflicts.

New Call polls the latest 100 records. Completion/report polling scans at most three pages (300 records); report polling inspects up to the latest 20 eligible details. Zapier deduplicates IDs. High volume, older scheduled calls or delayed reports outside those windows can be missed. Report values may remain absent permanently after processing is skipped or fails. Sarj has no webhook-subscription API, so this app has no REST Hook trigger.

**Call creation can incur telephone charges.** There is no call-creation idempotency-key support. On an ambiguous timeout, network error, redirect, server error or malformed success, stop and reconcile recent calls by scenario, phone and creation time before retrying. Preserve the returned ID, schedule and booking outcome, including when Sarj retains an existing booking. Call actions never initiate an automatic retry in the client.

Triggers export bounded metadata, without phone numbers, transcripts or reports. Explicit searches can transfer confidential content to Zapier and later steps; use approved destinations. STT/TTS are omitted because they need separate credentials/hosts.

Offline tests intercept all HTTP requests and prohibit real network connections. They cover production routing, auth and HTTP failures, polling, searches, call actions, pagination, and ambiguous creation responses. Existing private-version Dev test evidence does not verify this production candidate. A real production connection, permanent usable reviewer login and provider-required successful live Zaps remain release gates; live Zaps, real calls, broader test keys and spending remain held. Do not change those holds to complete a local build. The former Dev test admission and temporary key have been cleaned up.

[API documentation](https://platform-docs.sarj.ai/api-reference/overview) · [Support](https://sarj.ai/contact) · [Privacy](https://sarj.ai/privacy) · [Terms](https://sarj.ai/terms)

## Release validation

Version 1.1.2 retains the full private 1.1.0 feature set with the shared Standards fixes and production-only authentication. Run `make package` before publication. Preserve the native build and source ZIP hashes with the source commit. The connection label uses the organization name supplied by the user, since the API auth check does not return an account name. Publishing an integration does not turn on a Zap or authorize live telephone calls.
