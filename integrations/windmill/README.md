# Sarj AI for Windmill

Read call history, details, transcripts and analysis from Sarj AI, the Arabic-first enterprise voice and chat platform. This standalone TypeScript script uses `zod` for validation and calls four existing REST GET routes without a local MCP server.

1. Create the `sarj_ai` resource type from `sarj_ai.resource-type.json`.
2. Create a resource with your own organization-scoped `calls:read` API key. Use a Windmill secret-variable reference for `api_key`.
3. Add `read-calls.ts` as a TypeScript script and connect the resource to `auth`.
4. Start with `listCalls`, then pass the selected call's `id` (for example, `calls[0].id`) as `call_id` to `getCall`, `getCallTranscript` or `getCallAnalysis`.

An existing Sarj organization account and a role allowed to create API credentials are required. Listing calls, transcripts and analysis may require the organization's reads capability/pilot access. Fields can remain unavailable until call processing completes. Contact your organization administrator or engineering@sarj.ai if access is denied.

The operation selector exposes four fixed reads, with a page limit of 1–100, optional status/scenario/time filters and an opaque cursor. It never submits a write request or automatically follows pagination. It returns the service's `data` object. Requests have a 30-second deadline, a 2 MiB response limit and safe error messages.

Credentials go only to `https://platform-api.sarj.ai/api/v1`. Results may contain conversation data and follow your Windmill workspace's access and retention settings. This script logs no credentials, inputs or response bodies. Sarj account terms and service billing still apply; the script does not initiate a telephone call.

- [Sarj AI](https://sarj.ai)
- [API keys](https://platform.sarj.ai/api-keys)
- [API documentation](https://platform-docs.sarj.ai/api-reference/overview)
- [Privacy](https://sarj.ai/privacy)
- [Windmill resource guidance](https://www.windmill.dev/docs/core_concepts/resources_and_types)

This Windmill script and resource schema are MIT-0 licensed for Hub publication. Sarj brand assets retain trademark rights.
