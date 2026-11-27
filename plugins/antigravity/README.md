# Sarj AI for Antigravity

Review your organization's AI call history, transcripts, outcomes and analysis. This plugin connects to Sarj's existing hosted Streamable HTTP MCP server using OAuth. It enables exactly four read tools: listCalls, getCall, getCallTranscript and getCallAnalysis.

## Account and authorization

An existing Sarj account and organization are required. The current OAuth flow requires a role that can create API credentials. Review the displayed OAuth permissions before authorizing. The configuration includes a calls:read scope request and an explicit four-tool allowlist. The hosted service also advertises call-management tools that require calls:write; these tools are not enabled by this plugin. Client and organization policies continue to apply.

## Install and connect

[Download the standalone plugin ZIP](https://github.com/sarj-ai/mcp-integrations/releases/download/antigravity-v1.0.0/sarj-ai-antigravity-1.0.0.zip).

Install this plugin directory or release ZIP with `agy plugin install <path-or-zip>`. In Antigravity open Customizations > Installed, find Sarj AI and authenticate the MCP connection with your Sarj account. Complete any OAuth prompts. The public client identifier in the package is not a secret.

## Try it

- List my five most recent Sarj calls and summarize their statuses.
- Read the transcript of my latest completed call.
- Review the available analysis and outcome of my latest completed call.

Transcripts and analysis depend on completion, processing and your organization's enabled features. Missing or pending values remain unavailable; the plugin does not invent them.

## Documentation and support

Setup: https://platform-docs.sarj.ai/mcp-server
Source: https://github.com/sarj-ai/mcp-integrations
Support: https://sarj.ai/contact
Privacy: https://sarj.ai/privacy
Terms: https://sarj.ai/terms
Synthetic walkthrough: https://drive.google.com/file/d/18fJpJIpPXIR2hOazZafatvEQFmsXpv7P/view

The walkthrough uses generic seeded data and a dedicated synthetic review workspace. This package contains no credentials, recordings, or customer dataset. Configuration/documentation are MIT licensed; service terms and Sarj brand rights apply separately. Marketplace review is external and is not an endorsement claim.
