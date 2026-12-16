# Sarj AI MCP integrations

<img src="assets/logo.png" alt="Sarj AI — سرج" width="180" />

[Claude](plugins/claude/README.md) connects to **https://platform-api.sarj.ai/api/v1/mcp/history**. Its only tool, `listCalls`, reads metadata for ended calls. It cannot place calls or retrieve transcripts, recordings or analysis.

## General MCP integrations

Connect [Sarj AI](https://sarj.ai) to Cursor, Antigravity, Gemini CLI, Cline, the Vercel AI SDK and other MCP clients. Find recent calls, inspect duration and outcomes, read available transcripts, and review post-call analysis from your connected Sarj organization.

The general MCP endpoint is **https://platform-api.sarj.ai/api/v1/mcp**. The MCP client configurations connect directly using Streamable HTTP and OAuth. The AI SDK package uses your own organization-scoped API key or existing bearer token. Setup uses the existing hosted service.

## What you can do

| Workflow                                                          | MCP tool            |
| ----------------------------------------------------------------- | ------------------- |
| Find recent calls or filter by status, scenario and creation date | `listCalls`         |
| Inspect one call's status, duration and recorded outcome          | `getCall`           |
| Read the available conversation transcript                        | `getCallTranscript` |
| Review available outcomes, caller experience and analysis         | `getCallAnalysis`   |

Transcript and analysis availability depends on completion, processing and the features enabled for your organization. Missing or pending values remain unavailable.

## Before connecting

Use an existing Sarj organization account. OAuth access is limited by the approved scopes and your account's organization permissions. These packages request **`calls:read`** only. Sarj's current OAuth connection flow requires an account role that can create API credentials; contact your organization administrator or [Sarj support](https://sarj.ai/contact) if authorization is denied.

The general server also advertises call-management tools. Starting, cancelling or rescheduling calls requires `calls:write`; the Cursor and Gemini configurations in this repository do not request that scope. Gemini additionally limits the available tools to the four read tools above. Normal client tool approvals apply.

## Cursor

The Cursor plugin manifest is at `.cursor-plugin/plugin.json`. While marketplace review is pending, clone this repository into Cursor's local plugin directory and reload Cursor:

```sh
git clone https://github.com/sarj-ai/mcp-integrations ~/.cursor/plugins/local/sarj-ai
```

Open Customize, confirm the Sarj AI MCP server is present, and complete Sarj OAuth. Local plugin availability can be controlled by your organization's Cursor policy.

For a manual MCP connection, copy the `sarj-ai` entry from `mcp.json` into your Cursor MCP configuration. Its explicit OAuth scope is `calls:read`.

## Antigravity

The Antigravity plugin is in [`plugins/antigravity`](plugins/antigravity). It includes the four call-read tools, OAuth setup, three starter prompts and the official square logo. Install that directory or the standalone release ZIP; the package validates independently from the other client formats in this repository.

```sh
agy plugin install https://github.com/sarj-ai/mcp-integrations/tree/main/plugins/antigravity
```

Complete Sarj OAuth under Customizations > Installed. See the plugin README for account permissions and examples.

## Gemini CLI

```sh
gemini extensions install https://github.com/sarj-ai/mcp-integrations
```

Review the installation prompt, then use `/mcp auth sarj-ai` if authentication is requested. The extension uses the existing hosted endpoint, requests `calls:read`, and exposes only the four read tools. The repository carries the `gemini-cli-extension` topic for discovery in the Gemini CLI extension gallery; gallery indexing and marketplace approval are controlled by their publishers.

## Cline

Add a remote server using Streamable HTTP and the endpoint above. The marketplace entry is submitted separately to Cline's registry.

```sh
cline mcp install sarj-ai --transport http https://platform-api.sarj.ai/api/v1/mcp
```

Complete OAuth and review the permissions displayed before approving. Clients that do not allow selecting OAuth scopes may request additional scopes advertised by Sarj's authorization server; only approve permissions you intend to grant. Use the Cursor or Gemini configuration above when you need an explicitly read-scoped package.

## Vercel AI SDK

Install the published [`@sarj-ai/ai-sdk-tools`](https://www.npmjs.com/package/@sarj-ai/ai-sdk-tools) package with AI SDK 7:

```sh
npm install @sarj-ai/ai-sdk-tools ai
```

It exposes the four call-read tools listed above. Supply a `calls:read` credential for your organization and close the client after tool execution. See the [package guide](packages/ai-sdk-tools/README.md) for typed inputs, model examples, streaming cleanup and privacy guidance.

## Windmill

The [Windmill integration](integrations/windmill/README.md) includes a secret credential resource and a standalone TypeScript script for four existing REST reads. It supports call filters, pagination cursors and safe errors, with no runtime dependencies. Use your own organization-scoped `calls:read` key; organization/pilot eligibility applies.

## Zapier and Make

Connector candidates share [one typed API core](packages/connector-core). [Zapier 1.1.2](integrations/zapier) retains existing private events, completion/report triggers, call actions and filtered searches, with production-only authentication for the public-release candidate. Uploaded Zapier 1.1.1 remains private. The [Make custom app](integrations/make) is generated in the official SDK layout and includes a universal API module. These candidates are not publicly listed; provider review and live tests remain gated. Pipedream is deferred.

## Example requests

- List my five most recent Sarj calls and summarize their statuses.
- Find my latest completed call and show its duration and recorded outcome.
- List completed calls created in the past seven days.
- Summarize the transcript of my latest completed call.
- Review the latest completed call's available analysis and caller experience.

## Demo and documentation

Watch the [synthetic walkthrough and MCP verification](https://drive.google.com/file/d/18fJpJIpPXIR2hOazZafatvEQFmsXpv7P/view). The video distinguishes a fresh local installation with generic seeded data from actual production MCP checks against an isolated sample workspace. It contains no customer dataset or reviewer credentials.

- [MCP setup documentation](https://platform-docs.sarj.ai/mcp-server)
- [Website](https://sarj.ai)
- [Support](https://sarj.ai/contact)
- [Privacy policy](https://sarj.ai/privacy)
- [Terms of service](https://sarj.ai/terms)
- Official MCP Registry name: `ai.sarj/sarj`

This repository contains client configuration and documentation. The Sarj hosted service has its own terms and access requirements. Directory submission does not imply endorsement or approval by the directory operator.

## License

Configuration and documentation are provided under the MIT license. Sarj AI's name and logos remain Sarj AI brand assets; the license does not grant trademark rights.

## VS Code Call Explorer

The [Sarj AI Call Explorer](extensions/call-explorer/README.md) browses calls, available transcripts and analysis using a `calls:read` API key stored in VS Code SecretStorage. It includes a native editor test and a standalone VSIX build.
