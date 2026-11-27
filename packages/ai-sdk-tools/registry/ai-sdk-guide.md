---
title: Use Sarj with the AI SDK
description: Read Sarj call details, transcripts, and analysis with four server-side AI SDK tools.
---

<!-- Website guide draft for /integrations/ai-sdk. Publish only after the package is released. -->

Use `@sarj-ai/ai-sdk-tools` to give an AI SDK application four read-only tools: `listCalls`, `getCall`, `getCallTranscript`, and `getCallAnalysis`. The package connects to Sarj's existing authenticated Streamable HTTP MCP endpoint. It does not expose call-management tools.

Use an existing Sarj organization account and a key with only `calls:read` from the [API keys page](https://platform.sarj.ai/api-keys). Your role must permit credential creation. The key and organization permissions determine which calls are visible. You also need Node.js 22+, AI SDK 7, and separately configured credentials for your model provider or AI Gateway.

```sh
npm install @sarj-ai/ai-sdk-tools ai
```

Keep credentials in your server-side secret store. This application example explicitly reads `SARJ_API_KEY`; the package never reads environment variables itself.

```ts
import { generateText, isStepCount } from 'ai';
import { createSarjTools } from '@sarj-ai/ai-sdk-tools';

const apiKey = process.env.SARJ_API_KEY;
if (!apiKey) throw new Error('Set SARJ_API_KEY to a calls:read credential.');
const sarj = await createSarjTools({ apiKey });
try {
  const { text } = await generateText({
    model: 'openai/gpt-5-mini',
    tools: sarj.tools,
    prompt:
      'List my three most recent calls and summarize their statuses. Omit personal data.',
    stopWhen: isStepCount(3),
  });
  // Send text through your application's authorized response path.
} finally {
  await sarj.close();
}
```

`listCalls` supports status, scenario, creation-time, limit, and cursor filters. Use a returned call ID for the other tools. Transcripts depend on processing and organization features; unfinished analysis may contain null fields. Results retain MCP `content` and optional `structuredContent`.

For an existing bearer token use `{ accessToken }` instead of `{ apiKey }`. The package does not run OAuth, refresh tokens, or reduce a broad credential's scopes. Create a new instance when credentials change. Always close after tool execution completes; for streaming, wait until the stream is consumed or cancelled.

Calls and transcripts can contain confidential or personal information. Authorize the requesting application user, minimize returned content, and review your model provider's and telemetry system's storage policies. Tool output can be sent to the chosen model. Never log credentials or unredacted call data. Failures are `SarjToolsError` instances with safe codes such as `AUTHENTICATION`, `AUTHORIZATION`, `TOOL_ERROR`, and `TIMEOUT`.

See the [package reference](https://github.com/sarj-ai/mcp-integrations/tree/main/packages/ai-sdk-tools), [MCP guide](https://platform-docs.sarj.ai/mcp-server), [privacy policy](https://sarj.ai/privacy), and [support](https://sarj.ai/contact).
