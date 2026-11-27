# Release and registry handoff

The candidate package name is `@sarj-ai/ai-sdk-tools`, version `0.1.0`. No npm publication or registry submission has been performed. The scope's ownership and publication permission must be confirmed by the release owner.

## Release steps

1. Merge/cherry-pick the package into the public `sarj-ai/mcp-integrations` repository. This change owns only `packages/ai-sdk-tools/**`; root manifests and README are untouched.
2. Review the package contents and run `npm ci`, `npm run check`, `npm pack --dry-run`, and `npm run check:package` from this directory. The last command tests the packed artifact in a separate temporary consumer. Use the existing npm organization's normal publication controls and provenance workflow.
3. Perform a bounded live check in an isolated synthetic Sarj organization using an explicitly supplied `calls:read` credential. Verify the credential scope, four reads, and absence of write tools; never put the credential or response payloads in source, logs, or this handoff. Existing automated checks use local synthetic HTTP and a mock model, so they do not replace this check. A provider-backed example needs separately authorized provider credentials and usage.
4. Update the pre-release status paragraph in the package README during the release review, repeat the package dry-run for that final artifact, and publish with the release owner's authorized npm identity. No publication command is run by this package's checks.
5. Publish `ai-sdk-guide.md` on Sarj's documentation website at the proposed `https://platform-docs.sarj.ai/integrations/ai-sdk` URL. The draft is ready for transfer into the documentation repository. The URL in `entry.ts` is a proposed destination, not an asserted live page. Verify it anonymously and update the entry if the final route differs.
6. Verify npm, website guide, source, and key-management links. Check existing Sarj entries and all-state PR/issue history in `vercel/ai` immediately before submitting to avoid duplicates.
7. Follow the current Vercel contribution/setup instructions, append the object from `entry.ts` to `content/tools-registry/registry.ts`, and open `feat(tools-registry): add sarj-ai`. Run their required checks in that separate repository. Registry acceptance is controlled by its maintainers.

The current [official contribution guide](https://github.com/vercel/ai/blob/main/contributing/add-new-tool-to-registry.md) requires an npm release, testing with the current AI SDK, a working example, and an AI SDK-specific guide on the publisher's website. A generic MCP page or only a GitHub README does not satisfy its website-guide wording.

## Implementation scope

- Official `@modelcontextprotocol/client` transport, initialization, protocol/session handling, and envelope validation; no hand-written MCP session protocol.
- API key or bearer access token provided per instance. No environment-based defaults, token refresh, OAuth scope discovery, browser use, backend change, or telemetry.
- Four explicit, typed read tools; server tool discovery and generic tool execution are not exposed. A broad credential is not narrowed, so issue a `calls:read` key.
- Zod inputs follow the supplied public MCP metadata. Unknown fields are rejected. `getCall.call_id` intentionally stays a string because that public input schema lacks a UUID format constraint; transcript and analysis IDs have it. The server supplies the default list limit.
- Successful results retain the MCP envelope and service-owned structured output. Errors omit raw messages, bodies, inputs, credentials, and causes.
- `close()` cancels requests and closes transport resources. Server session termination and credential revocation are not claimed.
- `@types/json-schema` is an explicit dependency because current AI SDK public declarations import those types while the upstream provider package lists them only as a development dependency. The independent consumer checks public types with `strict: true` and `skipLibCheck: false`.

## Versions and primary sources checked on 2026-11-27

| Component          | Current version used         | Primary source                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AI SDK             | 7.0.183                      | [npm metadata](https://registry.npmjs.org/ai/latest), [tool calling](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling), [testing](https://ai-sdk.dev/docs/ai-sdk-core/testing)                                                                                                                                                                                                                           |
| MCP client/server  | 2.4.0                        | [client npm metadata](https://registry.npmjs.org/@modelcontextprotocol%2fclient/latest), [server npm metadata](https://registry.npmjs.org/@modelcontextprotocol%2fserver/latest), [client setup](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/clients/connect.md), [bearer authentication](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/clients/machine-auth.md) |
| Zod                | 4.6.7                        | [npm metadata](https://registry.npmjs.org/zod/latest)                                                                                                                                                                                                                                                                                                                                                              |
| Registry entry     | Current interface            | [registry](https://github.com/vercel/ai/blob/main/content/tools-registry/registry.ts), [submission requirements](https://github.com/vercel/ai/blob/main/contributing/add-new-tool-to-registry.md), [public listing](https://ai-sdk.dev/resources/tools)                                                                                                                                                            |
| Sarj auth/endpoint | Current public documentation | [MCP guide](https://platform-docs.sarj.ai/mcp-server), [API keys](https://platform.sarj.ai/api-keys)                                                                                                                                                                                                                                                                                                               |

The candidate npm name returned HTTP 404 at research time. This is availability evidence, not proof of npm organization access or a reservation. The official MCP client's [redirect advisory](https://github.com/modelcontextprotocol/typescript-sdk/security/advisories/GHSA-6prh-2h8m-c8cw) is fixed before the selected minimum version; this wrapper additionally refuses redirects.

The all-state GitHub search `repo:vercel/ai sarj in:title,body,comments` returned zero results with `incomplete_results: false` on 2026-11-27. Recheck immediately before submission.

The input-schema reference supplied to the implementer was metadata only (`reviewer-mcp-tools.json`, 2026-11-26), and only the four read-tool input schemas were used. No customer records or live credentials were copied into this package.

## Local verification

- `npm ci` completed; the final dependency update and lockfile audit reported zero vulnerabilities.
- `npm run check` passed formatting, strict TypeScript checking (including dependency declarations), 26 synthetic tests, compilation, and the runnable synthetic AI SDK example on Node 26.10.0.
- The same 26 runtime tests passed on the minimum supported Node line, Node 22.23.5. The later dependency addition was type-only; runtime sources are unchanged.
- `npm pack --dry-run --json` passed with exactly nine files: package metadata, MIT license, README, and three JavaScript/declaration pairs. Tests, examples, source, registry drafts, developer scripts, and credentials are excluded.
- `npm run check:package` passed an independent packed ESM import, strict TypeScript consumer checking with `skipLibCheck: false`, compile-time read-tool restriction checks, and the tarball file allowlist. It made no live Sarj/model request.
- No live Sarj credential, customer record, provider-backed generation, npm publication, or registry PR was used/performed.

The current upstream `@ai-sdk/provider-utils` declarations produce generic-constraint errors when TypeScript's additional `exactOptionalPropertyTypes` flag is combined with `skipLibCheck: false`. Standard `strict` checking passes; that additional combination is not claimed as supported here. Recheck this upstream limitation when upgrading the AI SDK.
