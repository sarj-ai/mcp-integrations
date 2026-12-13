# Zendesk setup

> This integration is in private testing. A public Marketplace listing is not yet available. Use an isolated Zendesk Support test account and synthetic data until your deployment and data handling have been approved.


Sarj connects Arabic and English voice calls to Zendesk Support. It supports Najdi, Hijazi, and Gulf dialects through your Sarj scenario. Completed calls become tickets; a later report enriches the same ticket. Agents can inspect recent calls and request a callback from the ticket sidebar.

Sarj's voice platform is hosted in Saudi Arabia. **This integration also sends selected data to Zendesk and the connector gateway. Their processing is not restricted to Saudi Arabia by this app.** Review [data handling](#data-handling) before connecting an organization.

## Before you start

- A Sarj organization, a callable scenario UUID, and an organization-scoped API key with `calls:read` and `calls:write`. Create keys in the [dashboard](https://platform.sarj.ai/api-keys); keep the key server-side.
- A Zendesk Support administrator and a test instance. Zendesk documents a [free developer trial and sponsored test accounts](https://developer.zendesk.com/documentation/api-basics/getting-started/getting-a-trial-or-sponsored-account-for-development/).
- A tenant deployment of the [Zendesk gateway](https://github.com/sarj-ai/connector-gateway/tree/main/apps/zendesk) and the [ZAF sidebar app](https://github.com/sarj-ai/mcp-integrations/tree/main/zendesk). These source paths become available when their PRs merge.
- Call event webhooks are in early access. Ask your Sarj contact to enable them; do not change organization admission or permissions to work around a denial.

## Set up the connection

### 1. Configure a tenant gateway

Use a separate deployment for each Zendesk/Sarj organization pair. It owns one Zendesk URL, one Sarj key, and a durable event inbox. Follow the gateway repository's CI deployment process; do not deploy a Worker from a laptop.

Set `ZENDESK_URL` to your account's HTTPS origin and `SARJ_SCENARIO_ID` to the dashboard scenario UUID. Set `SARJ_URL` only when using a different Sarj environment; production is `https://platform-api.sarj.ai/api/v1`.

Provision credentials as Worker secrets, never in source, deployment JSON, action inputs, or browser code:

| Setting | Purpose |
| --- | --- |
| `ZENDESK_OAUTH_TOKEN` | Tenant Zendesk OAuth access token |
| `SARJ_API_KEY` | Read call details and create callbacks in this Sarj organization |
| `SARJ_WEBHOOK_CREDENTIAL` | Exact Sarj delivery header value, including the configured prefix |
| `ZENDESK_WEBHOOK_CREDENTIAL` | Exact Authorization value for native Zendesk callback webhooks |
| `SIDEBAR_KEY` | Separate credential for the sidebar's secure request proxy |
| `API_KEY`, `CONNECTION_SECRET` | Sarj connector action authentication and ownership verification |

Multi-customer distribution requires a [Zendesk global OAuth client](https://developer.zendesk.com/documentation/marketplace/building-a-marketplace-app/set-up-a-global-oauth-client/). A local OAuth client is suitable for development. An API token with `ZENDESK_EMAIL` and `ZENDESK_API_TOKEN` is an internal, single-tenant fallback; it is not the Marketplace authentication method. Use only one Zendesk authentication mode. The current gateway consumes a provisioned access token; self-service consent and rotating refresh-token storage are not implemented. Public distribution is blocked until that lifecycle is implemented and verified. Operator rotation is required before an access token expires.

After Zendesk assigns them, configure `ZENDESK_MARKETPLACE_ORGANIZATION_ID` and `ZENDESK_MARKETPLACE_APP_ID`. The gateway sends the required Marketplace name and ID headers on external API requests. Do not invent an app ID before assignment.

### 2. Connect Sarj events

Open [Webhooks](https://platform.sarj.ai/webhooks), select **Webhooks v2**, and configure:

- URL: `https://<your-gateway-host>/webhooks/sarj`.
- Events: `call.ended`, `call.report_generated`, and `call.transfer_failed`. New webhooks do not select transfer failures by default.
- Credential: a receiver credential with header `Authorization` and prefix `Bearer`, or your chosen header/prefix. `SARJ_WEBHOOK_CREDENTIAL` must equal the complete value Sarj sends. Set `SARJ_WEBHOOK_HEADER` if the header name differs from `Authorization`.

On the scenario's **Call webhooks** tab, select this webhook. A scenario with no selected event webhook sends no call events. There is no public API for subscribing to webhooks and no HMAC signature. The delivery credential is separate from the Sarj API key.

The receiver commits a dedupe receipt, pending job, and processing alarm before returning `204`, with a four-second inbox request deadline on Workers. Storage failure returns `503`. Processing happens afterward; `event_id` is stable across delivery retries. The all-zero dashboard connectivity-test call never creates a ticket. Legacy call-outcome deliveries deduplicate by `call_id`.

### 3. Install the sidebar

Install the private ZAF v2 app in the test instance. Enter the gateway hostname without a scheme or path, and enter `SIDEBAR_KEY` in the **secure** sidebar-key setting. Restrict the app to agents authorized to access Sarj call data.

The app uses Zendesk's secure server proxy. It never receives your Sarj key or Zendesk OAuth token in iframe JavaScript. English and Arabic are included; Arabic uses right-to-left layout. Save a ticket before using the sidebar and give its requester an E.164 phone number, such as a number you control in the test environment.

`zcli apps:server` can preview the interface, but [ZCLI does not render secure settings](https://developer.zendesk.com/documentation/apps/getting-started/using-zcli/). Use a private installation for the full authenticated test. Do not turn a real credential into a nonsecure setting to bypass that limitation.

### 4. Configure callbacks and test

The sidebar's **Call back with Sarj** button queues an outbound call using the server-configured scenario and the ticket requester's phone. It records the resulting call ID as an internal ticket note.

For a native Zendesk webhook, configure `POST https://<your-gateway-host>/webhooks/zendesk/callback`, JSON content, and the exact Authorization credential stored as `ZENDESK_WEBHOOK_CREDENTIAL`. Use this trigger payload:

```json
{
  "ticket_id": {{ticket.id}},
  "request_id": "ticket-{{ticket.id}}-{{ticket.updated_at_with_timestamp}}"
}
```

Use the [timestamp placeholder](https://support.zendesk.com/hc/en-us/articles/4408886858138-Placeholder-reference-for-business-rules), not `ticket.updated_at`, which is a human-readable date. Updates with the same timestamp share a reference; for an intentionally separate callback, supply a new explicit reference.

Use a deliberate callback-request tag, such as `sarj_callback_requested`, as a trigger condition. Remove that tag in the same trigger's actions so ticket-note updates do not request another call. The gateway also removes it before dialing. Do not attach callbacks to every ticket update.

A request reference is deduplicated for 30 days. Sarj `POST /calls` has no shipped idempotency key: if its result is uncertain, the request is held for reconciliation and never automatically redialed. Check Sarj before issuing a new request reference. A note-write retry reuses the known call ID.

Verify both directions with synthetic content and an approved test telephone number: call to ticket, then ticket to callback. Check unauthorized delivery rejection, duplicate delivery, a late report on the same ticket, private transcripts, tag preservation, and a fresh recording link. A fixture test is not evidence that a real phone call occurred.

## Use ticket actions during a voice call

Register the deployed gateway with Sarj `POST /connectors` through the repository's `bun run platform check` and `bun run platform register` commands. Registration uses a separate key with `integrations:write` whose owner holds `platform:write`; a call-only key is insufficient. Keep registration credentials out of chat and model inputs. Choose the intended Sarj environment explicitly.

The manifest and OpenAPI document expose:

| Action | Side effect | When to use it |
| --- | --- | --- |
| `findTicketsByPhone` | Read | Find up to 20 recent tickets for the exact requester phone before opening another ticket |
| `createTicket` | Write | Match or create a requester and open a ticket with an internal note |
| `addTicketNote` | Write | Append an internal note to an existing ticket |

These correspond to finding tickets by phone, creating a ticket, and adding a ticket note. The platform requires camelCase operation IDs. A phone shared by multiple requesters returns a conflict for manual selection; the gateway does not guess which person to use.

## Ticket behavior

Each received call is correlated using a `sarj_<call_id>` external ticket ID. The subject is `Sarj AI call — <outcome>`. Summary and analysis comments are internal by default; set `SARJ_SUMMARY_PUBLIC=true` only after reviewing Zendesk notification rules and customer visibility. Transcript and recording notes remain internal regardless of that setting.

Tags include `sarj`, `sarj_<status>`, and language/dialect tags when present. Unrelated ticket tags are preserved. Reports can arrive before or after the ended event; available report data is retained and unchanged transcript/report notes are not appended twice. A missing report or recording may remain unavailable permanently; the gateway does not poll indefinitely.

Recording notes hold a permanent Sarj endpoint requiring authentication. The sidebar resolves a short-lived download URL only when an agent asks for it. A Sarj API key is never embedded in the ticket link or forwarded to recording storage.

## Data handling

| Data | Where it goes |
| --- | --- |
| Requester phone and ticket ID | From Zendesk to the gateway and Sarj to place the requested callback |
| Call phone, outcome, summary, analysis, transcript, language/dialect, call ID and permanent recording link | From Sarj to the gateway and Zendesk ticket |
| Ticket lookup results and caller-provided notes | Between Zendesk, the gateway, and the Sarj voice agent when an action is invoked |
| Recording download | To the agent, using a short-lived URL resolved through the gateway and Zendesk proxy |

Cloudflare processes the gateway and stores its inbox/call snapshots outside a guaranteed Saudi-only boundary. This app does not configure a Saudi-region execution or storage guarantee for Cloudflare or Zendesk. Check your Zendesk region, Cloudflare processing, cross-border transfer basis, and agreements before transferring customer data. Sarj's in-Kingdom voice hosting does not make the complete integration in-Kingdom.

The gateway expires call snapshots, dedupe receipts, callback results and failed jobs after 30 days. Zendesk ticket retention follows your Zendesk policies; uninstalling the sidebar does not erase tickets. Requests use TLS and separate receiver credentials. Gateway call history is tenant-scoped, but its service account's access is not reduced to the viewing agent's own Zendesk role. Do not install it for agents who should not have that access.

The integration does not train models on Zendesk data or send it to another AI provider. Ticket action results are processed by the configured Sarj voice agent to serve the current call. Stop dashboard delivery and revoke the integration credentials when disconnecting. Contact [Sarj support](https://sarj.ai/contact) for deletion of gateway data and review Zendesk's deletion controls separately.

## FAQ

### Which languages and dialects are supported?

Your Sarj scenario controls the voice experience. Sarj supports Arabic, including Najdi, Hijazi and Gulf dialects, and English. The Zendesk sidebar includes English and Arabic.

### Is the app free?

The intended Zendesk app is free. Sarj subscription and telephone usage charges are separate. Confirm your plan and test-call budget before dialing.

### Why is a call or report missing?

Only calls delivered to this connection appear in its recent history. Check the scenario's selected Webhooks v2 subscription, the configured credential, and delivery state. A report or recording can remain null permanently. For `403`, inspect `error.type` and request ID and resolve permissions/admission with your administrator; do not broaden scopes or repeatedly retry a known denial.

### Does a transfer failure mean a human took the call?

No. The gateway records the failure reason in an internal note. Human handoff and destination routing remain controlled by the Sarj scenario.

### Can I keep all integration data in Saudi Arabia?

This Cloudflare/Zendesk deployment does not guarantee that. Review the data flows above and agree an appropriate deployment with Sarj before using regulated data.

### What happens if a callback request times out?

Check the pending request in the sidebar and reconcile in Sarj. The gateway does not retry an uncertain call creation. Retry the ticket note against the known call ID when only note delivery failed.
