import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateText, isStepCount } from 'ai';
import { createSarjTools, SARJ_READ_TOOL_NAMES } from '../src/index.js';
import { syntheticModel } from '../examples/synthetic-model.js';
import {
  openSyntheticMcp,
  SYNTHETIC_TOKEN,
} from '../examples/synthetic-mcp.js';
import { sarjRegistryEntry } from '../registry/entry.js';

test('generateText validates and executes all four tools with the current AI SDK', async (t) => {
  const server = await openSyntheticMcp();
  t.after(() => server.close());
  const sarj = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(() => sarj.close());
  const model = syntheticModel();
  const result = await generateText({
    model,
    tools: sarj.tools,
    stopWhen: isStepCount(2),
    prompt: 'Use the synthetic read tools.',
  });
  assert.deepEqual(
    server.calls.map((call) => call.name).sort(),
    [...SARJ_READ_TOOL_NAMES].sort(),
  );
  assert.equal(result.steps.length, 2);
  assert.equal(result.steps[0]?.toolResults.length, 4);
  assert.equal(result.text, 'Four synthetic Sarj read tools completed.');
  const advertised = model.doGenerateCalls[0]?.tools;
  assert(advertised);
  assert.deepEqual(
    advertised.map((tool) => tool.name),
    SARJ_READ_TOOL_NAMES,
  );
  const list = advertised[0];
  assert(list?.type === 'function');
  assert.equal(list.inputSchema.additionalProperties, false);
  const properties = list.inputSchema.properties;
  assert(properties);
  const limit = properties.limit;
  assert(limit && typeof limit === 'object');
  assert.equal(limit.default, 20);
});

test('registry codeExample runs against the real AI SDK and a synthetic MCP endpoint', async (t) => {
  const server = await openSyntheticMcp();
  t.after(() => server.close());
  let closed = false;
  const output: unknown[] = [];
  const source = sarjRegistryEntry.codeExample
    .replace("import { generateText, isStepCount } from 'ai';", '')
    .replace("import { createSarjTools } from '@sarj-ai/ai-sdk-tools';", '');
  // Execute our checked-in example body with explicit synthetic dependencies.
  // Its imports are separately checked by the package's packed-consumer test.
  const AsyncFunction = Object.getPrototypeOf(async () => {})
    .constructor as new (
    ...args: string[]
  ) => (...args: unknown[]) => Promise<void>;
  const run = new AsyncFunction(
    'generateText',
    'isStepCount',
    'createSarjTools',
    'process',
    'console',
    source,
  );
  await run(
    (options: Parameters<typeof generateText>[0]) =>
      generateText({ ...options, model: syntheticModel() }),
    isStepCount,
    async (options: Parameters<typeof createSarjTools>[0]) => {
      const instance = await createSarjTools({
        ...options,
        endpoint: server.endpoint,
      });
      return {
        tools: instance.tools,
        close: async () => {
          closed = true;
          await instance.close();
        },
      };
    },
    { env: { SARJ_API_KEY: SYNTHETIC_TOKEN } },
    { log: (value: unknown) => output.push(value) },
  );
  assert(closed);
  assert.deepEqual(output, ['Four synthetic Sarj read tools completed.']);
  assert.equal(server.calls.length, 4);
});
