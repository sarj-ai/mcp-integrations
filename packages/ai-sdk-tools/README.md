# Sarj AI tools for the AI SDK

`@sarj-ai/ai-sdk-tools` connects [Vercel's AI SDK](https://ai-sdk.dev) to [Sarj AI](https://sarj.ai)'s authenticated MCP endpoint. It exposes four call-reading tools for Arabic-first enterprise voice workflows.

**Release status:** this package is prepared for its first npm release. The installation command below becomes available after publication. It has not been listed in the AI SDK Tools Registry yet.

| Tool                | Reads                                                                     |
| ------------------- | ------------------------------------------------------------------------- |
| `listCalls`         | Recent calls with status, scenario, creation-time, and pagination filters |
| `getCall`           | One call's details, status, duration, and recorded outcome                |
| `getCallTranscript` | Available conversation turns, UTC times, and call offsets                 |
| `getCallAnalysis`   | Collected data, outcome, caller experience, and quality flags             |

The package defines this list explicitly. It does not discover or expose additional tools advertised by the server. There is no generic tool-call method or call-management API.

## Requirements

- Node.js 22 or newer, ESM, and AI SDK 7 (`ai >=7.0.183 <8`).
- An existing Sarj organization account with access to the intended calls.
- A dashboard API key or existing bearer access token with **`calls:read`**, limited to your intended organization. Create a key on the [API keys page](https://platform.sarj.ai/api-keys) using a role permitted to create API credentials. Contact your organization administrator or [Sarj support](https://sarj.ai/contact) if denied.
- Your own AI model provider or AI Gateway credentials when calling a live model. Model usage has separate access requirements and costs.

Use a credential with only `calls:read`. The package sends the credential as `Authorization: Bearer …`; it cannot narrow the permissions of a broader credential. The hosted MCP server also offers separately scoped write and pilot scenario tools. This package never invokes them. It does not initiate OAuth, expand scopes, refresh tokens, or open a browser. Supply a new instance when a credential expires or changes.

## Install and use

```sh
npm install @sarj-ai/ai-sdk-tools ai
```

Run this code on your server. The application explicitly reads its environment; the package itself never reads environment variables.

```ts
import { generateText, isStepCount } from 'ai';
import { createSarjTools } from '@sarj-ai/ai-sdk-tools';

const apiKey = process.env.SARJ_API_KEY;
if (!apiKey) throw new Error('Set SARJ_API_KEY to a calls:read credential.');

const sarj = await createSarjTools({ apiKey });
try {
  const result = await generateText({
    model: 'openai/gpt-5-mini', // AI Gateway; configure its credential separately.
    tools: sarj.tools,
    prompt:
      'List my three most recent calls and summarize their statuses. Omit personal data.',
    stopWhen: isStepCount(3),
  });
  // Return result.text through your application's authorized response path.
} finally {
  await sarj.close();
}
```

For an existing bearer token, use `createSarjTools({ accessToken })` instead. Supply exactly one of `apiKey` and `accessToken`, containing the raw credential without the `Bearer ` prefix. Credentials belong to each instance; instances do not share authentication or MCP sessions.

Keep the instance open until all tool executions finish. With `streamText`, close it **after consuming the stream**, including on errors or cancellation. `close()` is idempotent, cancels in-flight work, and closes the MCP client transport. It does not revoke the credential or explicitly delete a server-side session. A closed instance cannot reconnect; create another instance.

## Inputs and results

`sarjInputSchemas` exports the Zod schemas, and `ListCallsInput`, `GetCallInput`, `GetCallTranscriptInput`, and `GetCallAnalysisInput` export their TypeScript input types. Unknown properties are rejected, including on direct `execute()` calls.

`listCalls` accepts optional `scenario_id`, `status`, `created_from` (inclusive), `created_to` (exclusive), `limit` (integer 1–100; server default 20), `cursor` (up to 128 characters), and `organization_id`. Nullable filters can be omitted or set to `null`. Creation bounds use ISO date-time strings with a timezone. Pass the returned cursor explicitly for the next page; the package does not fetch every page automatically. Only Sarj super admins can target an organization other than their credential's organization.

The other three tools accept `{ call_id: string }`. Use an ID returned by `listCalls`; transcript and analysis IDs must be valid UUIDs. Transcript availability depends on processing and organization features; analysis fields may remain `null` while pending.

Each successful execution returns the MCP `CallToolResult` as `SarjToolResult`. Read `structuredContent` when present; otherwise inspect `content`. The package preserves text and other MCP content blocks, validates the MCP envelope through the official SDK, and does not invent an output data schema or parse arbitrary text as JSON. Output fields can evolve with the service.

## Configuration and errors

The default endpoint is `https://platform-api.sarj.ai/api/v1/mcp`. The official `@modelcontextprotocol/client` handles the Streamable HTTP handshake, negotiated protocol version, sessions, and JSON/SSE responses.

`timeoutMs` sets the request deadline (default 30,000 ms). `signal` cancels initialization; tool executions honor the AI SDK's `abortSignal`. The package does not implement application retries. A caller-supplied `fetch` can customize networking and receives authenticated requests; treat it as trusted code. `endpoint` is intended for trusted gateways or local tests: it requires HTTPS except on loopback, rejects embedded credentials/query strings/fragments, and never follows redirects.

Failures throw `SarjToolsError` with `code`, optional `toolName`, optional HTTP `status`, and optional JSON-RPC `rpcCode`:

| Code                               | Meaning                                                        |
| ---------------------------------- | -------------------------------------------------------------- |
| `CONFIGURATION`                    | Missing/invalid credential, endpoint, or timeout               |
| `AUTHENTICATION` / `AUTHORIZATION` | Invalid/expired credential or denied scope/organization access |
| `INVALID_INPUT`                    | Input does not match the public tool schema                    |
| `CONNECTION` / `PROTOCOL`          | Transport failure, invalid envelope, or JSON-RPC failure       |
| `TOOL_ERROR`                       | The MCP result has `isError: true`                             |
| `TIMEOUT` / `ABORTED` / `CLOSED`   | Deadline, cancellation, or a closed instance                   |

Errors intentionally omit upstream messages, response bodies, inputs, credentials, and raw causes. A tool-level error can reflect permissions or an unavailable call; do not treat it as an empty successful result. Diagnose account permissions through the dashboard without logging credentials or call payloads.

## Privacy and application permissions

Calls, transcripts, and analyses may contain personal or confidential information. Enforce user/tenant authorization before exposing these tools, select only the data required for the task, and review the model provider's data handling settings. Tool results enter the AI SDK workflow and can be transmitted to your configured model provider or included in your application's telemetry. Read-only access still discloses data.

The package contains no telemetry, credential store, customer dataset, or credential logging. It requests `cache: 'no-store'` for HTTP traffic; your application, custom fetch, proxies, AI SDK tracing, and model provider have their own storage policies. Do not put credentials or unredacted call payloads in browser bundles, source control, examples, logs, or public bug reports. Your application controls tool approval policies.

- [Sarj MCP documentation](https://platform-docs.sarj.ai/mcp-server)
- [Privacy policy](https://sarj.ai/privacy)
- [Terms](https://sarj.ai/terms)
- [Support](https://sarj.ai/contact)

## Develop and verify

From `packages/ai-sdk-tools`:

```sh
npm ci
npm run check
npm pack --dry-run
npm run check:package
```

`npm run example` uses the real AI SDK with its deterministic mock model and an official MCP server on a temporary loopback port. It exercises all four tools using synthetic data and a synthetic credential. It needs no Sarj account, external model, or production access. Tests cover JSON/SSE, session negotiation, per-instance credentials, schema bounds, the read-tool restriction, typed errors, cancellation, deadlines, and the registry example body. These tests do not prove live Sarj access or a live model-provider invocation.

The package is ESM-only and ships JavaScript plus TypeScript declarations. `registry/` contains the proposed registry entry, a website guide draft, and release requirements; it is excluded from the npm tarball.

`check:package` packs the artifact, checks its exact file allowlist, installs it in a temporary independent consumer, and verifies public ESM imports and strict TypeScript tool types. It uses the npm registry for dependency installation and does not contact Sarj or a model provider. The temporary consumer is removed when the check finishes.

## License

MIT. Sarj AI's name and brand assets remain subject to Sarj AI's trademark rights. The hosted service has separate terms and account requirements.
