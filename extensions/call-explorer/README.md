# Sarj AI Call Explorer

Requires Visual Studio Code 1.101 or newer.

Inspect your organization's Sarj calls from the VS Code Explorer. Browse recent calls, filter by status, scenario and creation time, and open details, available transcripts or analysis in read-only JSON documents. Calls are fetched one page at a time. No Copilot or LLM subscription is required.

Run **Sarj AI: Connect**, choose **Production**, **Dev** or **Preview**, and enter an organization-scoped `calls:read` API key for that environment. You need an existing Sarj organization with access to call reads and a role permitted to create API credentials. The key and environment are stored together in VS Code SecretStorage. They are never written to your workspace or extension settings. Existing connections from earlier versions use Production.

Connecting a new key clears the previous connection first. If validation fails, the extension stays disconnected.

Open **Sarj AI Calls** in Explorer and run **Sarj AI: Browse Calls**. Select a call to inspect it; the context menu opens its transcript, analysis or the original Sarj page. **Filter Calls** accepts optional scenario UUID and timezone-qualified ISO 8601 timestamps. **Next Page** follows only the returned cursor. Refresh starts again at the first page.

Empty or pending analysis and transcripts remain unavailable. Processing, organization features and service permissions control availability. An error or missing assessment is not converted into a successful outcome.

**Sarj AI: Disconnect** removes the key, cancels in-flight reads and clears the extension's in-memory call results and virtual documents. Data that you manually copy, export or save is outside that cleanup.

The extension sends HTTPS GET requests only to the selected environment's call list, detail, transcript and analysis routes under `/api/v1/calls`. Production uses `https://platform-api.sarj.ai`, Dev uses `https://voice-api-dev.sarj.ai`, and Preview uses `https://voice-api-preview.sarj.ai`. The Explorer displays the environment, and **Open Call in Sarj** opens its matching dashboard. Custom endpoints are not supported. Call results can contain confidential information; use an authorized workstation and organization account. It initiates no telephone calls, writes no call records and collects no extension telemetry. Existing Sarj account terms and service access apply.

- [API documentation](https://platform-docs.sarj.ai/api-reference/overview)
- [Support](https://sarj.ai/contact)
- [Privacy](https://sarj.ai/privacy)
- [Terms](https://sarj.ai/terms)

For development, use Node.js 22 or newer, run `make setup`, then `make check`. `make test-host` runs isolated VS Code extension-host tests. `make package` builds and checks the VSIX. Install that archive with **Extensions: Install from VSIX**. Marketplace publication is a separate controlled release.
