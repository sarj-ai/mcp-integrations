# Sarj AI for Zapier

Private app **252893**, source candidate **1.1.0**. This continues the existing private 1.0.1 integration. Upload requires owner approval; no public directory listing is claimed.

From the repository root with Node 22, run `make setup`, `make check` and `make package`. The native build creates `integrations/zapier/build/build.zip` and `source.zip`. Core/CLI are pinned together. Build commands do not upload or create an active Zap.

The existing `new_call`, `call`, `transcript` and `analysis` keys are retained. New Call still means record creation. New Call Completed filters final statuses (including failed/cancelled/expired). Call Report Ready checks actual report presence. Place Outbound Call, Cancel Scheduled Call, Reschedule Call and Find Calls use the shared connector core. The scenario dropdown is hidden as a standalone event.

Use a matching environment and an organization-scoped API key in the password auth field. Authentication and reads need `calls:read`; writes additionally need `calls:write`; the scenario dropdown additionally needs `scenarios:read` plus Reads admission. A known, authorized UUID can be entered manually. Public launch must use production endpoints: the existing environment selector is retained for private testing and must be narrowed before a public submission.

New Call polls the latest 100 records. Completion/report polling scans at most three pages (300 records); report polling inspects up to the latest 20 eligible details. Zapier deduplicates IDs. High volume, older scheduled calls or delayed reports outside those windows can be missed. Report values may remain absent permanently after processing is skipped or fails. Sarj has no webhook-subscription API, so this app has no REST Hook trigger.

**Call creation can incur telephone charges.** There is no call-creation idempotency-key support. On an ambiguous timeout, network error, redirect, server error or malformed success, stop and reconcile recent calls by scenario, phone and creation time before retrying. Preserve the returned ID, schedule and booking outcome, including when Sarj retains an existing booking. Call actions never initiate an automatic retry in the client.

Triggers export bounded metadata, without phone numbers, transcripts or reports. Explicit searches can transfer confidential content to Zapier and later steps; use approved destinations. STT/TTS are omitted because they need separate credentials/hosts.

Reuse OFF, unpublished draft Zap **389090370** for the authorized synthetic read smoke test. The previous dev `mcp_capability_disabled` denial remains unresolved; do not rerun that known denial or change admission without an operator-reviewed document and owner approval. The public launch checklist and template drafts are in the workstream handoff, not an assertion that live tests have passed.

[Setup guide](https://platform-docs.sarj.ai/integrations/zapier) (draft) · [Support](https://sarj.ai/contact) · [Privacy](https://sarj.ai/privacy) · [Terms](https://sarj.ai/terms)

## Release validation

Version 1.1.1 retains the full private 1.1.0 feature set with the shared Standards fixes. Run `make package` before publication. Preserve the native build and source ZIP hashes with the source commit. Call creation, cancellation and rescheduling require `calls:write`; the scenario dropdown requires `scenarios:read`. Publishing an integration does not turn on a Zap or authorize live telephone calls.
