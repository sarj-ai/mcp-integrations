import { MockLanguageModelV4 } from 'ai/test';
import { SARJ_READ_TOOL_NAMES } from '../src/index.js';
import { SYNTHETIC_CALL_ID } from './synthetic-mcp.js';

/** Deterministic model; makes no request to an LLM provider. */
export function syntheticModel() {
  const usage = {
    inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 0, text: 0, reasoning: 0 },
  };
  return new MockLanguageModelV4({
    doGenerate: [
      {
        content: SARJ_READ_TOOL_NAMES.map((name, index) => ({
          type: 'tool-call' as const,
          toolCallId: `synthetic-${index}`,
          toolName: name,
          input: JSON.stringify(
            name === 'listCalls'
              ? { limit: 1 }
              : { call_id: SYNTHETIC_CALL_ID },
          ),
        })),
        finishReason: { unified: 'tool-calls', raw: undefined },
        usage,
        warnings: [],
      },
      {
        content: [
          { type: 'text', text: 'Four synthetic Sarj read tools completed.' },
        ],
        finishReason: { unified: 'stop', raw: undefined },
        usage,
        warnings: [],
      },
    ],
  });
}
